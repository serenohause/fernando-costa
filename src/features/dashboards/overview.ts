import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import type { MonthYear } from '@/features/financial/types'
import type { ContractRow } from '@/features/contracts/types'
import type { NegotiationRow } from '@/features/pipeline/types'

/*
  AS CONTAS NOVAS DA "VISÃO GERAL" redesenhada (prototypes/paineis.html, tela
  #geral, aprovada pelo usuário).

  ARQUIVO SEPARADO DE list.ts DE PROPÓSITO: list.ts importa `monthRange` e
  `summarizeFinancial` de financial/hooks.ts, que importa o client do Supabase —
  e com isso nenhum teste em Node consegue carregá-lo. Aqui só entram `import
  type` (que o Node apaga) e date-fns, então tests/painel-geral.mjs importa este
  módulo de verdade. list.ts reaproveita daqui o que é compartilhado
  (`closedContractsBetween`, `closedNegotiationsBetween`), para que o painel
  Comercial e a Visão Geral continuem sendo a MESMA conta.
*/

/* ═══ O período e a janela de comparação ═════════════════════════════════ */

export type DateRange = { from: string; to: string }

/*
  O primeiro e o último dia do mês em `YYYY-MM-DD`, no fuso LOCAL. É a mesma
  saída de `monthRange` (financial/hooks.ts) — reescrita aqui só porque aquele
  arquivo não carrega fora do navegador. O teste confere as bordas.
*/
export function monthBounds({ year, month }: MonthYear): DateRange {
  const first = new Date(year, month, 1)
  return {
    from: format(startOfMonth(first), 'yyyy-MM-dd'),
    to: format(endOfMonth(first), 'yyyy-MM-dd'),
  }
}

export function shiftMonth({ year, month }: MonthYear, delta: number): MonthYear {
  const date = addMonths(new Date(year, month, 1), delta)
  return { year: date.getFullYear(), month: date.getMonth() }
}

/*
  CONTRA O QUE CADA NÚMERO DO MÊS É COMPARADO — decisão aprovada pelo usuário.

  - Mês EM ANDAMENTO: o mesmo período do mês anterior. Em 10/12, dezembro de 1 a
    10 contra novembro de 1 a 10. Comparar com novembro inteiro dava −59% todo
    dia 10 (registrado na autocrítica do protótipo).
  - Mês PASSADO selecionado: mês inteiro contra o mês anterior inteiro.

  O dia de corte é LIMITADO ao tamanho do mês anterior: em 31/03, março de 1 a 31
  contra fevereiro de 1 a 28 (ou 29) — fevereiro inteiro, que é o "mesmo
  período" que existe.

  Mês futuro não acontece (o seletor só oferece o atual e os onze anteriores);
  se acontecer, é tratado como mês fechado.
*/
export type ComparisonWindow = {
  period: MonthYear
  previousPeriod: MonthYear
  /* true quando `period` é o mês de hoje. */
  inProgress: boolean
  /* Dias do mês já percorridos (inclui hoje) — o "até 10/12". */
  current: DateRange
  previous: DateRange
  /* "10/12": o fim do recorte do mês corrente. `null` em mês fechado. */
  cutoffLabel: string | null
  /* "novembro", "nov" — o mês de comparação, como a tela escreve. */
  previousMonthName: string
  previousMonthShort: string
  /* "Dezembro 2026" — o mês selecionado, como o seletor escreve. */
  periodLabel: string
}

export function comparisonWindow(period: MonthYear, now: Date = new Date()): ComparisonWindow {
  const previousPeriod = shiftMonth(period, -1)
  const currentBounds = monthBounds(period)
  const previousBounds = monthBounds(previousPeriod)
  const inProgress = period.year === now.getFullYear() && period.month === now.getMonth()

  const previousDate = new Date(previousPeriod.year, previousPeriod.month, 1)
  const base = {
    period,
    previousPeriod,
    inProgress,
    previousMonthName: format(previousDate, 'MMMM', { locale: ptBR }),
    previousMonthShort: format(previousDate, 'MMM', { locale: ptBR }),
    periodLabel: monthLabel(period),
  }

  if (!inProgress) {
    return { ...base, current: currentBounds, previous: previousBounds, cutoffLabel: null }
  }

  const day = now.getDate()
  const lastDayPrevious = endOfMonth(previousDate).getDate()
  const previousCutoff = new Date(previousPeriod.year, previousPeriod.month, Math.min(day, lastDayPrevious))

  return {
    ...base,
    current: { from: currentBounds.from, to: format(now, 'yyyy-MM-dd') },
    previous: { from: previousBounds.from, to: format(previousCutoff, 'yyyy-MM-dd') },
    cutoffLabel: format(now, 'dd/MM'),
  }
}

/* "Dezembro 2026" — com maiúscula, como o seletor do protótipo. */
export function monthLabel({ year, month }: MonthYear): string {
  const text = format(new Date(year, month, 1), 'MMMM yyyy', { locale: ptBR })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/* Os doze meses do seletor, do atual para trás. */
export function monthOptions(now: Date = new Date()): { value: string; label: string }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const date = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), -i)
    return {
      value: format(date, 'yyyy-MM'),
      label: monthLabel({ year: date.getFullYear(), month: date.getMonth() }),
    }
  })
}

/* ═══ Dinheiro do mês ════════════════════════════════════════════════════ */

/* O que `summarizeFinancial` precisa e mais a data do pagamento. */
export type PaidLike = {
  status: string | null
  value: number | null
  due_date: string | null
  payment_date: string | null
}

/*
  QUANTO DAS PARCELAS DO MÊS JÁ TINHA SIDO PAGO ATÉ O CORTE — a base de
  comparação de "Recebido" e "Pago" no mês em andamento.

  O NÚMERO GRANDE NÃO SAI DAQUI. "Recebido" e "Pago" continuam sendo
  `summarizeFinancial(...).paid` do mês, o mesmo número dos cartões das telas de
  Recebíveis e Pagamentos. Esta função só responde "quanto de novembro já estava
  pago no dia 10 de novembro", que é o que torna a comparação justa: em 10/12, o
  "Recebido" de dezembro é exatamente o que foi pago até hoje.

  A régua é `payment_date`. Parcela paga sem data de pagamento (legado do base44)
  cai pela data de vencimento, que é a melhor aproximação que o dado oferece.
*/
export function paidUntil(rows: PaidLike[], cutoff: string): number {
  return rows
    .filter((row) => row.status === 'paid' && (row.payment_date ?? row.due_date ?? '') <= cutoff)
    .reduce((total, row) => total + (row.value ?? 0), 0)
}

/* ═══ Comercial do mês ═══════════════════════════════════════════════════ */

/*
  Contrato APROVADO com assinatura dentro do intervalo — a regra de
  `closedContractsIn` (list.ts), que agora delega para cá. Comparação de texto
  `YYYY-MM-DD`, sem fuso no meio; ver a divergência de um dia registrada lá.
*/
export function closedContractsBetween(
  contracts: ContractRow[],
  range: DateRange,
): { count: number; value: number } {
  const closed = contracts.filter(
    (contract) =>
      contract.status === 'approved' &&
      contract.signature_date != null &&
      contract.signature_date >= range.from &&
      contract.signature_date <= range.to,
  )

  return {
    count: closed.length,
    value: closed.reduce((total, contract) => total + (contract.total_value ?? 0), 0),
  }
}

/* Negociação ganha ou perdida com `closed_at` no intervalo — o recorte de
   `closingMetrics` (list.ts), que agora delega para cá. */
export function closedNegotiationsBetween(
  negotiations: NegotiationRow[],
  status: 'won' | 'lost',
  range: DateRange,
): NegotiationRow[] {
  return negotiations.filter(
    (negotiation) =>
      negotiation.status === status &&
      negotiation.closed_at != null &&
      negotiation.closed_at >= range.from &&
      negotiation.closed_at <= range.to,
  )
}

/*
  A taxa de conversão do painel Comercial: ganhas ÷ finalizadas (ganhas +
  perdidas) no intervalo. 0 quando nada fechou — a mesma regra de
  `closingMetrics`.
*/
export function conversionBetween(negotiations: NegotiationRow[], range: DateRange): number {
  const won = closedNegotiationsBetween(negotiations, 'won', range).length
  const lost = closedNegotiationsBetween(negotiations, 'lost', range).length
  const finished = won + lost
  return finished > 0 ? (won / finished) * 100 : 0
}

/* ═══ Fluxo de caixa ═════════════════════════════════════════════════════ */

export type CashFlowPoint = {
  key: string
  /* "jul", ou "dez*" no mês em andamento. */
  short: string
  /* "Julho 2026", ou "Dezembro 2026 (até 10/12)". */
  full: string
  received: number
  paid: number
  inProgress: boolean
}

/* Os seis meses que terminam no mês selecionado, do mais antigo para o mais novo. */
export function cashFlowMonths(period: MonthYear, count = 6): MonthYear[] {
  return Array.from({ length: count }, (_, i) => shiftMonth(period, i - (count - 1)))
}

/* O rótulo de um mês no eixo dos gráficos de seis meses: "jul", ou "dez*" no
   mês em andamento — o mesmo nos dois gráficos (fluxo de caixa e ganho x
   perdido). */
export type MonthPoint = { key: string; short: string; full: string; inProgress: boolean }

export function monthPoint(period: MonthYear, now: Date = new Date()): MonthPoint {
  const date = new Date(period.year, period.month, 1)
  const inProgress = period.year === now.getFullYear() && period.month === now.getMonth()
  const short = format(date, 'MMM', { locale: ptBR })
  const full = monthLabel(period)
  return {
    key: format(date, 'yyyy-MM'),
    short: inProgress ? `${short}*` : short,
    full: inProgress ? `${full} (até ${format(now, 'dd/MM')})` : full,
    inProgress,
  }
}

export function cashFlowSeries(
  points: { period: MonthYear; received: number; paid: number }[],
  now: Date = new Date(),
): CashFlowPoint[] {
  return points.map(({ period, received, paid }) => ({
    ...monthPoint(period, now),
    received,
    paid,
  }))
}

/* ═══ Delta ══════════════════════════════════════════════════════════════ */

export type DeltaKind = 'pct' | 'pp' | 'abs' | 'days'

export type Delta = {
  /* 'none' = não há base para comparar (anterior zero e atual não). */
  direction: 'up' | 'down' | 'flat' | 'none'
  good: boolean
  /* Sem sinal: "20%", "17 p.p.", "1", "6 dias". */
  text: string
}

/*
  O delta do protótipo (`delta()` em paineis.html), com dois casos que o
  protótipo não cobre e que o dado real produz:

  - anterior ZERO e atual não: o protótipo escreveria "igual", o que é mentira.
    Vira `none`, e a tela diz "sem base".
  - anterior NEGATIVO (resultado do mês no vermelho): a divisão pelo anterior
    inverteria o sinal da melhora. O denominador é o valor absoluto, então
    sair de −10 mil para +5 mil continua sendo "subiu".
*/
export function computeDelta(
  current: number,
  previous: number,
  { kind = 'pct', goodWhen = 'up' }: { kind?: DeltaKind; goodWhen?: 'up' | 'down' } = {},
): Delta {
  let diff: number
  let text: string

  if (kind === 'pct') {
    if (previous === 0) {
      return current === 0
        ? { direction: 'flat', good: true, text: '' }
        : { direction: 'none', good: true, text: '' }
    }
    diff = Math.round(((current - previous) / Math.abs(previous)) * 100)
    text = `${Math.abs(diff)}%`
  } else if (kind === 'pp') {
    diff = Math.round(current) - Math.round(previous)
    text = `${Math.abs(diff)} p.p.`
  } else if (kind === 'days') {
    diff = Math.round(current) - Math.round(previous)
    text = plural(Math.abs(diff), 'dia', 'dias')
  } else {
    diff = current - previous
    text = `${Math.abs(diff)}`
  }

  if (diff === 0) return { direction: 'flat', good: true, text: '' }

  const up = diff > 0
  return { direction: up ? 'up' : 'down', good: up === (goodWhen === 'up'), text }
}

/* ═══ Prazo vencido na leitura do original ═════════════════════════════ */

/*
  `isExpectedCloseOverdue` (pipeline/filters.ts) lê a coluna `date` como
  meia-noite UTC: vencida quando `data <= dia UTC de (now − 1ms)`. O porquê de
  manter essa leitura está em list.ts, que reexporta daqui. Mora aqui porque o
  "em risco 30 dias atrás" do Painel Comercial (commercial.ts) aplica a MESMA
  régua numa data passada, e precisa carregar em Node.
*/
export function overdueUtcDateBound(now: Date = new Date()): string {
  return new Date(now.getTime() - 1).toISOString().slice(0, 10)
}

/* ═══ Formatação ═════════════════════════════════════════════════════════ */

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/* "R$ 38.400" — o `brl` do protótipo: inteiro, sem centavos. */
export function formatBRL(value: number): string {
  return `${value < 0 ? '−' : ''}R$ ${nf0.format(Math.abs(Math.round(value)))}`
}

/* "R$ 84,2 mil", "R$ 872 mil", "R$ 1,3 mi" — o `brlShort` do protótipo, para
   eixo, subtítulo de ladrilho e mini-KPI. */
export function formatBRLShort(value: number): string {
  const sign = value < 0 ? '−' : ''
  const v = Math.abs(value)
  if (v === 0) return 'R$ 0'
  if (v >= 1e6) return `${sign}R$ ${nf1.format(v / 1e6)} mi`
  if (v >= 1e5) return `${sign}R$ ${nf0.format(v / 1e3)} mil`
  if (v >= 1e3) {
    const k = v / 1e3
    return `${sign}R$ ${Number.isInteger(k) ? nf0.format(k) : nf1.format(k)} mil`
  }
  return `${sign}R$ ${nf0.format(v)}`
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/* ═══ Eixo do gráfico ════════════════════════════════════════════════════ */

/* `niceStep` do protótipo: passo "redondo" (1, 2, 2,5, 5, 10 × 10^n). */
export function niceStep(max: number, count: number): number {
  if (max <= 0) return 1
  const raw = max / count
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / pow
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return m * pow
}

/* As marcas do eixo Y, de 0 ao topo arredondado. */
export function axisTicks(max: number, count = 4): number[] {
  const step = niceStep(max, count)
  const top = Math.max(step, Math.ceil(max / step) * step)
  const ticks: number[] = []
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v)
  return ticks
}

/* ═══ Data curta das entregas ════════════════════════════════════════════ */

/*
  "sáb", "qua" — o dia da semana do selo de data. Tabela própria porque o
  formato curto do date-fns em pt-BR escreve "sab", sem acento, e o abreviado
  "EEE" escreve a palavra inteira ("sábado").
*/
const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

export function weekdayShort(date: Date): string {
  return WEEKDAY_SHORT[date.getDay()]
}
