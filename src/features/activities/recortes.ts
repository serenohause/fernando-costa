import { PRIORITY_LEVEL, type PriorityLevel } from '../../lib/enums.ts'
import { formatBr, periodToParams, rangeOf, type Period } from '../../lib/period.ts'
import {
  inRange,
  isPeriodToken,
  localDay,
  parsePeriodToken,
  periodPhrase,
  periodSubtitle,
  periodToken,
} from '../../lib/recorte-period.ts'

/*
  O RECORTE DE ATIVIDADES — a lista por trás dos números de Minhas Atividades e
  do Relatório de Produtividade (prototypes/janelas.html, RECORTE).

    atividades.abertas                    não iniciadas + em andamento
    atividades.nao-iniciadas
    atividades.andamento                  "Em Execução"
    atividades.atrasadas                  abertas com prazo antes de hoje
    atividades.atrasadas.2026-09          atrasadas NO FIM do período (o ladrilho
                                          "Atividades atrasadas" do Painel
                                          Executivo — ver `lateCutDay`)
    atividades.prazo.hoje                 prazo no período, qualquer status
    atividades.concluidas.d7              concluídas no período (Minhas Atividades)
    atividades.executadas.2026-12         concluídas COM execução registrada, como
                                          o Relatório de Produtividade as conta
    atividades.executadas-atrasadas.2026-12  … e entregues depois do prazo
    ….de.<colaborador> ….proj.<projeto> ….prio.<prioridade>   recortes extras

  AS DUAS CONCLUÍDAS SÃO DIFERENTES DE PROPÓSITO, porque os dois números que as
  abrem são diferentes. Minhas Atividades conta a concluída que não foi excluída
  (useMyActivities); o Relatório conta a que tem início E fim registrados, e
  conta também a excluída — "trabalho feito é trabalho feito" (hooks.ts,
  `useCompletedActivities`). Cada recorte reproduz o número do cartão que o
  abre, ou a lista desmentiria o cartão.

  Atraso é a regra de `list.ts` (`isOverdue`: prazo antes do INÍCIO de hoje) e a
  de `productivity.ts` (`wasLate`: concluída depois do FIM do dia do prazo).

  Arquivo puro: o teste Node (tests/janelas-recortes-listas.mjs) importa daqui.
*/

export type AtvRecorteKind =
  | 'abertas'
  | 'nao-iniciadas'
  | 'andamento'
  | 'atrasadas'
  | 'prazo'
  | 'concluidas'
  | 'executadas'
  | 'executadas-atrasadas'

export type AtvRecorteDef = {
  kind: AtvRecorteKind
  period: Period
  collaboratorId: string | null
  projectId: string | null
  priority: PriorityLevel | null
}

export const ATV_PREFIX = 'atividades'

const KINDS: AtvRecorteKind[] = [
  'abertas',
  'nao-iniciadas',
  'andamento',
  'atrasadas',
  'prazo',
  'concluidas',
  'executadas',
  'executadas-atrasadas',
]
const WITH_PERIOD = new Set<AtvRecorteKind>(['prazo', 'concluidas', 'executadas', 'executadas-atrasadas', 'atrasadas'])
const ID = /^[0-9a-zA-Z-]{1,64}$/
const PRIORITIES = Object.keys(PRIORITY_LEVEL) as PriorityLevel[]

export function isAtvRecorte(id: string): boolean {
  return id.startsWith(`${ATV_PREFIX}.`)
}

export function parseAtvRecorte(id: string): AtvRecorteDef | null {
  const parts = id.split('.')
  if (parts[0] !== ATV_PREFIX) return null
  const kind = parts[1] as AtvRecorteKind
  if (!KINDS.includes(kind)) return null
  let at = 2
  let period: Period = { k: 'all' }
  if (WITH_PERIOD.has(kind) && isPeriodToken(parts[at]) && !['de', 'proj', 'prio'].includes(parts[at])) {
    period = parsePeriodToken(parts[at])!
    at += 1
  }
  const def: AtvRecorteDef = { kind, period, collaboratorId: null, projectId: null, priority: null }
  while (at < parts.length) {
    const key = parts[at]
    const value = parts[at + 1]
    if (!value) return null
    if (key === 'de' && ID.test(value) && !def.collaboratorId) def.collaboratorId = value
    else if (key === 'proj' && ID.test(value) && !def.projectId) def.projectId = value
    else if (key === 'prio' && (PRIORITIES as string[]).includes(value) && !def.priority) def.priority = value as PriorityLevel
    else return null
    at += 2
  }
  return def
}

export function serializeAtvRecorte(def: AtvRecorteDef): string {
  const parts: string[] = [ATV_PREFIX, def.kind]
  /* "atrasadas" sem período é a de hoje, e o id fica como sempre foi. */
  if (WITH_PERIOD.has(def.kind) && !(def.kind === 'atrasadas' && def.period.k === 'all')) {
    parts.push(periodToken(def.period))
  }
  if (def.collaboratorId) parts.push('de', def.collaboratorId)
  if (def.projectId) parts.push('proj', def.projectId)
  if (def.priority) parts.push('prio', def.priority)
  return parts.join('.')
}

/* ── A regra, sobre uma linha ──────────────────────────────────────────── */

export type AtvRowLike = {
  status: string
  end_date: string
  started_at: string | null
  completed_at: string | null
  deleted_at: string | null
  collaborator_id: string | null
  project_id: string | null
  priority: string
}

export function isLateOpen(row: Pick<AtvRowLike, 'status' | 'end_date'>, today: string): boolean {
  return row.status !== 'completed' && row.end_date < today
}

/*
  ATRASADA NO FIM DO PERÍODO — a régua do ladrilho "Atividades atrasadas" do
  Painel Executivo (`lateAt`, dashboards/executive.ts, e o WHERE de
  `useActivityCounts`): prazo ANTES do dia de corte e não concluída até o FIM
  dele. A concluída sem data (importada, migration 0062) conta como concluída.

  O DIA DE CORTE é o da janela do painel (`comparisonWindow`): hoje, quando o
  período chega a hoje; senão, o último dia do período. Com o corte em hoje,
  isto é exatamente `isLateOpen`.
*/
export function lateCutDay(period: Period, today: string): string {
  const range = rangeOf(period, today)
  if (!range) return today
  return range.from <= today && range.to > today ? today : range.to
}

/* O fim do dia local de corte, em ISO — o que vai para o WHERE. */
export function lateCutEndIso(cut: string): string {
  return new Date(`${cut}T23:59:59.999`).toISOString()
}

export function isLateAtCut(
  row: Pick<AtvRowLike, 'status' | 'end_date' | 'completed_at'>,
  cut: string,
): boolean {
  const done =
    row.status === 'completed' &&
    (!row.completed_at || new Date(row.completed_at).getTime() <= new Date(lateCutEndIso(cut)).getTime())
  return !done && row.end_date < cut
}

export function wasDeliveredLate(row: Pick<AtvRowLike, 'completed_at' | 'end_date'>): boolean {
  const day = localDay(row.completed_at)
  return day !== null && day > row.end_date
}

/* Excluída só entra nas "executadas" (a regra do Relatório). */
export function includesDeleted(def: AtvRecorteDef): boolean {
  return def.kind === 'executadas' || def.kind === 'executadas-atrasadas'
}

export function rowInAtvRecorte(row: AtvRowLike, def: AtvRecorteDef, today: string): boolean {
  if (def.collaboratorId && row.collaborator_id !== def.collaboratorId) return false
  if (def.projectId && row.project_id !== def.projectId) return false
  if (def.priority && row.priority !== def.priority) return false
  if (row.deleted_at && !includesDeleted(def)) return false
  const open = row.status === 'not_started' || row.status === 'in_progress'
  switch (def.kind) {
    case 'abertas':
      return open
    case 'nao-iniciadas':
      return row.status === 'not_started'
    case 'andamento':
      return row.status === 'in_progress'
    case 'atrasadas':
      return def.period.k === 'all' ? isLateOpen(row, today) : isLateAtCut(row, lateCutDay(def.period, today))
    case 'prazo':
      return inRange(row.end_date, def.period, today)
    case 'concluidas':
      return row.status === 'completed' && inRange(localDay(row.completed_at), def.period, today)
    case 'executadas':
    case 'executadas-atrasadas':
      if (row.status !== 'completed' || !row.started_at || !row.completed_at) return false
      if (!inRange(localDay(row.completed_at), def.period, today)) return false
      return def.kind === 'executadas' || wasDeliveredLate(row)
  }
}

/* ── Textos ────────────────────────────────────────────────────────────── */

function withPeriod(word: string, period: Period, today: string): string {
  if (period.k === 'all') return `${word} · todo o período`
  if (period.k === 'custom') return `${word} no período`
  const phrase = periodPhrase(period, today)
  if (period.k === 'month') return `${word} em ${phrase}`
  return phrase.startsWith('os ') ? `${word} n${phrase}` : `${word} ${phrase}`
}

export function atvRecorteTitle(
  def: AtvRecorteDef,
  today: string,
  scopeName?: string | null,
): { title: string; crumb: string } {
  let title: string
  let crumb: string
  switch (def.kind) {
    case 'abertas':
      title = 'Atividades abertas'
      crumb = 'Abertas'
      break
    case 'nao-iniciadas':
      title = 'Atividades não iniciadas'
      crumb = 'Não iniciadas'
      break
    case 'andamento':
      title = 'Atividades em execução'
      crumb = 'Em execução'
      break
    case 'atrasadas':
      title = def.period.k === 'all' ? 'Atividades em atraso' : 'Atividades atrasadas'
      crumb = def.period.k === 'all' ? 'Em atraso' : 'Atividades atrasadas'
      break
    case 'prazo':
      title = def.period.k === 'hoje' ? 'Atividades de hoje' : withPeriod('Prazo', def.period, today)
      crumb = def.period.k === 'hoje' ? 'De hoje' : 'Por prazo'
      break
    case 'concluidas':
    case 'executadas':
      title = withPeriod('Concluídas', def.period, today)
      crumb = 'Concluídas'
      break
    case 'executadas-atrasadas':
      title = withPeriod('Concluídas com atraso', def.period, today)
      crumb = 'Com atraso'
      break
  }
  return { title: scopeName ? `${title} · ${scopeName}` : title, crumb }
}

export function atvRecorteSubtitle(def: AtvRecorteDef, today: string): string {
  switch (def.kind) {
    case 'abertas':
    case 'nao-iniciadas':
    case 'andamento':
      return 'Todo o período · pelo andamento'
    case 'atrasadas': {
      if (def.period.k === 'all') return 'Prazo antes de hoje · ainda não concluídas'
      const cut = lateCutDay(def.period, today)
      return cut === today
        ? `Prazo vencido em ${formatBr(cut)} · ainda não concluídas`
        : `Prazo vencido em ${formatBr(cut)} · não concluídas até esse dia`
    }
    case 'prazo':
      return `${periodSubtitle(def.period, today)} · por prazo`
    case 'concluidas':
      return `${periodSubtitle(def.period, today)} · por conclusão`
    case 'executadas':
      return `${periodSubtitle(def.period, today)} · por conclusão, com execução registrada`
    case 'executadas-atrasadas':
      return `${periodSubtitle(def.period, today)} · entregues depois do prazo`
  }
}

/*
  O LINK DE SAÍDA. As "executadas" vão para o Relatório de Produtividade, com o
  mesmo período (por conclusão), colaborador, projeto e prioridade. As demais
  vão para Atividades, com o chip equivalente e "Ver atividades de todos"
  ligado quando o recorte é de outra pessoa — "Em execução" e "de hoje" não
  têm chip igual, e levam Abertas.
*/
const ATIVIDADES_STATUS: Partial<Record<AtvRecorteKind, string>> = {
  abertas: 'abertas',
  'nao-iniciadas': 'nao-iniciadas',
  andamento: 'em-andamento',
  atrasadas: 'atrasadas',
  concluidas: 'concluidas',
}

export function atvRecorteScreen(def: AtvRecorteDef, today: string): { label: string; href: string } {
  const params = new URLSearchParams()
  if (includesDeleted(def)) {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
    if (def.collaboratorId) params.set('colaborador', def.collaboratorId)
    if (def.projectId) params.set('projeto', def.projectId)
    if (def.priority) params.set('prioridade', def.priority)
    return { label: 'Ver no Relatório de Produtividade', href: `/RelatorioProdutividade?${params.toString()}` }
  }
  /* Atrasadas num dia que já passou: Atividades só sabe o atraso de hoje, e
     quem conta aquele dia é o Painel Executivo, com o mesmo período. */
  if (def.kind === 'atrasadas' && def.period.k !== 'all' && lateCutDay(def.period, today) !== today) {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
    if (def.projectId) params.set('projeto', def.projectId)
    if (def.collaboratorId) params.set('colaborador', def.collaboratorId)
    return { label: 'Ver no Painel Executivo', href: `/DashboardExecutivo?${params.toString()}` }
  }
  const status = ATIVIDADES_STATUS[def.kind]
  if (status && status !== 'abertas') params.set('status', status)
  /* O período de Atividades é por PRAZO: só o recorte por prazo o leva. O das
     concluídas é por conclusão, e lá viraria outra pergunta. */
  if (def.kind === 'prazo' && def.period.k !== 'all') {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  }
  if (def.collaboratorId) {
    params.set('todos', '1')
    params.set('responsavel', def.collaboratorId)
  }
  if (def.projectId) params.set('projeto', def.projectId)
  if (def.priority) params.set('prioridade', def.priority)
  const query = params.toString()
  return { label: 'Ver na tela de Atividades', href: `/Atividades${query ? `?${query}` : ''}` }
}
