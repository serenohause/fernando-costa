import { FUNNEL_STAGE, type FunnelStage } from '../../lib/enums.ts'
import { periodToParams, type Period } from '../../lib/period.ts'
import { inRange, isPeriodToken, parsePeriodToken, periodPhrase, periodSubtitle, periodToken } from '../../lib/recorte-period.ts'

/*
  O RECORTE DE NEGOCIAÇÕES — "a lista por trás de um número" do Pipeline
  (prototypes/janelas.html, RECORTE), no mesmo formato do recorte financeiro.

  O id mora em `?ficha=recorte:<id>`, então é texto curto e legível:

    negociacoes.ativas                  todas as ativas
    negociacoes.ganhas.2026-12          ganhas com fechamento em dezembro
    negociacoes.ganhas.d30              ganhas nos últimos 30 dias
    negociacoes.perdidas.todo           perdidas, todo o período
    negociacoes.fechadas.todo           ganhas + perdidas (a base da conversão)
    negociacoes.etapa.proposal_sent     ativas paradas numa etapa do funil
    negociacoes.paradas                 ativas sem movimento há mais de 5 dias
    negociacoes.paradas.30              … há mais de 30 dias
    negociacoes.risco                   ativas com a previsão de fechamento vencida
    ….resp.<colaborador>                qualquer um dos acima, de um responsável

  GANHAS, PERDIDAS E FECHADAS contam pela DATA DE FECHAMENTO (`closed_at`): é a
  data em que o número do cartão muda. "Paradas" é a conta do aviso âmbar do
  Pipeline — `updated_at` (ou a criação) mais antigo que N dias inteiros.
  "Em risco" é a régua do KPI do Painel Comercial (`useFunnelCounts`) e do
  crachá do quadro (`isExpectedCloseOverdue`): a previsão (coluna `date`, lida
  como meia-noite UTC) antes de agora.

  Arquivo puro: o teste Node (tests/janelas-recortes-listas.mjs) importa daqui.
*/

export type NegRecorteKind = 'ativas' | 'ganhas' | 'perdidas' | 'fechadas' | 'etapa' | 'paradas' | 'risco'

export type NegRecorteDef = {
  kind: NegRecorteKind
  period: Period
  stage: FunnelStage | null
  stalledDays: number
  ownerId: string | null
}

export const NEG_PREFIX = 'negociacoes'
export const STALLED_DEFAULT = 5

const STAGES = Object.keys(FUNNEL_STAGE) as FunnelStage[]
const ID = /^[0-9a-zA-Z-]{1,64}$/
const ALL: Period = { k: 'all' }

export function isNegRecorte(id: string): boolean {
  return id.startsWith(`${NEG_PREFIX}.`)
}

export function parseNegRecorte(id: string): NegRecorteDef | null {
  const parts = id.split('.')
  if (parts[0] !== NEG_PREFIX) return null
  let ownerId: string | null = null
  const respAt = parts.indexOf('resp')
  if (respAt >= 0) {
    const owner = parts[respAt + 1]
    if (!owner || !ID.test(owner) || parts.length !== respAt + 2) return null
    ownerId = owner
    parts.length = respAt
  }
  const [, kind, arg, extra] = parts
  if (extra !== undefined) return null
  const base = { period: ALL, stage: null, stalledDays: STALLED_DEFAULT, ownerId }
  switch (kind) {
    case 'ativas':
    case 'risco':
      return arg === undefined ? { ...base, kind } : null
    case 'ganhas':
    case 'perdidas':
    case 'fechadas': {
      if (arg !== undefined && !isPeriodToken(arg)) return null
      return { ...base, kind, period: parsePeriodToken(arg)! }
    }
    case 'etapa':
      return arg && (STAGES as string[]).includes(arg) ? { ...base, kind, stage: arg as FunnelStage } : null
    case 'paradas': {
      if (arg === undefined) return { ...base, kind }
      const days = Number(arg)
      return /^\d{1,3}$/.test(arg) && days > 0 ? { ...base, kind, stalledDays: days } : null
    }
    default:
      return null
  }
}

export function serializeNegRecorte(def: NegRecorteDef): string {
  const parts: string[] = [NEG_PREFIX, def.kind]
  if (def.kind === 'ganhas' || def.kind === 'perdidas' || def.kind === 'fechadas') parts.push(periodToken(def.period))
  if (def.kind === 'etapa' && def.stage) parts.push(def.stage)
  if (def.kind === 'paradas' && def.stalledDays !== STALLED_DEFAULT) parts.push(String(def.stalledDays))
  if (def.ownerId) parts.push('resp', def.ownerId)
  return parts.join('.')
}

/* ── A regra, sobre uma linha ──────────────────────────────────────────── */

export type NegRowLike = {
  status: string
  funnel_stage: string
  closed_at: string | null
  updated_at: string | null
  created_at: string
  commercial_owner_id: string | null
  expected_close_date?: string | null
}

const DAY_MS = 86_400_000

/* A previsão de fechamento venceu: `new Date('AAAA-MM-DD')` é meia-noite UTC,
   como em `isExpectedCloseOverdue` (pipeline/filters.ts) e no `lte` de
   `overdueUtcDateBound` (dashboards/overview.ts). */
export function isCloseOverdue(row: Pick<NegRowLike, 'expected_close_date'>, now: Date): boolean {
  return Boolean(row.expected_close_date && new Date(row.expected_close_date).getTime() < now.getTime())
}

/* Dias INTEIROS desde o último movimento — o `differenceInDays` do aviso âmbar. */
export function daysStalled(row: Pick<NegRowLike, 'updated_at' | 'created_at'>, now: Date): number {
  const last = new Date(row.updated_at ?? row.created_at).getTime()
  return Math.floor((now.getTime() - last) / DAY_MS)
}

export function rowInNegRecorte(row: NegRowLike, def: NegRecorteDef, today: string, now: Date): boolean {
  if (def.ownerId && row.commercial_owner_id !== def.ownerId) return false
  switch (def.kind) {
    case 'ativas':
      return row.status === 'active'
    case 'etapa':
      return row.status === 'active' && row.funnel_stage === def.stage
    case 'paradas':
      return row.status === 'active' && daysStalled(row, now) > def.stalledDays
    case 'risco':
      return row.status === 'active' && isCloseOverdue(row, now)
    case 'ganhas':
      return row.status === 'won' && inRange(row.closed_at, def.period, today)
    case 'perdidas':
      return row.status === 'lost' && inRange(row.closed_at, def.period, today)
    case 'fechadas':
      return (row.status === 'won' || row.status === 'lost') && inRange(row.closed_at, def.period, today)
  }
}

/* ── Textos ────────────────────────────────────────────────────────────── */

const WORD: Record<'ganhas' | 'perdidas' | 'fechadas', string> = {
  ganhas: 'Ganhas',
  perdidas: 'Perdidas',
  fechadas: 'Fechadas',
}

function periodTitle(word: string, period: Period, today: string): string {
  if (period.k === 'all') return `${word} · todo o período`
  if (period.k === 'month') return `${word} em ${periodPhrase(period, today)}`
  if (period.k === 'custom') return `${word} no período`
  const phrase = periodPhrase(period, today)
  return phrase.startsWith('os ') ? `${word} n${phrase}` : `${word} ${phrase}`
}

/* O título da janela e a migalha. Com responsável, o nome entra no título. */
export function negRecorteTitle(def: NegRecorteDef, today: string, ownerName?: string | null): { title: string; crumb: string } {
  let title: string
  let crumb: string
  switch (def.kind) {
    case 'ativas':
      title = 'Negociações ativas'
      crumb = 'Ativas'
      break
    case 'etapa':
      title = `Etapa: ${FUNNEL_STAGE[def.stage!]}`
      crumb = FUNNEL_STAGE[def.stage!]
      break
    case 'paradas':
      title = `Paradas há mais de ${def.stalledDays} dias`
      crumb = 'Paradas'
      break
    case 'risco':
      title = 'Negociações em risco'
      crumb = 'Em risco'
      break
    default:
      title = periodTitle(WORD[def.kind], def.period, today)
      crumb = def.period.k === 'all' ? WORD[def.kind] : title
  }
  return { title: ownerName ? `${title} · ${ownerName}` : title, crumb }
}

export function negRecorteSubtitle(def: NegRecorteDef, today: string): string {
  switch (def.kind) {
    case 'ativas':
      return 'Todo o funil · status Ativa'
    case 'etapa':
      return 'Negociações ativas nesta etapa do funil'
    case 'paradas':
      return 'Ativas sem movimento · pela última atualização'
    case 'risco':
      return 'Ativas com a previsão de fechamento vencida'
    default:
      return `${periodSubtitle(def.period, today)} · por data de fechamento`
  }
}

/* O rótulo do número grande do resumo. */
export function negRecorteLabel(def: NegRecorteDef): string {
  if (def.kind === 'ganhas') return 'Valor ganho'
  if (def.kind === 'perdidas') return 'Valor perdido'
  if (def.kind === 'fechadas') return 'Valor fechado'
  return 'Valor em negociação'
}

/*
  "VER NO PIPELINE" com o filtro mais próximo que a tela entende. Nas visões
  Ganhas e Perdidas o período do Pipeline também é por FECHAMENTO (revisão de
  somas), então o link de ganhas/perdidas leva o status, o PERÍODO e o
  responsável, e a tela mostra o mesmo número. "Fechadas" (ganhas + perdidas)
  não tem visão própria: vai sem status nem período.
*/
export function negRecorteScreen(def: NegRecorteDef, today: string): { label: string; href: string } {
  const params = new URLSearchParams()
  if (def.kind === 'ganhas') params.set('status', 'ganhas')
  else if (def.kind === 'perdidas') params.set('status', 'perdidas')
  else if (def.kind === 'ativas' || def.kind === 'paradas' || def.kind === 'risco') params.set('status', 'ativas')
  if ((def.kind === 'ganhas' || def.kind === 'perdidas') && def.period.k !== 'all') {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  }
  if (def.ownerId) params.set('responsavel', def.ownerId)
  const query = params.toString()
  return { label: 'Ver no Pipeline', href: `/Negociacoes${query ? `?${query}` : ''}` }
}
