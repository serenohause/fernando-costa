import { WriteError } from '@/lib/db-errors'
import { formatBrl, isPlanKey, planPriceCents } from '@/lib/plan-catalog'
import type { Plan, TenantAccess, TenantSubscription } from './types'

/*
  REGRAS DE TELA DA ASSINATURA, sem React e sem rede.

  Quem decide acesso é o banco (tenant_access_state, 0134/0138) e quem decide
  limite é o trigger da 0135. Isto aqui só traduz o que eles já decidiram para
  o que a tela de prototypes/assinatura.html escreve.
*/

/* ── O claim do JWT ──────────────────────────────────────────────────────
   O claim é escrito pelo hook do token (custom_access_token_hook) e mora SÓ no
   JWT: `user.app_metadata` do supabase-js vem do usuário do Auth, não do
   token, e não tem `tenant_access`. Ler o payload é ler o que o servidor
   assinou; nada aqui o valida, e nada precisa: a RLS é quem nega. */
export function tenantAccessFromToken(accessToken: string | undefined | null): TenantAccess | null {
  if (!accessToken) return null
  try {
    const payload = accessToken.split('.')[1]
    if (!payload) return null
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const value = JSON.parse(json)?.app_metadata?.tenant_access
    return value === 'ok' || value === 'grace' || value === 'suspended' ? value : null
  } catch {
    return null
  }
}

/* ── Datas ─────────────────────────────────────────────────────────────── */

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate())
}

export function addDays(value: Date, days: number): Date {
  const d = startOfDay(value)
  d.setDate(d.getDate() + days)
  return d
}

/* Dias de calendário de hoje até `target` (0 = hoje). */
export function daysUntil(target: Date, now = new Date()): number {
  return Math.round((startOfDay(target).getTime() - startOfDay(now).getTime()) / DAY_MS)
}

export const fullDate = (value: Date) => value.toLocaleDateString('pt-BR')
export const shortDate = (value: Date) =>
  value.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/*
  O FIM DO TESTE. O Stripe grava `trial_end` como o instante da primeira
  cobrança (assinatura + 14 dias). O último dia com tudo liberado é a véspera:
  assinou 26/11, último dia 09/12, cobrança 10/12 — o cenário do protótipo.
*/
export function trialDates(sub: Pick<TenantSubscription, 'trial_end'>) {
  if (!sub.trial_end) return null
  const firstCharge = startOfDay(new Date(sub.trial_end))
  return { lastDay: addDays(firstCharge, -1), firstCharge }
}

/* ── Valor ─────────────────────────────────────────────────────────────────
   Preço de tabela (src/lib/plan-catalog.ts), não o da fatura: o webhook não
   espelha valor. Ver o cabeçalho daquele arquivo. */
export function planAmountLabel(sub: Pick<TenantSubscription, 'plan_key' | 'billing_interval'>) {
  if (!isPlanKey(sub.plan_key) || !sub.billing_interval) return null
  return formatBrl(planPriceCents(sub.plan_key, sub.billing_interval === 'year' ? 'anual' : 'mensal'), true)
}

/* ── O estado da tela 6 ─────────────────────────────────────────────────── */

export type SubscriptionTone = 'blue' | 'emerald' | 'rose' | 'amber' | 'neutral'

export type SubscriptionView =
  | 'trial'
  | 'active'
  | 'payment_failed'
  | 'canceling'
  | 'courtesy'
  | 'pending'

/*
  Os cinco estados do protótipo, mais `pending` para o que ele não desenhou
  (incomplete, incomplete_expired, paused: primeiro pagamento pendente ou
  assinatura parada, que o fluxo de teste com cartão quase nunca produz).
  `canceling` cobre os dois jeitos de estar cancelada e ainda funcionar:
  cancelamento pedido no fim do período (cancel_at_period_end) e canceled com
  ended_at ainda no futuro.
*/
export function subscriptionView(sub: Pick<TenantSubscription, 'status' | 'cancel_at_period_end'>): SubscriptionView {
  if (sub.status === 'courtesy') return 'courtesy'
  if (sub.status === 'canceled') return 'canceling'
  if ((sub.status === 'trialing' || sub.status === 'active') && sub.cancel_at_period_end) return 'canceling'
  if (sub.status === 'trialing') return 'trial'
  if (sub.status === 'active') return 'active'
  if (sub.status === 'past_due' || sub.status === 'unpaid') return 'payment_failed'
  return 'pending'
}

export const VIEW_BADGE: Record<SubscriptionView, { tone: SubscriptionTone; label: string }> = {
  trial: { tone: 'blue', label: 'Em teste' },
  active: { tone: 'emerald', label: 'Ativa' },
  payment_failed: { tone: 'rose', label: 'Pagamento falhou' },
  canceling: { tone: 'amber', label: 'Cancelada' },
  courtesy: { tone: 'neutral', label: 'Cortesia' },
  pending: { tone: 'neutral', label: 'Pagamento pendente' },
}

/* O fim do acesso de uma assinatura cancelada (pedida ou efetivada). */
export function accessEndsAt(sub: Pick<TenantSubscription, 'status' | 'ended_at' | 'current_period_end'>) {
  const value = sub.status === 'canceled' ? sub.ended_at : sub.current_period_end
  return value ? new Date(value) : null
}

/* Os 90 dias de guarda (decisão do usuário) contam do fim do acesso. */
export const DATA_RETENTION_DAYS = 90

/* Os 7 dias de tolerância (decisão do usuário) contam da primeira falha. */
export const GRACE_DAYS = 7

/* ── Limite de usuários ─────────────────────────────────────────────────── */

export type SeatLimit = {
  officeName: string
  planName: string
  maxUsers: number
  activeCount: number
  nextPlan: Plan | null
}

/*
  O plano está cheio quando há limite (assinatura que não é cortesia, plano
  com max_users) e os ativos já chegaram nele. A MESMA conta do trigger da
  0135; o banco confere de novo ao salvar.
*/
export function seatLimitReached(
  sub: TenantSubscription | null,
  activeCount: number | undefined,
): boolean {
  if (!sub || sub.status === 'courtesy' || activeCount === undefined) return false
  const max = sub.plan?.max_users
  return max != null && activeCount >= max
}

/* O plano logo acima, pela ordem de vitrine, para a frase "mude para o plano X". */
export function nextPlanOf(current: Plan | null, plans: Plan[]): Plan | null {
  if (!current) return null
  return (
    plans
      .filter((p) => p.active && p.display_order > current.display_order)
      .sort((a, b) => a.display_order - b.display_order)[0] ?? null
  )
}

export function seatLimitSentence(limit: SeatLimit): string {
  return `O ${limit.officeName} está no plano ${limit.planName}, que comporta até ${limit.maxUsers} usuários, e os ${limit.maxUsers} lugares estão ocupados.`
}

export function seatLimitAdvice(limit: SeatLimit): string {
  const next = limit.nextPlan
  const upgrade = next
    ? `mude para o plano ${next.name} (${next.max_users == null ? 'sem limite de usuários' : `até ${next.max_users} usuários`})`
    : 'mude de plano'
  return `Para cadastrar mais alguém, ${upgrade} ou desative quem saiu do escritório.`
}

/*
  O ERRO DO TRIGGER (0135): P0001 com a mensagem estável `seat_limit_reached`.
  Chega assim pela Data API (cadastro e edição de colaborador). Pela edge
  function de aprovação de acesso ele NÃO chega: a função devolve 500 genérico
  para qualquer erro do banco que não esteja no mapa dela.
*/
export function isSeatLimitError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null
  return e?.code === 'P0001' && e?.message?.trim() === 'seat_limit_reached'
}

export class SeatLimitError extends WriteError {
  constructor(message: string) {
    super(message)
    this.name = 'SeatLimitError'
  }
}
