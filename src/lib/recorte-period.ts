import { MES_LONGO, formatBr, isValidIsoDate, periodLong, rangeOf, type Period } from './period.ts'

/*
  O PERÍODO DENTRO DO ID DE UM RECORTE (`?ficha=recorte:negociacoes.ganhas.2026-12`).

  O recorte financeiro (src/features/financial/recortes.ts) escreveu a gramática
  primeiro: `AAAA-MM`, `AAAA-MM-DD_AAAA-MM-DD` ou `todo`. Os recortes de
  negociações e de atividades usam a mesma, mais os presets que contam a partir
  de hoje (`d7`, `d30`, `hoje`…), porque cartão como "Ganho (30 dias)" e
  "Concluídas (Semana)" não é mês nem intervalo fixo — é "os últimos N dias", e
  o link copiado amanhã tem que continuar dizendo isso.

  Arquivo puro, com import relativo: os testes Node importam daqui.
*/

const RELATIVE = ['hoje', 'ontem', 'd7', 'd15', 'd30', 'n7', 'n30'] as const
type Relative = (typeof RELATIVE)[number]

const ISO_MONTH = /^(\d{4})-(\d{2})$/

export function parsePeriodToken(token: string | undefined): Period | null {
  if (!token || token === 'todo') return { k: 'all' }
  if ((RELATIVE as readonly string[]).includes(token)) return { k: token as Relative }
  const month = ISO_MONTH.exec(token)
  if (month) {
    const m = Number(month[2])
    if (m < 1 || m > 12) return null
    return { k: 'month', y: Number(month[1]), m }
  }
  const [from, to, extra] = token.split('_')
  if (extra === undefined && from && to && isValidIsoDate(from) && isValidIsoDate(to)) {
    return from <= to ? { k: 'custom', from, to } : { k: 'custom', from: to, to: from }
  }
  return null
}

export function periodToken(period: Period): string {
  if (period.k === 'all') return 'todo'
  if (period.k === 'month') return `${period.y}-${String(period.m).padStart(2, '0')}`
  if (period.k === 'custom') {
    if (!period.from) return 'todo'
    return `${period.from}_${period.to ?? period.from}`
  }
  return period.k
}

/* Verdadeiro quando o token é um período (e não o começo de outro segmento). */
export function isPeriodToken(token: string | undefined): boolean {
  return token !== undefined && parsePeriodToken(token) !== null
}

/* "dezembro", "os últimos 30 dias", "hoje", "01/12 – 10/12/2026", "todo o período". */
export function periodPhrase(period: Period, today: string): string {
  switch (period.k) {
    case 'all':
      return 'todo o período'
    case 'hoje':
      return 'hoje'
    case 'ontem':
      return 'ontem'
    case 'd7':
      return 'os últimos 7 dias'
    case 'd15':
      return 'os últimos 15 dias'
    case 'd30':
      return 'os últimos 30 dias'
    case 'n7':
      return 'os próximos 7 dias'
    case 'n30':
      return 'os próximos 30 dias'
    case 'month':
      return MES_LONGO[period.m - 1].toLowerCase()
    case 'custom': {
      const range = rangeOf(period, today)
      if (!range) return 'todo o período'
      return range.from === range.to ? formatBr(range.from) : `${formatBr(range.from)} – ${formatBr(range.to)}`
    }
  }
}

/* O subtítulo: "Dezembro 2026", "01/12/2026 a 10/12/2026", "Todo o período". */
export function periodSubtitle(period: Period, today: string): string {
  return periodLong(period, today)
}

/* O DIA LOCAL de um instante (`completed_at`, timestamptz): é o dia em que a
   pessoa viu acontecer, e é o que o período do filtro compara. */
export function localDay(instant: string | null | undefined): string | null {
  if (!instant) return null
  const at = new Date(instant)
  if (Number.isNaN(at.getTime())) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

export function inRange(date: string | null | undefined, period: Period, today: string): boolean {
  const range = rangeOf(period, today)
  if (!range) return true
  if (!date) return false
  const day = date.slice(0, 10)
  return day >= range.from && day <= range.to
}
