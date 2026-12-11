import {
  MES_LONGO,
  formatBr,
  periodToParams,
  presetToPeriod,
  rangeOf,
  samePeriod,
  type DateRange,
  type Period,
} from '../../lib/period.ts'

/*
  OS RECORTES FINANCEIROS — "a lista por trás de um número" (prototypes/
  janelas.html, RECORTE).

  O id do recorte viaja na URL da janela (`?ficha=recorte:<id>`), então ele é
  texto, curto e legível:

    recebido.2026-12          parcelas pagas em dezembro (por PAGAMENTO)
    previsto.2026-12          parcelas a vencer em dezembro (por vencimento)
    atraso                    parcelas vencidas e não pagas, todo o período
    pago.2026-12              contas a pagar pagas em dezembro (por PAGAMENTO)
    pagar-previsto.2026-12    contas a pagar a vencer em dezembro
    pagar-atraso              contas a pagar vencidas e não pagas
    proj.recebido.<projeto>   o mesmo, recortado pelo projeto, todo o período

  O período é `AAAA-MM`, `AAAA-MM-DD_AAAA-MM-DD` ou `todo` (o padrão quando
  falta). "Recebido" e "Pago" contam pela DATA DE PAGAMENTO; os outros, pelo
  VENCIMENTO — é a regra do protótipo, e é a mesma que a tela de destino aplica
  quando recebe `?por=pagamento`.

  Os recortes de status são os de `status.ts`, do lado do banco: `paid`,
  `pending` (não pago E não vencido) e `overdue` (`is_overdue`). Disjuntos.

  Arquivo puro: o teste Node importa daqui.
*/

export type RecorteSide = 'receber' | 'pagar'
export type RecorteStatus = 'paid' | 'pending' | 'overdue'
export type RecorteDateBy = 'payment' | 'due'

export type RecorteDef = {
  side: RecorteSide
  status: RecorteStatus
  dateBy: RecorteDateBy
  period: Period
  projectId: string | null
}

type Kind = { side: RecorteSide; status: RecorteStatus }

const KINDS: Record<string, Kind> = {
  recebido: { side: 'receber', status: 'paid' },
  previsto: { side: 'receber', status: 'pending' },
  atraso: { side: 'receber', status: 'overdue' },
  pago: { side: 'pagar', status: 'paid' },
  'pagar-previsto': { side: 'pagar', status: 'pending' },
  'pagar-atraso': { side: 'pagar', status: 'overdue' },
}

const ALL: Period = { k: 'all' }

function kindName({ side, status }: Kind): string {
  return Object.keys(KINDS).find((k) => KINDS[k].side === side && KINDS[k].status === status)!
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

function parsePeriodToken(token: string | undefined): Period | null {
  if (!token || token === 'todo') return ALL
  const month = /^(\d{4})-(\d{2})$/.exec(token)
  if (month) {
    const m = Number(month[2])
    if (m < 1 || m > 12) return null
    return { k: 'month', y: Number(month[1]), m }
  }
  const [from, to] = token.split('_')
  if (from && to && ISO.test(from) && ISO.test(to)) {
    return from <= to ? { k: 'custom', from, to } : { k: 'custom', from: to, to: from }
  }
  return null
}

function periodToken(period: Period, today: string): string {
  if (period.k === 'month') return `${period.y}-${String(period.m).padStart(2, '0')}`
  const range = rangeOf(period, today)
  if (!range) return 'todo'
  return `${range.from}_${range.to}`
}

export function parseRecorte(id: string): RecorteDef | null {
  const parts = id.split('.')
  if (parts[0] === 'proj') {
    const [, name, projectId] = parts
    const kind = KINDS[name]
    if (!kind || !projectId || parts.length !== 3) return null
    return { ...kind, dateBy: kind.status === 'paid' ? 'payment' : 'due', period: ALL, projectId }
  }
  if (parts.length > 2) return null
  const kind = KINDS[parts[0]]
  if (!kind) return null
  const period = parsePeriodToken(parts[1])
  if (!period) return null
  return { ...kind, dateBy: kind.status === 'paid' ? 'payment' : 'due', period, projectId: null }
}

export function serializeRecorte(def: RecorteDef, today: string): string {
  const name = kindName(def)
  if (def.projectId) return `proj.${name}.${def.projectId}`
  const token = periodToken(def.period, today)
  return token === 'todo' ? name : `${name}.${token}`
}

/* ── Textos ────────────────────────────────────────────────────────────── */

const WORD: Record<RecorteSide, Record<RecorteStatus, string>> = {
  receber: { paid: 'Recebido', pending: 'Previsto', overdue: 'Em atraso' },
  pagar: { paid: 'Pago', pending: 'A pagar', overdue: 'Em atraso' },
}

/* O rótulo do número no resumo ("Recebido", "Em atraso"). */
export function recorteLabel(def: RecorteDef): string {
  return WORD[def.side][def.status]
}

/*
  O intervalo que o recorte MOSTRA, que pode ser mais curto que o do filtro: o
  "Recebido" do mês corrente vai só até hoje (não há pagamento no futuro), e o
  "Previsto" começa hoje (o que venceu antes é "Em atraso"). É o subtítulo do
  protótipo: "01/12 – 10/12/2026", "10/12 – 31/12/2026".
*/
export function recorteVisibleRange(def: RecorteDef, today: string): DateRange | null {
  const range = rangeOf(def.period, today)
  if (!range) return null
  if (def.status === 'paid' && range.to > today && range.from <= today) return { from: range.from, to: today }
  if (def.status === 'pending' && range.from < today && range.to >= today) return { from: today, to: range.to }
  return range
}

function shortRange({ from, to }: DateRange): string {
  if (from === to) return formatBr(from)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${sameYear ? formatBr(from).slice(0, 5) : formatBr(from)} – ${formatBr(to)}`
}

function isWholeMonth(def: RecorteDef, today: string): boolean {
  if (def.period.k !== 'month') return false
  const range = rangeOf(def.period, today)!
  const visible = recorteVisibleRange(def, today)!
  return range.from === visible.from && range.to === visible.to
}

/* "por data de recebimento" / "por data de pagamento" / "por vencimento". */
export function recorteCriterion(def: RecorteDef): string {
  if (def.dateBy === 'due') return 'por vencimento'
  return def.side === 'receber' ? 'por data de recebimento' : 'por data de pagamento'
}

export function recorteSubtitle(def: RecorteDef, today: string): string {
  if (def.projectId) {
    return `Todo o período · ${def.side === 'receber' ? 'parcelas' : 'contas'} deste projeto`
  }
  const visible = recorteVisibleRange(def, today)
  if (!visible) return `Todo o período · ${recorteCriterion(def)}`
  const when =
    def.period.k === 'month' && isWholeMonth(def, today)
      ? `${MES_LONGO[def.period.m - 1]} ${def.period.y}`
      : shortRange(visible)
  return `${when} · ${recorteCriterion(def)}`
}

/*
  O TÍTULO e a MIGALHA. Os do protótipo: "Recebido em dezembro" / "Previsto
  para dezembro" / "Contas em atraso" / "Pago em dezembro"; com projeto,
  "Recebido · <projeto>" e a migalha só com a palavra.
*/
export function recorteTitle(def: RecorteDef, projectName?: string | null): { title: string; crumb: string } {
  const word = recorteLabel(def)
  if (def.projectId) {
    return { title: projectName ? `${word} · ${projectName}` : word, crumb: word }
  }
  if (def.status === 'overdue') {
    const title = def.side === 'receber' ? 'Contas em atraso' : 'Contas a pagar em atraso'
    return { title, crumb: 'Em atraso' }
  }
  if (def.period.k === 'month') {
    const month = MES_LONGO[def.period.m - 1].toLowerCase()
    if (def.status === 'pending') {
      return { title: `${word} para ${month}`, crumb: `${word} em ${month}` }
    }
    return { title: `${word} em ${month}`, crumb: `${word} em ${month}` }
  }
  if (def.period.k === 'all') return { title: `${word} · todo o período`, crumb: word }
  return { title: `${word} no período`, crumb: `${word} no período` }
}

/* "parcela"/"parcelas" ou "conta"/"contas". */
export function recorteNoun(def: RecorteDef): [string, string] {
  return def.side === 'receber' ? ['parcela', 'parcelas'] : ['conta', 'contas']
}

/* ── "Ver na tela de …" ────────────────────────────────────────────────── */

/*
  O LINK DE SAÍDA leva o filtro EQUIVALENTE, nos parâmetros que a tela de
  destino já entende (use-filter-params + period.ts): `status`, o período e,
  quando o recorte conta por pagamento, `por=pagamento`. O período padrão da
  tela ("Este mês") some da URL, como a própria tela faz.
*/
const STATUS_PARAM: Record<RecorteSide, Record<RecorteStatus, string>> = {
  receber: { paid: 'recebido', pending: 'previsto', overdue: 'atraso' },
  pagar: { paid: 'pago', pending: 'previsto', overdue: 'atraso' },
}

export function recorteScreen(def: RecorteDef, today: string): { label: string; href: string } {
  const path = def.side === 'receber' ? '/AccountsReceivable' : '/AccountsPayable'
  const label = def.side === 'receber' ? 'Ver na tela de Recebíveis' : 'Ver na tela de Contas a Pagar'
  const params = new URLSearchParams()
  params.set('status', STATUS_PARAM[def.side][def.status])
  if (def.projectId) params.set('projeto', def.projectId)
  const screenDefault = presetToPeriod('este-mes', today)
  if (!samePeriod(def.period, screenDefault)) {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  }
  if (def.dateBy === 'payment') params.set('por', 'pagamento')
  return { label, href: `${path}?${params.toString()}` }
}

/*
  O mesmo recorte, reaplicado sobre uma linha já carregada — para conferir no
  teste que a consulta e a regra concordam, e para o resumo do projeto contar
  sem uma segunda ida ao banco.
*/
export type RecorteRowLike = {
  status: string | null
  is_overdue: boolean | null
  due_date: string | null
  payment_date: string | null
  project_id: string | null
}

export function rowInRecorte(row: RecorteRowLike, def: RecorteDef, today: string): boolean {
  if (def.projectId && row.project_id !== def.projectId) return false
  if (def.status === 'paid' && row.status !== 'paid') return false
  if (def.status === 'overdue' && row.is_overdue !== true) return false
  if (def.status === 'pending' && (row.status === 'paid' || row.is_overdue === true)) return false
  const range = rangeOf(def.period, today)
  if (!range) return true
  const date = def.dateBy === 'payment' ? row.payment_date : row.due_date
  return Boolean(date && date >= range.from && date <= range.to)
}

/* Dias entre duas datas `AAAA-MM-DD`, sem fuso (aritmética em UTC). */
export function daysBetween(from: string, to: string): number {
  const utc = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
  return Math.round((utc(to) - utc(from)) / 86400000)
}
