/*
  De Subscription do Stripe para a linha de public.tenant_subscriptions (0133).

  Quem chama SEMPRE passa a assinatura lida da API naquele instante, e nunca o
  objeto que veio dentro do evento: eventos do Stripe chegam fora de ordem, e um
  `customer.subscription.updated` velho entregue depois de um novo regravaria
  um status que já não vale. Lendo da API, a ordem de chegada deixa de
  importar: todo evento escreve o estado de agora.

  past_due_since é a única coluna que não é cópia do Stripe. É de onde contam
  os 7 dias de tolerância (0134), e a regra é:
    - status past_due/unpaid: mantém a data que houver, ou carimba agora (o
      check tenant_subscriptions_past_due_has_since recusa past_due sem ela, e
      o status pode chegar antes do invoice.payment_failed);
    - invoice.payment_failed: mantém a que houver, ou carimba agora;
    - trialing/active: limpa (voltou a pagar, ou nunca deixou);
    - qualquer outro: mantém.
  Uma segunda falha no meio dos 7 dias não zera o relógio, que é o que a 0133
  pede.
*/

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.111.0'
import { type StripeObject, stripeId, subscriptionCurrentPeriodEnd, unixToIso } from './stripe.ts'

export const SUBSCRIPTION_STATUSES = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
] as const

export type SubscriptionRow = {
  plan_key: string | null
  status: string
  billing_interval: 'month' | 'year'
  stripe_customer_id: string
  stripe_subscription_id: string
  trial_end: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean
  canceled_at: string | null
  ended_at: string | null
  past_due_since: string | null
}

export async function planKeyForLookup(admin: SupabaseClient, lookupKey: string | null): Promise<string | null> {
  if (!lookupKey || !/^[a-z0-9_]{1,80}$/.test(lookupKey)) return null
  const { data, error } = await admin
    .from('plans')
    .select('key')
    .or(`stripe_lookup_key_monthly.eq.${lookupKey},stripe_lookup_key_yearly.eq.${lookupKey}`)
    .maybeSingle()
  if (error) throw new Error(`ler plans: ${error.code} ${error.message}`)
  return data?.key ?? null
}

export async function subscriptionRowFromStripe(
  admin: SupabaseClient,
  sub: StripeObject,
  {
    previous,
    paymentFailed = false,
  }: {
    previous?: { plan_key: string | null; past_due_since: string | null } | null
    paymentFailed?: boolean
  } = {},
): Promise<SubscriptionRow> {
  const status = String(sub.status)
  if (!(SUBSCRIPTION_STATUSES as readonly string[]).includes(status)) {
    throw new Error(`status de assinatura desconhecido: ${status}`)
  }

  const subscriptionId = stripeId(sub.id)
  const customerId = stripeId(sub.customer)
  if (!subscriptionId?.startsWith('sub_') || !customerId?.startsWith('cus_')) {
    throw new Error('assinatura do Stripe sem id ou sem customer')
  }

  const price = sub.items?.data?.[0]?.price ?? null
  const interval = price?.recurring?.interval
  if (interval !== 'month' && interval !== 'year') {
    throw new Error(`intervalo de cobranca inesperado: ${String(interval)}`)
  }

  /* Preço sem lookup key do catálogo (trocado à mão no painel, por exemplo):
     fica o plano que já estava, e o log avisa. Recusar faria o evento falhar
     para sempre e a assinatura parar de ser espelhada inteira. */
  let planKey = await planKeyForLookup(admin, price?.lookup_key ?? null)
  if (!planKey) {
    console.warn(`[subscription] preco ${stripeId(price)} sem plano conhecido; mantendo o anterior`)
    planKey = previous?.plan_key ?? null
  }
  if (!planKey) throw new Error('assinatura sem plano reconhecivel e sem plano anterior')

  let pastDueSince = previous?.past_due_since ?? null
  if (status === 'past_due' || status === 'unpaid' || paymentFailed) {
    pastDueSince = pastDueSince ?? new Date().toISOString()
  } else if (status === 'trialing' || status === 'active') {
    pastDueSince = null
  }

  let endedAt = unixToIso(sub.ended_at)
  if (status === 'canceled' && endedAt === null) {
    /* O check tenant_subscriptions_canceled_has_end exige a data. O Stripe
       sempre manda ended_at em assinatura cancelada; isto é rede, não regra. */
    endedAt = unixToIso(sub.canceled_at) ?? new Date().toISOString()
  }

  return {
    plan_key: planKey,
    status,
    billing_interval: interval,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscriptionId,
    trial_end: unixToIso(sub.trial_end),
    current_period_end: subscriptionCurrentPeriodEnd(sub),
    cancel_at_period_end: sub.cancel_at_period_end === true,
    canceled_at: unixToIso(sub.canceled_at),
    ended_at: endedAt,
    past_due_since: pastDueSince,
  }
}
