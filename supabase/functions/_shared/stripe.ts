/*
  Stripe: um cliente REST mínimo e a conferência da assinatura do webhook.

  SEM O SDK `stripe`, DE PROPÓSITO
    As duas coisas que as funções precisam do Stripe são pequenas e
    documentadas: chamadas REST form-encoded (o mesmo cliente de
    scripts/stripe-setup.mjs) e a conferência do cabeçalho Stripe-Signature, que
    é HMAC-SHA256 sobre `<timestamp>.<corpo cru>`. As duas cabem neste arquivo,
    sem dependência nova para conferir, fixar e atualizar, e sem o peso do SDK
    no cold start de cada função. O custo aceito: as formas dos objetos não vêm
    tipadas, e por isso quem lê campo de objeto do Stripe aqui confere o tipo.

  A VERSÃO DA API É A PADRÃO DA CONTA
    Nada aqui fixa `Stripe-Version`: o endpoint do webhook (stripe-setup.mjs)
    também não fixa, e as duas pontas precisam falar a mesma versão. Os dois
    campos que mudaram de lugar entre versões recentes (current_period_end, que
    desceu para o item da assinatura, e a assinatura da fatura, que foi para
    `parent.subscription_details`) são lidos nos dois lugares por quem usa.

  A CHAVE
    STRIPE_SECRET_KEY é segredo da função (supabase secrets). Nunca vai para
    resposta nem para log: erro do Stripe sobe só com `type`, `code` e a
    mensagem dele, que descrevem o pedido e não a credencial.
*/

const API = 'https://api.stripe.com/v1'

export class StripeError extends Error {
  constructor(
    readonly status: number,
    readonly stripeCode: string | null,
    message: string,
  ) {
    super(message)
    this.name = 'StripeError'
  }
}

function secretKey(): string {
  const key = Deno.env.get('STRIPE_SECRET_KEY')
  if (!key) throw new Error('STRIPE_SECRET_KEY ausente no ambiente da função.')
  return key
}

// deno-lint-ignore no-explicit-any
type Params = Record<string, any>

function encode(obj: Params, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (v !== null && typeof v === 'object') encode(v, key, out)
    else out.append(key, v === null ? '' : String(v))
  }
  return out
}

// deno-lint-ignore no-explicit-any
export type StripeObject = Record<string, any>

export async function stripeRequest(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  params?: Params,
  { idempotencyKey }: { idempotencyKey?: string } = {},
): Promise<StripeObject> {
  const headers: Record<string, string> = { Authorization: `Bearer ${secretKey()}` }
  let url = `${API}/${path}`
  let body: string | undefined

  if (params && method === 'GET') {
    const qs = encode(params).toString()
    if (qs) url += (url.includes('?') ? '&' : '?') + qs
  } else if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = encode(params).toString()
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  const res = await fetch(url, body === undefined ? { method, headers } : { method, headers, body })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = json?.error ?? {}
    throw new StripeError(
      res.status,
      typeof err.code === 'string' ? err.code : null,
      `stripe ${method} ${path.split('?')[0]}: ${err.type ?? 'erro'} ${err.message ?? res.status}`,
    )
  }
  return json
}

/* ── Conferência do webhook ──────────────────────────────────────────────────

  O algoritmo é o da documentação do Stripe ("Verify signatures manually"):
    1. Stripe-Signature traz `t=<unix>` e um ou mais `v1=<hex>` (mais de um
       durante a rotação do segredo).
    2. A assinatura esperada é HMAC-SHA256(segredo, `${t}.${corpo cru}`).
    3. Basta UM v1 casar. Comparação em tempo constante.
    4. Tolerância de 5 minutos entre `t` e agora, contra reenvio de um corpo
       capturado. 300 s é o padrão do SDK oficial.
  O corpo precisa ser o texto CRU recebido: qualquer JSON.parse/stringify no
  meio muda bytes e a assinatura não casa.
*/

export const SIGNATURE_TOLERANCE_SECONDS = 300

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function stripeSignatureFor(secret: string, timestamp: number, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${payload}`))
  return hex(mac)
}

export async function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header) return false

  let timestamp: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    const v = part.slice(i + 1).trim()
    if (k === 't' && /^\d{1,12}$/.test(v)) timestamp = Number(v)
    else if (k === 'v1' && /^[0-9a-f]{64}$/.test(v)) signatures.push(v)
  }

  if (timestamp === null || signatures.length === 0) return false
  if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false

  const expected = await stripeSignatureFor(secret, timestamp, payload)
  let ok = false
  for (const s of signatures) ok = timingSafeEqual(s, expected) || ok
  return ok
}

/* ── Leitura de campos que mudaram de lugar entre versões da API ─────────── */

export function unixToIso(value: unknown): string | null {
  return typeof value === 'number' && Number.isFinite(value) ? new Date(value * 1000).toISOString() : null
}

export function stripeId(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && typeof (value as StripeObject).id === 'string') {
    return (value as StripeObject).id
  }
  return null
}

export function subscriptionCurrentPeriodEnd(sub: StripeObject): string | null {
  return unixToIso(sub.current_period_end) ?? unixToIso(sub.items?.data?.[0]?.current_period_end)
}

export function invoiceSubscriptionId(invoice: StripeObject): string | null {
  return (
    stripeId(invoice.subscription) ??
    stripeId(invoice.parent?.subscription_details?.subscription) ??
    stripeId(invoice.lines?.data?.[0]?.parent?.subscription_item_details?.subscription) ??
    null
  )
}
