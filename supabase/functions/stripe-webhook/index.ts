/*
  stripe-webhook — onde o escritório nasce, e onde a assinatura é espelhada.

  verify_jwt = false: quem chama é o Stripe, que não carrega JWT. O que faz o
  papel da sessão é o cabeçalho Stripe-Signature, conferido contra
  STRIPE_WEBHOOK_SECRET ANTES de qualquer leitura do corpo como JSON e antes de
  qualquer escrita. Assinatura que não confere = 400 e nada gravado. A
  conferência é HMAC-SHA256 manual com tolerância de 5 minutos
  (_shared/stripe.ts explica por que não o SDK).

  IDEMPOTÊNCIA, por public.stripe_webhook_events (0133):
    1. insere o id do evento ANTES de agir. Conflito na PK = já visto;
    2. já visto com result processed/ignored: 200 sem reprocessar;
    3. já visto com result failed, ou preso sem result há mais de 5 minutos
       (a função morreu no meio): retoma, e é a reentrega do Stripe que faz isso;
    4. já visto sem result há menos de 5 minutos: outra entrega do mesmo evento
       está em andamento agora. 409, e o Stripe tenta de novo mais tarde;
    5. erro no tratamento: result failed, mensagem no `error` e 500, para o
       Stripe reentregar (retentativas por até 3 dias).
  O payload NÃO é guardado (traz nome e e-mail de quem pagou; o Stripe guarda).

  NUNCA O ESTADO QUE VEIO NO EVENTO
    O evento diz O QUE mudou; o estado é lido da API na hora
    (_shared/subscription.ts). Eventos chegam fora de ordem, e lendo da API
    todo evento escreve o estado de agora.

  EVENTOS
    checkout.session.completed      cria o escritório (abaixo) e manda o link
                                    de criar senha
    customer.subscription.created   espelha a assinatura
    customer.subscription.updated   idem
    customer.subscription.deleted   idem (a API devolve a cancelada)
    invoice.payment_failed          espelha e carimba past_due_since
    invoice.paid                    espelha e limpa past_due_since se voltou
    customer.subscription.trial_will_end  só registra; o aviso no app sai de
                                    trial_end
    qualquer outro                  ignored

  CHECKOUT CONCLUÍDO → ESCRITÓRIO
    A sessão vem do evento assinado, e dela só se usa o que o próprio Stripe
    escreveu: id, customer, subscription e o metadata.intent_id que
    start-subscription pôs lá. Nome do escritório, nome e e-mail do Diretor vêm
    da INTENÇÃO no banco, não do que foi digitado no Checkout (o e-mail lá é o
    mesmo, travado pelo customer_email). Passos e desfazer em
    _shared/provision-tenant.ts.

    E-mail que ganhou conta entre o formulário e o pagamento: o escritório não
    é criado, o evento fica failed (o Stripe reentrega) e a intenção fica em
    `paid`, que é a lista que alguém precisa olhar (0133). A assinatura NÃO é
    cancelada sozinha: cancelar pagamento de cliente por inferência é pior do
    que deixar alguém decidir em 14 dias de teste.

  O LINK DE CRIAR SENHA
    Sai DEPOIS de o escritório existir, e falha dele não desfaz nada: o
    escritório fica, o evento fica processed e o motivo vai em `error`
    ("setup_email_failed: ..."). Reenviar: a pessoa usa "Mandar o link de novo"
    (resend-setup-link), ou alguém chama a mesma função com o e-mail dela.
*/

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.111.0'
import { errorResponse, HttpError, readRawBody } from '../_shared/http.ts'
import { EmailAlreadyRegisteredError, provisionTenant } from '../_shared/provision-tenant.ts'
import { sendSetupLink } from '../_shared/setup-link.ts'
import { invoiceSubscriptionId, type StripeObject, stripeId, stripeRequest, verifyStripeSignature } from '../_shared/stripe.ts'
import { subscriptionRowFromStripe } from '../_shared/subscription.ts'
import { serviceClient } from '../_shared/supabase.ts'

const FN = 'stripe-webhook'
const STALE_MS = 5 * 60 * 1000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type Outcome = { result: 'processed' | 'ignored'; note?: string }

function plainResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/* ── Idempotência ─────────────────────────────────────────────────────────── */

async function claimEvent(
  admin: SupabaseClient,
  id: string,
  type: string,
): Promise<'claimed' | 'done' | 'in_flight'> {
  const { error } = await admin.from('stripe_webhook_events').insert({ id, type })
  if (!error) return 'claimed'
  if (error.code !== '23505') throw new Error(`registrar evento: ${error.code} ${error.message}`)

  const staleBefore = new Date(Date.now() - STALE_MS).toISOString()
  const { data: retaken, error: retakeError } = await admin
    .from('stripe_webhook_events')
    .update({ result: null, processed_at: null, error: null, received_at: new Date().toISOString() })
    .eq('id', id)
    .or(`result.eq.failed,and(result.is.null,received_at.lt.${staleBefore})`)
    .select('id')
  if (retakeError) throw new Error(`retomar evento: ${retakeError.code} ${retakeError.message}`)
  if (retaken && retaken.length > 0) return 'claimed'

  const { data: row, error: readError } = await admin
    .from('stripe_webhook_events')
    .select('result')
    .eq('id', id)
    .maybeSingle()
  if (readError) throw new Error(`ler evento: ${readError.code} ${readError.message}`)
  return row?.result === 'processed' || row?.result === 'ignored' ? 'done' : 'in_flight'
}

async function finishEvent(
  admin: SupabaseClient,
  id: string,
  result: 'processed' | 'ignored' | 'failed',
  note?: string,
): Promise<void> {
  const { error } = await admin
    .from('stripe_webhook_events')
    .update({ result, processed_at: new Date().toISOString(), error: note ? note.slice(0, 2000) : null })
    .eq('id', id)
  if (error) console.error(`[${FN}] fechar evento ${id}: ${error.code} ${error.message}`)
}

/* ── Assinatura ───────────────────────────────────────────────────────────── */

async function syncSubscription(
  admin: SupabaseClient,
  subscriptionId: string,
  { paymentFailed = false }: { paymentFailed?: boolean } = {},
): Promise<Outcome> {
  if (!/^sub_[A-Za-z0-9]{1,250}$/.test(subscriptionId)) return { result: 'ignored', note: 'subscription id invalido' }

  const { data: row, error } = await admin
    .from('tenant_subscriptions')
    .select('tenant_id, plan_key, past_due_since')
    .eq('stripe_subscription_id', subscriptionId)
    .maybeSingle()
  if (error) throw new Error(`ler tenant_subscriptions: ${error.code} ${error.message}`)

  /* Sem linha: a assinatura ainda não virou escritório (o checkout.session
     .completed é quem cria, e ele lê a assinatura da API na hora), ou não é
     nossa. Nada a espelhar. */
  if (!row) return { result: 'ignored', note: 'assinatura sem escritorio' }

  const sub = await stripeRequest('GET', `subscriptions/${subscriptionId}`)
  const next = await subscriptionRowFromStripe(admin, sub, { previous: row, paymentFailed })

  const { error: updateError } = await admin
    .from('tenant_subscriptions')
    .update(next)
    .eq('tenant_id', row.tenant_id)
  if (updateError) throw new Error(`atualizar tenant_subscriptions: ${updateError.code} ${updateError.message}`)

  return { result: 'processed' }
}

/* ── Checkout concluído ───────────────────────────────────────────────────── */

async function handleCheckoutCompleted(admin: SupabaseClient, session: StripeObject): Promise<Outcome> {
  if (session.mode !== 'subscription') return { result: 'ignored', note: 'checkout fora de assinatura' }
  if (session.status !== 'complete') return { result: 'ignored', note: `checkout ${String(session.status)}` }

  const intentId = session.metadata?.intent_id ?? session.client_reference_id
  if (typeof intentId !== 'string' || !UUID_RE.test(intentId)) {
    return { result: 'ignored', note: 'checkout sem intent_id' }
  }

  const { data: intent, error } = await admin
    .from('subscription_intents')
    .select('id, office_name, contact_name, email, plan_key, status, stripe_checkout_session_id, paid_at')
    .eq('id', intentId)
    .maybeSingle()
  if (error) throw new Error(`ler intencao: ${error.code} ${error.message}`)
  if (!intent) return { result: 'ignored', note: 'intencao inexistente' }
  if (intent.stripe_checkout_session_id && intent.stripe_checkout_session_id !== session.id) {
    console.warn(`[${FN}] sessao ${session.id} nao e a da intencao ${intent.id}`)
    return { result: 'ignored', note: 'sessao diferente da intencao' }
  }
  if (intent.status === 'converted') return { result: 'ignored', note: 'intencao ja convertida' }

  const subscriptionId = stripeId(session.subscription)
  const customerId = stripeId(session.customer)
  if (!subscriptionId || !customerId) throw new Error('checkout concluido sem subscription ou customer')

  const sub = await stripeRequest('GET', `subscriptions/${subscriptionId}`)
  if (stripeId(sub.customer) !== customerId) throw new Error('subscription de outro customer')

  const { error: paidError } = await admin
    .from('subscription_intents')
    .update({
      status: 'paid',
      paid_at: intent.paid_at ?? new Date().toISOString(),
      stripe_customer_id: customerId,
      stripe_checkout_session_id: session.id,
    })
    .eq('id', intent.id)
    .neq('status', 'converted')
  if (paidError) throw new Error(`marcar intencao paga: ${paidError.code} ${paidError.message}`)

  const subscription = await subscriptionRowFromStripe(admin, sub)

  let created
  try {
    created = await provisionTenant(admin, {
      officeName: intent.office_name,
      directorName: intent.contact_name,
      directorEmail: String(intent.email),
      subscription,
      afterCreate: async ({ tenantId }) => {
        const { data, error: convError } = await admin
          .from('subscription_intents')
          .update({ status: 'converted', converted_at: new Date().toISOString(), tenant_id: tenantId })
          .eq('id', intent.id)
          .eq('status', 'paid')
          .select('id')
        if (convError) throw new Error(`converter intencao: ${convError.code} ${convError.message}`)
        if (!data || data.length !== 1) throw new Error('intencao mudou de estado durante a criacao')
      },
    })
  } catch (e) {
    if (e instanceof EmailAlreadyRegisteredError) {
      console.error(`[${FN}] intencao ${intent.id}: e-mail ganhou conta antes do pagamento; escritorio NAO criado`)
      throw new Error(`email_already_registered: intencao ${intent.id} paga sem escritorio; decidir a mao`)
    }
    throw e
  }

  console.log(`[${FN}] escritorio ${created.slug} (${created.tenantId}) criado da intencao ${intent.id}`)

  const sent = await sendSetupLink(admin, String(intent.email))
  if (!sent.ok) {
    console.error(`[${FN}] link de criar senha nao saiu (tenant ${created.tenantId}): ${sent.reason}`)
    return { result: 'processed', note: `setup_email_failed: ${sent.reason}` }
  }
  return { result: 'processed' }
}

/* ── Roteamento ───────────────────────────────────────────────────────────── */

async function handle(admin: SupabaseClient, event: StripeObject): Promise<Outcome> {
  const object = event.data?.object ?? {}
  switch (event.type) {
    case 'checkout.session.completed':
      return await handleCheckoutCompleted(admin, object)
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return await syncSubscription(admin, String(object.id))
    case 'invoice.payment_failed':
    case 'invoice.paid': {
      const subscriptionId = invoiceSubscriptionId(object)
      if (!subscriptionId) return { result: 'ignored', note: 'fatura sem assinatura' }
      return await syncSubscription(admin, subscriptionId, {
        paymentFailed: event.type === 'invoice.payment_failed',
      })
    }
    case 'customer.subscription.trial_will_end':
      return { result: 'processed', note: 'so registro; o aviso do app sai de trial_end' }
    default:
      return { result: 'ignored' }
  }
}

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Método não suportado.')

    const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
    if (!secret) {
      console.error(`[${FN}] STRIPE_WEBHOOK_SECRET ausente`)
      return plainResponse({ error: 'not_configured' }, 500)
    }

    const raw = await readRawBody(req)
    if (!(await verifyStripeSignature(raw, req.headers.get('stripe-signature'), secret))) {
      return plainResponse({ error: 'invalid_signature' }, 400)
    }

    let event: StripeObject
    try {
      event = JSON.parse(raw)
    } catch {
      return plainResponse({ error: 'invalid_body' }, 400)
    }
    const id = typeof event.id === 'string' ? event.id : ''
    const type = typeof event.type === 'string' ? event.type : ''
    if (!/^evt_[A-Za-z0-9]{1,250}$/.test(id) || !/^[a-z0-9_.]{1,100}$/.test(type)) {
      return plainResponse({ error: 'invalid_event' }, 400)
    }

    const admin = serviceClient()
    const claim = await claimEvent(admin, id, type)
    if (claim === 'done') return plainResponse({ received: true, duplicate: true })
    if (claim === 'in_flight') return plainResponse({ error: 'in_flight' }, 409)

    try {
      const outcome = await handle(admin, event)
      await finishEvent(admin, id, outcome.result, outcome.note)
      return plainResponse({ received: true, result: outcome.result })
    } catch (error) {
      const message = (error as Error).message ?? String(error)
      console.error(`[${FN}] evento ${id} (${type}) falhou: ${message}`)
      await finishEvent(admin, id, 'failed', message)
      return plainResponse({ error: 'processing_failed' }, 500)
    }
  } catch (error) {
    return errorResponse(req, error, FN)
  }
})

