import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import type { MonthYear } from '@/features/financial/types'
import {
  addDays as addIsoDays,
  periodLabel as presetPeriodLabel,
  rangeOf,
  todayLocal,
  type Period,
} from '../../lib/period.ts'
import { MASK, isPrivate } from '../../lib/privacy.ts'
import type { ContractRow } from '@/features/contracts/types'
import { contractClosedIn } from './recortes.ts'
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
  CONTRA O QUE CADA NÚMERO DO PERÍODO É COMPARADO — decisão aprovada pelo
  usuário, generalizada do seletor de mês para o PeriodPicker padrão.

  - MÊS EM ANDAMENTO ("Este mês"): o mesmo período do mês anterior. Em 10/12,
    dezembro de 1 a 10 contra novembro de 1 a 10. Comparar com novembro inteiro
    dava −59% todo dia 10 (registrado na autocrítica do protótipo).
  - MÊS FECHADO (Mês anterior, ou qualquer mês andado pelas setas): mês inteiro
    contra o mês anterior inteiro.
  - QUALQUER OUTRO RECORTE (Hoje, Ontem, Últimos 7/15/30 dias, Personalizado):
    o período anterior DE MESMO TAMANHO, colado antes dele. Últimos 7 dias em
    10/12 (04/12 a 10/12) contra 27/11 a 03/12; Hoje contra ontem.

  O dia de corte do mês em andamento é LIMITADO ao tamanho do mês anterior: em
  31/03, março de 1 a 31 contra fevereiro de 1 a 28 (ou 29) — fevereiro
  inteiro, que é o "mesmo período" que existe.

  Recorte que passa de hoje (Personalizado até uma data futura) é cortado em
  hoje, como o mês em andamento: o painel não compara o que ainda não aconteceu.
  Mês futuro é tratado como mês fechado.
*/
export type ComparisonWindow = {
  /* 'month' = recorte de mês inteiro; 'span' = qualquer outro intervalo. */
  kind: 'month' | 'span'
  /* O mês em que o recorte TERMINA: o último dos gráficos de seis meses. */
  period: MonthYear
  previousPeriod: MonthYear
  /* true quando o recorte chega a hoje (mês corrente, Últimos N dias, Hoje). */
  inProgress: boolean
  /* O recorte comparável (mês em andamento: até hoje) e a base dele. */
  current: DateRange
  previous: DateRange
  /* A janela dos NÚMEROS do período (o mês inteiro, num recorte de mês): o
     Vencendo no mês pelo vencimento, o Recebido e o Pago pelo pagamento. */
  currentFull: DateRange
  previousFull: DateRange
  /* "10/12": o fim do recorte do mês corrente. `null` em mês fechado e em
     recorte que não é mês. */
  cutoffLabel: string | null
  /* "10/12": hoje, para a nota "* dezembro em andamento, até 10/12". */
  todayLabel: string
  /* "novembro", "nov" — o mês de comparação, como a tela escreve. */
  previousMonthName: string
  previousMonthShort: string
  /* O rótulo do recorte: "Dezembro 2026", "Últimos 7 dias", "04/12 – 10/12". */
  periodLabel: string
  /* O recorte dentro de frase: "dezembro/2026", "últimos 7 dias", "04/12 – 10/12". */
  periodName: string
  /* O recorte comparável por extenso curto: "04/12 a 10/12", "10/12". */
  rangeLabel: string
  /* Tamanho do recorte comparável, em dias. */
  days: number
  /* A referência curta do delta: "vs nov", "vs. os 7 dias anteriores". */
  reference: string
  /* A comparação dentro de frase: "vs mesmo período de novembro", "vs novembro
     inteiro", "vs. os 7 dias anteriores". */
  comparedTo: string
  /* A mesma comparação por extenso, para subtítulo: "comparado ao mesmo período
     de novembro", "comparado a novembro inteiro", "comparado aos 7 dias
     anteriores". */
  comparedLong: string
}

const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

function spanDays({ from, to }: DateRange): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1
}

function rangeText(range: DateRange): string {
  return range.from === range.to ? dm(range.from) : `${dm(range.from)} a ${dm(range.to)}`
}

function monthYearOfIso(s: string): MonthYear {
  return { year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)) - 1 }
}

/* "vs. os 7 dias anteriores" / "vs. o dia anterior". */
export function previousSpanReference(days: number): string {
  return days === 1 ? 'vs. o dia anterior' : `vs. os ${days} dias anteriores`
}

/*
  Aceita o mês do seletor antigo (`MonthYear`, mês 0-11) ou o `Period` do
  PeriodPicker (mês 1-12). Personalizado sem data e "Todo o período" não são
  recorte de painel: caem no mês de hoje.
*/
export function comparisonWindow(input: MonthYear | Period, now: Date = new Date()): ComparisonWindow {
  const today = todayLocal(now)
  const todayLabel = format(now, 'dd/MM')

  if (!('k' in input)) return monthWindow(input, now, todayLabel)
  if (input.k === 'month') return monthWindow({ year: input.y, month: input.m - 1 }, now, todayLabel)

  const range = rangeOf(input, today)
  if (!range) return monthWindow({ year: now.getFullYear(), month: now.getMonth() }, now, todayLabel)

  const clipped = range.from <= today && range.to > today ? { from: range.from, to: today } : range
  const days = spanDays(clipped)
  const previous = { from: addIsoDays(clipped.from, -days), to: addIsoDays(clipped.from, -1) }
  const period = monthYearOfIso(range.to)
  const previousPeriod = shiftMonth(period, -1)
  const previousDate = new Date(previousPeriod.year, previousPeriod.month, 1)
  const label = presetPeriodLabel(input, today)
  const reference = previousSpanReference(days)

  return {
    kind: 'span',
    period,
    previousPeriod,
    inProgress: clipped.to === today,
    current: clipped,
    previous,
    currentFull: clipped,
    previousFull: previous,
    cutoffLabel: null,
    todayLabel,
    previousMonthName: format(previousDate, 'MMMM', { locale: ptBR }),
    previousMonthShort: format(previousDate, 'MMM', { locale: ptBR }),
    periodLabel: label,
    periodName: input.k === 'custom' ? label : label.charAt(0).toLowerCase() + label.slice(1),
    rangeLabel: rangeText(clipped),
    days,
    reference,
    comparedTo: reference,
    comparedLong: days === 1 ? 'comparado ao dia anterior' : `comparado aos ${days} dias anteriores`,
  }
}

function monthWindow(period: MonthYear, now: Date, todayLabel: string): ComparisonWindow {
  const previousPeriod = shiftMonth(period, -1)
  const currentBounds = monthBounds(period)
  const previousBounds = monthBounds(previousPeriod)
  const inProgress = period.year === now.getFullYear() && period.month === now.getMonth()

  const previousDate = new Date(previousPeriod.year, previousPeriod.month, 1)
  const previousMonthName = format(previousDate, 'MMMM', { locale: ptBR })
  const base = {
    kind: 'month' as const,
    period,
    previousPeriod,
    inProgress,
    currentFull: currentBounds,
    previousFull: previousBounds,
    todayLabel,
    previousMonthName,
    previousMonthShort: format(previousDate, 'MMM', { locale: ptBR }),
    periodLabel: monthLabel(period),
    periodName: format(new Date(period.year, period.month, 1), 'MMMM/yyyy', { locale: ptBR }),
    reference: `vs ${format(previousDate, 'MMM', { locale: ptBR })}`,
  }

  if (!inProgress) {
    return {
      ...base,
      current: currentBounds,
      previous: previousBounds,
      cutoffLabel: null,
      rangeLabel: rangeText(currentBounds),
      days: spanDays(currentBounds),
      comparedTo: `vs ${previousMonthName} inteiro`,
      comparedLong: `comparado a ${previousMonthName} inteiro`,
    }
  }

  const day = now.getDate()
  const lastDayPrevious = endOfMonth(previousDate).getDate()
  const previousCutoff = new Date(previousPeriod.year, previousPeriod.month, Math.min(day, lastDayPrevious))
  const current = { from: currentBounds.from, to: format(now, 'yyyy-MM-dd') }

  return {
    ...base,
    current,
    previous: { from: previousBounds.from, to: format(previousCutoff, 'yyyy-MM-dd') },
    cutoffLabel: todayLabel,
    rangeLabel: rangeText(current),
    days: spanDays(current),
    comparedTo: `vs mesmo período de ${previousMonthName}`,
    comparedLong: `comparado ao mesmo período de ${previousMonthName}`,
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

/*
  "RECEBIDO" E "PAGO" CONTAM PELA DATA DE PAGAMENTO — decisão do usuário em
  2026-12-11. Até então os dois somavam a parcela PAGA que VENCE no período (a
  régua dos cartões das telas do financeiro sem `?por=pagamento`), e uma parcela
  de dezembro paga adiantada em novembro aparecia como recebida em dezembro.
  Agora:

  - Recebido = `accounts_receivable` com status `paid` e `payment_date` no
    período; Pago = `accounts_payable`, mesma regra.
  - Resultado = Recebido − Pago, os dois pelo pagamento.
  - Vencendo no mês NÃO muda: tudo o que VENCE no período (pago ou não).
  - As comparações usam as mesmas janelas de `comparisonWindow`: no mês em
    andamento, o que foi pago de 1 a hoje contra o que foi pago de 1 ao mesmo
    dia do mês anterior.
  - O fluxo de caixa reparte pelo MÊS DO PAGAMENTO (`groupByPaymentMonth`).

  PAGA SEM DATA DE PAGAMENTO (só existe em linha importada do base44, ver a
  migration 0062): NÃO ENTRA em Recebido, Pago, Resultado nem nas barras. É a
  régua "por pagamento" que o sistema já aplica — a tela de Recebíveis/Contas a
  Pagar com `?por=pagamento` filtra `payment_date` no banco, e o recorte
  `recebido.<período>` da janela (`rowInRecorte`) também. Cair no vencimento
  como reserva faria o número do painel somar linhas que a janela e a tela de
  destino não mostram, e o número clicado deixaria de bater com a lista. O
  `paidUntil` antigo, que usava o vencimento de reserva só na base de
  comparação, saiu junto.

  É a MESMA regra de `rowInRecorte` com `dateBy: 'payment'`; o teste
  tests/janelas-recortes.mjs confere que as duas somam igual.
*/
export type PaidLike = {
  status: string | null
  value: number | null
  payment_date: string | null
}

export function isPaidBetween(row: Omit<PaidLike, 'value'>, range: DateRange): boolean {
  return (
    row.status === 'paid' &&
    row.payment_date != null &&
    row.payment_date >= range.from &&
    row.payment_date <= range.to
  )
}

/* O total pago dentro do intervalo, pela data de pagamento. */
export function paidBetween(rows: PaidLike[], range: DateRange): number {
  return rows
    .filter((row) => isPaidBetween(row, range))
    .reduce((total, row) => total + (row.value ?? 0), 0)
}

/* ═══ Comercial do mês ═══════════════════════════════════════════════════ */

/*
  Contrato ASSINADO dentro do intervalo, fora "Em negociação" e "Rescindido"
  (`contractClosedIn`, recortes.ts) — a regra de
  `closedContractsIn` (list.ts), que agora delega para cá. Comparação de texto
  `YYYY-MM-DD`, sem fuso no meio; ver a divergência de um dia registrada lá.
*/
export function closedContractsBetween(
  contracts: ContractRow[],
  range: DateRange,
): { count: number; value: number } {
  const closed = contracts.filter((contract) => contractClosedIn(contract, range))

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
  A taxa de conversão: ganhas ÷ finalizadas (ganhas + perdidas) no intervalo.
  `null` quando nada fechou — 0% diria "perdemos tudo" (a regra de
  `resultBetween`, commercial.ts, que os dois painéis mostram).
*/
export function conversionBetween(negotiations: NegotiationRow[], range: DateRange): number | null {
  const won = closedNegotiationsBetween(negotiations, 'won', range).length
  const lost = closedNegotiationsBetween(negotiations, 'lost', range).length
  const finished = won + lost
  return finished > 0 ? (won / finished) * 100 : null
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
  /* Modo privacidade: "R$ ••••", sem sinal (saldo negativo também é dado). */
  if (isPrivate()) return MASK.money
  return `${value < 0 ? '−' : ''}R$ ${nf0.format(Math.abs(Math.round(value)))}`
}

/* "R$ 84,2 mil", "R$ 872 mil", "R$ 1,3 mi" — o `brlShort` do protótipo, para
   eixo, subtítulo de ladrilho e mini-KPI. */
export function formatBRLShort(value: number): string {
  if (isPrivate()) return MASK.money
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

/*
  PORCENTAGENS INTEIRAS QUE SOMAM 100 — método do maior resto. Arredondar
  cada parte sozinha erra a soma: três etapas com um projeto cada davam
  33% + 33% + 33% = 99%. Aqui cada parte fica com o piso, e os pontos que
  faltam vão para as de maior resto (empate: a que vem primeiro). Tudo zero
  devolve zeros.
*/
export function percentShares(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return values.map(() => 0)
  const exact = values.map((value) => (value / total) * 100)
  const shares = exact.map(Math.floor)
  let missing = 100 - shares.reduce((sum, share) => sum + share, 0)
  const order = exact
    .map((value, i) => ({ i, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (const { i } of order) {
    if (missing <= 0) break
    shares[i] += 1
    missing -= 1
  }
  return shares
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

/* ═══ Os seis meses a partir de uma lista só ═════════════════════════════ */

/* "2026-12" — a chave de um mês, a mesma de `monthPoint`. */
export function monthKey({ year, month }: MonthYear): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`
}

/*
  O fluxo de caixa lê os seis meses numa consulta só por lado (pagas, com
  `payment_date` nos seis meses) e reparte aqui, pelo MÊS DO PAGAMENTO — cada
  barra é o recorte `recebido.<mês>`/`pago.<mês>` que ela abre. Paga sem data
  fica de fora, pela regra de `isPaidBetween`. Texto `YYYY-MM-DD`, sem fuso.
*/
export function groupByPaymentMonth<T extends Omit<PaidLike, 'value'>>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const row of rows) {
    if (row.status !== 'paid' || !row.payment_date) continue
    const key = row.payment_date.slice(0, 7)
    const bucket = out.get(key)
    if (bucket) bucket.push(row)
    else out.set(key, [row])
  }
  return out
}

/*
  O TÍTULO DO BLOCO "RESULTADO" DO COMERCIAL, em português de gente:
  "Resultado de dezembro/2026", "Resultado de hoje", "Resultado dos últimos 7
  dias", "Resultado de 04/12 a 10/12". Decisão do usuário em 2026-12-11 (o
  literal "Resultado de últimos 7 dias" soava errado).
*/
export function resultTitle(period: Period, window: ComparisonWindow): string {
  if (period.k === 'd7' || period.k === 'd15' || period.k === 'd30') {
    return `Resultado dos ${window.periodName}`
  }
  if (period.k === 'custom') return `Resultado de ${window.rangeLabel}`
  return `Resultado de ${window.periodName}`
}

/*
  A LEGENDA DOS GRÁFICOS DE 6 MESES: "Últimos 6 meses" quando a série termina
  no mês de hoje; "6 meses até novembro" (ou "até novembro/2025", em outro ano)
  quando o recorte escolhido termina num mês passado. Decisão do usuário em
  2026-12-11.
*/
export function sixMonthsCaption(end: MonthYear, now: Date = new Date()): string {
  if (end.year === now.getFullYear() && end.month === now.getMonth()) return 'Últimos 6 meses'
  const date = new Date(end.year, end.month, 1)
  const name = format(date, end.year === now.getFullYear() ? 'MMMM' : 'MMMM/yyyy', { locale: ptBR })
  return `6 meses até ${name}`
}

/*
  O PERÍODO QUE UM NÚMERO DO PAINEL ABRE NA JANELA DE DETALHE: `currentFull`
  — o mês inteiro num recorte de mês, o intervalo (cortado em hoje) nos outros.
  É a mesma janela que somou o Recebido e o Pago (pela data de pagamento), o
  Vencendo no mês (pelo vencimento) e os contratos fechados.
*/
export function comparisonRecortePeriod(window: ComparisonWindow): Period {
  if (window.kind === 'month') return { k: 'month', y: window.period.year, m: window.period.month + 1 }
  return { k: 'custom', from: window.currentFull.from, to: window.currentFull.to }
}

/* O mês de um ponto do gráfico (`key` "2026-11") como período de recorte. */
export function monthKeyPeriod(key: string): Period {
  return { k: 'month', y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) }
}
