#!/usr/bin/env node
/*
  Monta no Stripe o que a assinatura self-service precisa: os três planos com
  preço mensal e anual, o portal do cliente e o webhook. Decisões em
  docs/ARCHITECTURE.md, "Assinatura self-service pela LP".

    node scripts/stripe-setup.mjs            usa o .env.dev (modo de teste)

  IDEMPOTENTE: produto se reconhece por metadata.hausone_plan, preço por
  lookup_key, webhook pela URL, portal por metadata.hausone. Rodar de novo
  não duplica; preço que mudou ganha um novo e o antigo é arquivado (preço no
  Stripe não se edita).

  RECUSA chave real (sk_live_). Produção roda depois, com a chave do ambiente
  de produção e de propósito, não por engano.

  O segredo do webhook só vem na criação do endpoint: ele é gravado no .env.dev
  como STRIPE_WEBHOOK_SECRET e nunca impresso.
*/
import { appendFileSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ARQUIVO_ENV = resolve(RAIZ, '.env.dev')
const env = Object.fromEntries(
  readFileSync(ARQUIVO_ENV, 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)

const CHAVE = env.STRIPE_SECRET_KEY
if (!CHAVE?.startsWith('sk_test_')) {
  console.error('ABORTADO: STRIPE_SECRET_KEY do .env.dev não é chave de teste (sk_test_).')
  process.exit(2)
}
if (!env.VITE_SUPABASE_URL) {
  console.error('ABORTADO: .env.dev sem VITE_SUPABASE_URL (endereço do webhook).')
  process.exit(2)
}

/* Preços em centavos de real. Rascunho aprovado como ponto de partida; o
   anual vale dez meses (dois meses grátis). Mudar aqui e rodar de novo. */
const PLANOS = [
  { chave: 'essencial', nome: 'HausOne Essencial', usuarios: 5, mensal: 19900, ordem: 1 },
  { chave: 'profissional', nome: 'HausOne Profissional', usuarios: 15, mensal: 39900, ordem: 2 },
  { chave: 'escritorio', nome: 'HausOne Escritório', usuarios: null, mensal: 79900, ordem: 3 },
]

const WEBHOOK_URL = `${env.VITE_SUPABASE_URL}/functions/v1/stripe-webhook`
const WEBHOOK_EVENTOS = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.trial_will_end',
  'invoice.paid',
  'invoice.payment_failed',
]

/* ── cliente mínimo da API (form-encoded, como o Stripe pede) ─────────────── */
function codificar(obj, prefixo = '', saida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    const chave = prefixo ? `${prefixo}[${k}]` : k
    if (v !== null && typeof v === 'object') codificar(v, chave, saida)
    else saida.append(chave, v === null ? '' : String(v))
  }
  return saida
}
async function stripe(metodo, caminho, corpo) {
  const r = await fetch(`https://api.stripe.com/v1/${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${CHAVE}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: corpo ? codificar(corpo) : undefined,
  })
  const json = await r.json()
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${json.error?.message ?? r.status}`)
  return json
}
const listar = async (caminho) => (await stripe('GET', caminho)).data

/* ── produtos e preços ────────────────────────────────────────────────────── */
const produtosExistentes = await listar('products?limit=100&active=true')
const precosDoPortal = []

for (const plano of PLANOS) {
  const metadata = {
    hausone_plan: plano.chave,
    max_users: plano.usuarios ?? 'unlimited',
    sort_order: plano.ordem,
  }
  let produto = produtosExistentes.find((p) => p.metadata?.hausone_plan === plano.chave)
  if (produto) {
    produto = await stripe('POST', `products/${produto.id}`, { name: plano.nome, metadata })
    console.log(`produto  ${plano.chave}: já existia (${produto.id})`)
  } else {
    produto = await stripe('POST', 'products', { name: plano.nome, metadata })
    console.log(`produto  ${plano.chave}: criado (${produto.id})`)
  }

  const precos = []
  for (const [intervalo, valor] of [['month', plano.mensal], ['year', plano.mensal * 10]]) {
    const lookup = `hausone_${plano.chave}_${intervalo === 'month' ? 'mensal' : 'anual'}`
    const [atual] = await listar(`prices?lookup_keys[]=${lookup}&active=true`)
    if (atual && atual.unit_amount === valor && atual.product === produto.id) {
      console.log(`preço    ${lookup}: já existia (R$ ${(valor / 100).toFixed(2)})`)
      precos.push(atual.id)
      continue
    }
    const novo = await stripe('POST', 'prices', {
      product: produto.id,
      currency: 'brl',
      unit_amount: valor,
      recurring: { interval: intervalo },
      lookup_key: lookup,
      transfer_lookup_key: atual ? 'true' : undefined,
      metadata: { hausone_plan: plano.chave, interval: intervalo },
    })
    if (atual) await stripe('POST', `prices/${atual.id}`, { active: 'false' })
    console.log(`preço    ${lookup}: ${atual ? 'trocado' : 'criado'} (R$ ${(valor / 100).toFixed(2)})`)
    precos.push(novo.id)
  }
  precosDoPortal.push({ product: produto.id, prices: precos })
}

/* ── portal do cliente ────────────────────────────────────────────────────── */
const portalCfg = {
  business_profile: { headline: 'HausOne: gerencie a assinatura do seu escritório.' },
  features: {
    payment_method_update: { enabled: 'true' },
    invoice_history: { enabled: 'true' },
    customer_update: { enabled: 'true', allowed_updates: ['email', 'tax_id', 'address'] },
    subscription_cancel: { enabled: 'true', mode: 'at_period_end', proration_behavior: 'none' },
    subscription_update: {
      enabled: 'true',
      default_allowed_updates: ['price'],
      proration_behavior: 'create_prorations',
      products: precosDoPortal,
    },
  },
  metadata: { hausone: 'portal' },
}
const portais = await listar('billing_portal/configurations?limit=100&active=true')
const portal = portais.find((p) => p.metadata?.hausone === 'portal')
if (portal) {
  await stripe('POST', `billing_portal/configurations/${portal.id}`, portalCfg)
  console.log(`portal   atualizado (${portal.id})`)
} else {
  const novo = await stripe('POST', 'billing_portal/configurations', portalCfg)
  console.log(`portal   criado (${novo.id})`)
}

/* ── webhook ──────────────────────────────────────────────────────────────── */
const webhooks = await listar('webhook_endpoints?limit=100')
const webhook = webhooks.find((w) => w.url === WEBHOOK_URL)
if (webhook) {
  await stripe('POST', `webhook_endpoints/${webhook.id}`, { enabled_events: WEBHOOK_EVENTOS })
  console.log(`webhook  já existia, eventos atualizados (${webhook.id})`)
  if (!env.STRIPE_WEBHOOK_SECRET) {
    console.log('AVISO: .env.dev sem STRIPE_WEBHOOK_SECRET e o Stripe só mostra o segredo na criação.')
    console.log('       Apague o endpoint no painel e rode de novo, ou role o segredo no painel.')
  }
} else {
  const novo = await stripe('POST', 'webhook_endpoints', {
    url: WEBHOOK_URL,
    enabled_events: WEBHOOK_EVENTOS,
    description: 'HausOne — assinatura (dev)',
    metadata: { hausone: 'webhook' },
  })
  appendFileSync(ARQUIVO_ENV, `\n# Segredo do webhook do Stripe (dev), gravado por scripts/stripe-setup.mjs\nSTRIPE_WEBHOOK_SECRET=${novo.secret}\n`)
  console.log(`webhook  criado (${novo.id}); segredo gravado no .env.dev`)
}

console.log(`\npronto. webhook aponta para ${WEBHOOK_URL}`)
