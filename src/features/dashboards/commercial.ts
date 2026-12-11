import { differenceInDays, parseISO, subDays } from 'date-fns'
import type { MonthYear } from '@/features/financial/types'
import type { NegotiationRow } from '@/features/pipeline/types'
import type { Database } from '@/lib/database.types'
import type { Period } from '@/lib/period'
import {
  cashFlowMonths,
  closedNegotiationsBetween,
  computeDelta,
  monthBounds,
  monthPoint,
  overdueUtcDateBound,
  type ComparisonWindow,
  type DateRange,
  type Delta,
  type DeltaKind,
  type MonthPoint,
} from './overview.ts'

/*
  AS CONTAS DO PAINEL COMERCIAL redesenhado (prototypes/paineis.html, tela
  #comercial, aprovada pelo usuário).

  Arquivo separado pelo mesmo motivo de overview.ts e executive.ts: só `import
  type` com alias e date-fns, para tests/painel-comercial.mjs carregar o módulo
  de verdade em Node. Os rótulos das etapas (`FUNNEL_STAGE`) entram por
  parâmetro, porque enums.ts vem por alias.

  OS DOIS BLOCOS DA TELA, e o que cada um lê:

  A. "Funil agora" — fotografia de AGORA, não segue o seletor de mês. O "vs 30
     dias atrás" de cada KPI é o mesmo funil reconstruído 30 dias antes, a partir
     de `negotiation_stage_history` (migration 0141). A conversão entre etapas é
     a regra do comentário da tabela, a mesma do teste 4.2 de
     supabase/tests/funnel-stage-history.sql.
  B. "Resultado de <mês>" — segue o seletor. Ganhas, perdidas, conversão e tempo
     de fechamento pelo `closed_at`, comparados com `comparisonWindow`
     (overview.ts): no mês corrente, o mesmo período do mês anterior.
*/

type FunnelStage = Database['public']['Enums']['funnel_stage']
type NegotiationStatus = Database['public']['Enums']['negotiation_status']

/* ═══ A. Funil agora ═════════════════════════════════════════════════════ */

/* O mínimo de cada negociação ATIVA hoje que o funil precisa. */
export type ActiveNegotiation = {
  id: string
  estimated_value: number | null
  expected_close_date: string | null
}

/* Uma linha do histórico, com as colunas da conversão e do "quem mudou depois
   de D". */
export type StageEvent = {
  negotiation_id: string
  changed_at: string
  funnel_stage: FunnelStage
  status: NegotiationStatus
  previous_funnel_stage: FunnelStage | null
  previous_status: NegotiationStatus | null
}

/* Uma linha do histórico com o estado completo — a "foto" de uma negociação. */
export type StageSnapshot = {
  negotiation_id: string
  changed_at: string
  status: NegotiationStatus
  estimated_value: number | null
  expected_close_date: string | null
}

export type FunnelState = {
  active: number
  value: number
  ticket: number
  atRisk: number
}

/* "vs 30 dias atrás": o mesmo instante, trinta dias antes. */
export const FUNNEL_COMPARE_DAYS = 30

export function funnelCompareInstant(now: Date = new Date()): Date {
  return subDays(now, FUNNEL_COMPARE_DAYS)
}

/*
  O funil de agora, sobre as ativas de hoje. Valor e ticket são a mesma conta de
  `funnelMetrics` (list.ts); "em risco" é a régua de `isExpectedCloseOverdue`.
*/
export function funnelStateOf(active: ActiveNegotiation[], at: Date): FunnelState {
  const bound = overdueUtcDateBound(at)
  const value = active.reduce((total, row) => total + (row.estimated_value ?? 0), 0)
  const valued = active.filter((row) => row.estimated_value != null).length
  return {
    active: active.length,
    value,
    ticket: valued > 0 ? value / valued : 0,
    atRisk: active.filter(
      (row) => row.expected_close_date != null && row.expected_close_date <= bound,
    ).length,
  }
}

/*
  O HISTÓRICO COBRE A DATA? — e por que a pergunta existe.

  O gatilho da 0141 só observa o que muda DEPOIS de instalado. O backfill da
  mesma migration deu a cada negociação uma linha com o estado do dia da
  migration, datada na entrada no funil: ela diz ONDE a negociação estava, não
  quanto valia ou qual previsão tinha 30 dias antes disso. Uma proposta revista
  de R$ 300 mil para R$ 180 mil uma semana antes da migration aparece como R$
  180 mil "desde sempre". Comparar com essa foto seria comparar o funil com uma
  versão inventada dele.

  O banco não guarda o instante da migration. O que ele guarda é o primeiro
  evento OBSERVADO (`is_backfill = false`): o gatilho com certeza já estava lá
  nesse instante. Então a data está coberta quando ela vem DEPOIS do primeiro
  evento observado. É conservador — um escritório sem nenhum movimento nos
  primeiros dias depois da migration fica alguns dias a mais em "sem base" —,
  e nunca afirma uma comparação que o dado não sustenta.
*/
export function historyCovers(firstObservedAt: string | null, at: Date): boolean {
  return firstObservedAt != null && parseISO(firstObservedAt).getTime() <= at.getTime()
}

/*
  As negociações que MUDARAM depois de `at` — as únicas cujo estado em `at`
  difere do de hoje. Sai das linhas da janela de 12 meses que a conversão já
  baixa (`at` está dentro dela).
*/
export function movedSince(events: Pick<StageEvent, 'negotiation_id' | 'changed_at'>[], at: Date): string[] {
  const t = at.getTime()
  return [
    ...new Set(
      events.filter((row) => parseISO(row.changed_at).getTime() > t).map((row) => row.negotiation_id),
    ),
  ]
}

/*
  O FUNIL EM `at`, reconstruído — a consulta do teste 4.1 de
  funnel-stage-history.sql ("última linha de cada negociação com changed_at <=
  D"), sem baixar o histórico inteiro:

  - negociação que NÃO mudou depois de `at` está hoje como estava em `at`: entra
    pelo estado atual (`activeNow`). Se hoje está ganha ou perdida e não mudou
    desde `at`, já estava encerrada lá.
  - negociação que mudou depois de `at` entra pela última linha dela até `at`
    (`snapshots`, só dessas). Sem linha até `at`, ela ainda não existia.

  `null` quando o histórico não cobre `at` — a tela escreve "sem base".
*/
export function funnelStateAt({
  at,
  firstObservedAt,
  activeNow,
  moved,
  snapshots,
}: {
  at: Date
  firstObservedAt: string | null
  activeNow: ActiveNegotiation[]
  moved: string[]
  snapshots: StageSnapshot[]
}): FunnelState | null {
  if (!historyCovers(firstObservedAt, at)) return null

  const movedSet = new Set(moved)
  const t = at.getTime()
  const lastUpTo = new Map<string, StageSnapshot>()
  for (const row of snapshots) {
    if (!movedSet.has(row.negotiation_id)) continue
    if (parseISO(row.changed_at).getTime() > t) continue
    const seen = lastUpTo.get(row.negotiation_id)
    if (!seen || parseISO(row.changed_at).getTime() > parseISO(seen.changed_at).getTime()) {
      lastUpTo.set(row.negotiation_id, row)
    }
  }

  const activeAt: ActiveNegotiation[] = [
    ...activeNow.filter((row) => !movedSet.has(row.id)),
    ...[...lastUpTo.values()]
      .filter((row) => row.status === 'active')
      .map((row) => ({
        id: row.negotiation_id,
        estimated_value: row.estimated_value,
        expected_close_date: row.expected_close_date,
      })),
  ]

  return funnelStateOf(activeAt, at)
}

/* "sem base" do DeltaText — a mesma forma de `computeDelta` quando o anterior
   é zero. */
export const NO_BASE: Delta = { direction: 'none', good: true, text: '' }

export function deltaOrNoBase(
  current: number,
  previous: number | null,
  options: { kind?: DeltaKind; goodWhen?: 'up' | 'down' } = {},
): Delta {
  return previous == null ? NO_BASE : computeDelta(current, previous, options)
}

/*
  CONVERSÃO ETAPA → ETAPA, ÚLTIMOS 12 MESES — a regra do comentário da tabela e
  do teste 4.2, linha a linha:

  - coorte: as negociações com ALGUMA linha na janela;
  - alcance de cada uma: ganha (em qualquer linha) conta como além da última
    etapa; senão, a maior etapa em que esteve. O kanban é linear, então "chegou
    na etapa N" conta como "passou por todas as anteriores";
  - % que avança de N para N+1 = alcançaram N+1 ÷ alcançaram N.

  O QUE A JANELA NÃO VÊ, e a única aproximação: o teste 4.2 olha TODAS as linhas
  das negociações da coorte, inclusive as anteriores à janela; aqui descem só as
  da janela. `previous_funnel_stage` e `previous_status` da primeira linha dentro
  dela trazem o estado de logo antes, então só fica de fora a negociação que,
  ANTES da janela, chegou a uma etapa e depois voltou — e continua voltando
  dentro dela. Retrocesso duplo em negociação de mais de um ano.
*/
export const MIN_CONVERSION_SAMPLE = 5

export type StageConversion = {
  from: FunnelStage
  to: FunnelStage
  /* Quantas da coorte alcançaram `from` — o denominador. */
  reached: number
  advanced: number
  /* Inteiro; `null` quando `reached < MIN_CONVERSION_SAMPLE` ("amostra
     pequena"). */
  percent: number | null
}

export function stageConversion(
  events: StageEvent[],
  stages: readonly FunnelStage[],
  minSample: number = MIN_CONVERSION_SAMPLE,
): StageConversion[] {
  const index = (stage: FunnelStage | null) => (stage == null ? 0 : stages.indexOf(stage) + 1)
  const beyond = stages.length + 1

  const reachOf = new Map<string, number>()
  for (const row of events) {
    const won = row.status === 'won' || row.previous_status === 'won'
    const reach = won ? beyond : Math.max(index(row.funnel_stage), index(row.previous_funnel_stage))
    reachOf.set(row.negotiation_id, Math.max(reachOf.get(row.negotiation_id) ?? 0, reach))
  }
  const reaches = [...reachOf.values()]

  return stages.slice(0, -1).map((from, i) => {
    const n = i + 1
    const reached = reaches.filter((r) => r >= n).length
    const advanced = reaches.filter((r) => r >= n + 1).length
    return {
      from,
      to: stages[i + 1],
      reached,
      advanced,
      percent: reached >= minSample ? Math.round((advanced / reached) * 100) : null,
    }
  })
}

/* A lista "paradas +30 dias" na ordem do protótipo: mais dias primeiro, e no
   empate o maior valor. */
export function sortStalled<T extends { daysStalled: number; negotiation: { estimated_value: number | null } }>(
  rows: T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      b.daysStalled - a.daysStalled ||
      (b.negotiation.estimated_value ?? 0) - (a.negotiation.estimated_value ?? 0),
  )
}

/* ═══ B. Resultado do mês ════════════════════════════════════════════════ */

export type CommercialResult = {
  won: { count: number; value: number }
  lost: { count: number; value: number }
  /* Inteiro, ganhas ÷ finalizadas; `null` quando nada fechou. */
  conversion: number | null
  /* Média de dias da entrada no funil ao fechamento das GANHAS; `null` sem
     ganha com data de entrada. */
  closeDays: number | null
}

/*
  O que fechou no intervalo — as regras de sempre, agora por intervalo para
  servir também ao período de comparação:

  - ganhas e perdidas: `closedNegotiationsBetween` (o recorte de
    `closingMetrics`);
  - conversão: ganhas ÷ (ganhas + perdidas), como `conversionBetween`;
  - tempo de fechamento: a conta de `velocityMetrics`, que pula a negociação sem
    `funnel_entry_date` (migration 0064).

  CONVERSÃO E TEMPO SEM FECHAMENTO SÃO `null`, e não zero: 0% num mês em que
  nada fechou diz "perdemos tudo", e 0 dias diz "fechamos na hora". A tela
  escreve "—" e o delta vira "sem base".
*/
export function resultBetween(negotiations: NegotiationRow[], range: DateRange): CommercialResult {
  const won = closedNegotiationsBetween(negotiations, 'won', range)
  const lost = closedNegotiationsBetween(negotiations, 'lost', range)
  const sum = (rows: NegotiationRow[]) => rows.reduce((t, row) => t + (row.estimated_value ?? 0), 0)
  const finished = won.length + lost.length

  const timed = won.filter((row) => row.funnel_entry_date != null)
  const totalDays = timed.reduce(
    (t, row) => t + differenceInDays(parseISO(row.closed_at!), parseISO(row.funnel_entry_date!)),
    0,
  )

  return {
    won: { count: won.length, value: sum(won) },
    lost: { count: lost.length, value: sum(lost) },
    conversion: finished > 0 ? Math.round((won.length / finished) * 100) : null,
    closeDays: timed.length > 0 ? Math.round(totalDays / timed.length) : null,
  }
}

/*
  O PERÍODO QUE OS NÚMEROS DO BLOCO B ABREM NA JANELA DE DETALHE — o recorte
  `negociacoes.ganhas|perdidas|fechadas.<período>`. É a MESMA janela que
  `resultBetween` somou (`comparison.current`), e não o mês inteiro: no mês em
  andamento o número vai até hoje, e uma negociação com data de fechamento
  futura no mesmo mês entraria na lista sem estar no número. Mês fechado vira
  o token do mês ("Ganhas em novembro"); o resto, o intervalo exato.
*/
export function resultRecortePeriod(window: ComparisonWindow): Period {
  if (window.kind === 'month' && !window.inProgress) {
    return { k: 'month', y: window.period.year, m: window.period.month + 1 }
  }
  return { k: 'custom', from: window.current.from, to: window.current.to }
}

export type WonLostPoint = MonthPoint & { won: number; lost: number }

/* "Ganho x perdido": valor ganho e perdido em cada um dos seis meses que
   terminam no selecionado; o mês em andamento vai até hoje e leva "*". */
export function wonLostSeries(
  negotiations: NegotiationRow[],
  period: MonthYear,
  now: Date = new Date(),
): WonLostPoint[] {
  return cashFlowMonths(period).map((month) => {
    const result = resultBetween(negotiations, monthBounds(month))
    return { ...monthPoint(month, now), won: result.won.value, lost: result.lost.value }
  })
}
