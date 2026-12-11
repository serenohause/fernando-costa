import {
  MES_LONGO,
  formatBr,
  periodToParams,
  presetToPeriod,
  rangeOf,
  samePeriod,
  type Period,
} from '../../lib/period.ts'

/*
  OS RECORTES DE PROJETOS E DE CONTRATOS DOS PAINÉIS — "a lista por trás de um
  número" (prototypes/janelas.html, RECORTE), para os números que não são
  dinheiro: "Projetos em risco", "Bloqueados", uma barra de fase, uma etapa,
  "Contratos fechados".

  Mesmo tipo de janela dos recortes financeiros (`recorte:<id>`); o prefixo do
  id diz de quem é:

    projetos.risco                     ativos com tarefa atrasada (Em risco)
    projetos.bloqueados                ativos com checklist obrigatório aberto
    projetos.aguardando                ativos aguardando cliente
    projetos.sem-responsavel           ativos sem responsável no Fluxo do Projeto
                                       (o balde do fim da Capacidade do time)
    projetos.fluxo.c-<colaborador>     ativos com a pessoa responsável no Fluxo
                                       (a conta da Capacidade do time, aberta
                                       pela ficha do colaborador)
    projetos.atividades.2026-12        ativos com atividade atrasada no fim do período
    projetos.fase.<fase>               ativos na fase (barra da distribuição)
    projetos.etapa.<nao-iniciado|andamento|finalizado>
                                       a escada de "Projetos por etapa"
    projetos.progresso.<abaixo30|acima80|todos>
                                       "abaixo de 30%", "acima de 80%", "Progresso médio"
    contratos.fechados.2026-12         assinados no período (fora negociação e rescindidos)

  Os recortes do Painel Executivo carregam os dois filtros da barra dele, como
  o número que abriram: `.p-<projeto>` e `.c-<colaborador>`.

  NENHUMA REGRA MORA AQUI: o conjunto de cada recorte é o MESMO que o cartão
  contou, com a mesma função (executive-projects.ts, list.ts, overview.ts). Este
  arquivo só lê e escreve o id e dá os textos. Arquivo puro: o teste Node
  (tests/janelas-recortes.mjs) importa daqui.
*/

export const PROJECT_STAGES = ['nao-iniciado', 'andamento', 'finalizado'] as const
export type ProjectStageKey = (typeof PROJECT_STAGES)[number]

export const PROGRESS_BANDS = ['abaixo30', 'acima80', 'todos'] as const
export type ProgressBand = (typeof PROGRESS_BANDS)[number]

type Scope = { scopeProjectId: string | null; collaboratorId: string | null }

export type ProjetosRecorte = Scope &
  (
    | { k: 'risco' }
    | { k: 'bloqueados' }
    | { k: 'aguardando' }
    | { k: 'sem-responsavel' }
    | { k: 'fluxo' }
    | { k: 'atividades'; period: Period }
    | { k: 'fase'; phase: string }
    | { k: 'etapa'; stage: ProjectStageKey }
    | { k: 'progresso'; band: ProgressBand }
  )

export type ContratosRecorte = { k: 'fechados'; period: Period }

const PHASE = /^[a-z0-9_]{1,80}$/
const ISO = /^\d{4}-\d{2}-\d{2}$/

function parsePeriod(token: string | undefined): Period | null {
  if (!token) return null
  const month = /^(\d{4})-(\d{2})$/.exec(token)
  if (month) {
    const m = Number(month[2])
    return m >= 1 && m <= 12 ? { k: 'month', y: Number(month[1]), m } : null
  }
  const [from, to] = token.split('_')
  if (from && to && ISO.test(from) && ISO.test(to)) {
    return from <= to ? { k: 'custom', from, to } : { k: 'custom', from: to, to: from }
  }
  return null
}

function periodToken(period: Period, today: string): string | null {
  if (period.k === 'month') return `${period.y}-${String(period.m).padStart(2, '0')}`
  const range = rangeOf(period, today)
  return range ? `${range.from}_${range.to}` : null
}

/* Os filtros `.p-` e `.c-` no fim do id, em qualquer ordem, cada um uma vez. */
function parseScope(tokens: string[]): Scope | null {
  const scope: Scope = { scopeProjectId: null, collaboratorId: null }
  for (const token of tokens) {
    if (token.startsWith('p-') && token.length > 2 && !scope.scopeProjectId) scope.scopeProjectId = token.slice(2)
    else if (token.startsWith('c-') && token.length > 2 && !scope.collaboratorId) scope.collaboratorId = token.slice(2)
    else return null
  }
  return scope
}

export function isProjetosRecorteId(id: string): boolean {
  return id.startsWith('projetos.')
}

export function isContratosRecorteId(id: string): boolean {
  return id.startsWith('contratos.')
}

export function parseProjetosRecorte(id: string): ProjetosRecorte | null {
  const parts = id.split('.')
  if (parts[0] !== 'projetos') return null
  const kind = parts[1]
  if (kind === 'risco' || kind === 'bloqueados' || kind === 'aguardando' || kind === 'sem-responsavel') {
    const scope = parseScope(parts.slice(2))
    return scope ? { k: kind, ...scope } : null
  }
  if (kind === 'fluxo') {
    const scope = parseScope(parts.slice(2))
    return scope?.collaboratorId ? { k: kind, ...scope } : null
  }
  if (kind === 'atividades') {
    const period = parsePeriod(parts[2])
    const scope = parseScope(parts.slice(3))
    return period && scope ? { k: kind, period, ...scope } : null
  }
  if (kind === 'fase') {
    const phase = parts[2]
    const scope = parseScope(parts.slice(3))
    return phase && PHASE.test(phase) && scope ? { k: kind, phase, ...scope } : null
  }
  if (kind === 'etapa') {
    const stage = parts[2] as ProjectStageKey
    return PROJECT_STAGES.includes(stage) && parts.length === 3
      ? { k: kind, stage, scopeProjectId: null, collaboratorId: null }
      : null
  }
  if (kind === 'progresso') {
    const band = parts[2] as ProgressBand
    const scope = parseScope(parts.slice(3))
    return PROGRESS_BANDS.includes(band) && scope ? { k: kind, band, ...scope } : null
  }
  return null
}

export function serializeProjetosRecorte(def: ProjetosRecorte, today: string): string {
  const head = (() => {
    switch (def.k) {
      case 'atividades':
        return `projetos.atividades.${periodToken(def.period, today) ?? ''}`
      case 'fase':
        return `projetos.fase.${def.phase}`
      case 'etapa':
        return `projetos.etapa.${def.stage}`
      case 'progresso':
        return `projetos.progresso.${def.band}`
      default:
        return `projetos.${def.k}`
    }
  })()
  const scope = [
    def.scopeProjectId ? `p-${def.scopeProjectId}` : null,
    def.collaboratorId ? `c-${def.collaboratorId}` : null,
  ].filter(Boolean)
  return [head, ...scope].join('.')
}

export function parseContratosRecorte(id: string): ContratosRecorte | null {
  const parts = id.split('.')
  if (parts[0] !== 'contratos' || parts[1] !== 'fechados' || parts.length !== 3) return null
  const period = parsePeriod(parts[2])
  return period ? { k: 'fechados', period } : null
}

export function serializeContratosRecorte(def: ContratosRecorte, today: string): string {
  return `contratos.fechados.${periodToken(def.period, today) ?? ''}`
}

/* ── Textos ────────────────────────────────────────────────────────────── */

const STAGE_TEXT: Record<ProjectStageKey, { title: string; crumb: string }> = {
  'nao-iniciado': { title: 'Projetos não iniciados', crumb: 'Não iniciado' },
  andamento: { title: 'Projetos em andamento', crumb: 'Em andamento' },
  finalizado: { title: 'Projetos finalizados', crumb: 'Finalizado' },
}

const BAND_TEXT: Record<ProgressBand, { title: string; crumb: string }> = {
  abaixo30: { title: 'Projetos abaixo de 30%', crumb: 'Abaixo de 30%' },
  acima80: { title: 'Projetos acima de 80%', crumb: 'Acima de 80%' },
  todos: { title: 'Progresso dos projetos', crumb: 'Progresso' },
}

/*
  Título e migalha. Os títulos são os que as gavetas antigas do Painel Executivo
  já usavam ("Projetos em risco", "Projetos na fase: …"); a migalha é o rótulo
  do número que abriu a janela.
*/
export function projetosRecorteTitle(
  def: ProjetosRecorte,
  phaseLabel: (phase: string) => string,
): { title: string; crumb: string } {
  switch (def.k) {
    case 'risco':
      return { title: 'Projetos em risco', crumb: 'Em risco' }
    case 'bloqueados':
      return { title: 'Projetos bloqueados', crumb: 'Bloqueados' }
    case 'aguardando':
      return { title: 'Projetos aguardando cliente', crumb: 'Aguardando cliente' }
    case 'sem-responsavel':
      return { title: 'Projetos sem responsável no Fluxo', crumb: 'Sem responsável' }
    case 'fluxo':
      return { title: 'Projetos ativos no Fluxo', crumb: 'Ativos no Fluxo' }
    case 'atividades':
      return { title: 'Projetos com atividades atrasadas', crumb: 'Atividades atrasadas' }
    case 'fase':
      return { title: `Projetos na fase: ${phaseLabel(def.phase)}`, crumb: phaseLabel(def.phase) }
    case 'etapa':
      return STAGE_TEXT[def.stage]
    case 'progresso':
      return BAND_TEXT[def.band]
  }
}

/* O rótulo do número no resumo. */
export function projetosRecorteLabel(def: ProjetosRecorte, phaseLabel: (phase: string) => string): string {
  return projetosRecorteTitle(def, phaseLabel).crumb
}

/*
  O subtítulo diz a régua, como o "por vencimento" do recorte financeiro: de
  quais projetos a lista fala, e — nos do Painel Executivo — os filtros da
  barra. "Atividades atrasadas" é a fotografia no fim do período, e o dia
  dela aparece.
*/
export function projetosRecorteSubtitle(
  def: ProjetosRecorte,
  today: string,
  names: { project?: string | null; collaborator?: string | null } = {},
): string {
  const base = (() => {
    switch (def.k) {
      case 'risco':
        return 'Projetos ativos com tarefa atrasada no Fluxo do Projeto'
      case 'bloqueados':
        return 'Projetos ativos com item obrigatório do checklist em aberto'
      case 'aguardando':
        return 'Projetos ativos esperando o cliente'
      case 'sem-responsavel':
        return 'Projetos ativos sem responsável no card do Fluxo do Projeto'
      case 'fluxo':
        return 'Projetos ativos com a pessoa responsável no card do Fluxo do Projeto'
      case 'atividades': {
        const range = rangeOf(def.period, today)
        const cut = range ? (range.to < today ? range.to : today) : today
        return `Atividade com prazo vencido em ${formatBr(cut)}`
      }
      case 'fase':
        return 'Projetos ativos na fase atual'
      case 'etapa':
        return 'Todos os projetos · cada projeto em uma etapa só'
      case 'progresso':
        return 'Projetos ativos · menor progresso primeiro'
    }
  })()
  const bits: string[] = []
  if (def.scopeProjectId) bits.push(names.project ? `projeto ${names.project}` : 'um projeto')
  if (def.collaboratorId) bits.push(names.collaborator ? names.collaborator : 'um colaborador')
  return [base, ...bits].join(' · ')
}

/*
  O LINK DE SAÍDA. Fase vai para a tela de Projetos com o filtro de fase, que
  ela já entende; etapa vai para Projetos sem filtro (a tela não tem a escada);
  o resto volta ao Painel Executivo com os filtros da barra — e é omitido por
  quem já está nele.
*/
export function projetosRecorteScreen(
  def: ProjetosRecorte,
  today: string,
): { label: string; path: string; href: string } {
  if (def.k === 'fase') {
    return { label: 'Ver na tela de Projetos', path: '/Projects', href: `/Projects?fase=${def.phase}` }
  }
  if (def.k === 'etapa') return { label: 'Ver na tela de Projetos', path: '/Projects', href: '/Projects' }
  const params = new URLSearchParams()
  if (def.scopeProjectId) params.set('projeto', def.scopeProjectId)
  if (def.collaboratorId) params.set('colaborador', def.collaboratorId)
  if (def.k === 'atividades' && !samePeriod(def.period, presetToPeriod('este-mes', today))) {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  }
  const query = params.toString()
  return {
    label: 'Ver no Painel Executivo',
    path: '/DashboardExecutivo',
    href: query ? `/DashboardExecutivo?${query}` : '/DashboardExecutivo',
  }
}

/*
  "CADA PROJETO EM UMA ETAPA SÓ" — a escada de `countProjectStages` (list.ts),
  aqui para a conta e o recorte saírem da mesma linha: terminal primeiro
  (status concluído OU fase finalizada), depois não iniciado, e o resto em
  andamento. O porquê inteiro está em list.ts.
*/
export function projectStageOf(project: { status: string; current_phase: string | null }): ProjectStageKey {
  if (project.status === 'completed' || project.current_phase === 'finished') return 'finalizado'
  if (project.status === 'prospecting' || project.current_phase === 'not_started') return 'nao-iniciado'
  return 'andamento'
}

/* ── Contratos ─────────────────────────────────────────────────────────── */

export function contratosRecorteTitle(def: ContratosRecorte): { title: string; crumb: string } {
  if (def.period.k === 'month') {
    const text = `Contratos fechados em ${MES_LONGO[def.period.m - 1].toLowerCase()}`
    return { title: text, crumb: text }
  }
  return { title: 'Contratos fechados no período', crumb: 'Contratos fechados' }
}

export function contratosRecorteSubtitle(def: ContratosRecorte, today: string): string {
  const range = rangeOf(def.period, today)
  const when =
    def.period.k === 'month'
      ? `${MES_LONGO[def.period.m - 1]} ${def.period.y}`
      : range
        ? `${formatBr(range.from).slice(0, 5)} – ${formatBr(range.to)}`
        : 'Todo o período'
  return `${when} · assinados, por data de assinatura, sem rescindidos`
}

/* A tela de Contratos com o mesmo período (por assinatura). Sem chip de
   status: o recorte junta Aprovado, Em execução e Concluído, e a tela só
   escolhe um. */
export function contratosRecorteScreen(def: ContratosRecorte, today: string): { label: string; href: string } {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  return { label: 'Ver na tela de Contratos', href: `/Contracts?${params.toString()}` }
}

/*
  A regra de `closedContractsBetween` (overview.ts), numa linha: CONTRATO
  ASSINADO NO PERÍODO, qualquer que seja o status de hoje — menos "Em
  negociação" (ainda não fechou) e "Rescindido" (desfeito).

  Era só `approved`, e o número caía com o andamento: o contrato aprovado
  vira "Em execução" quando o projeto começa, e novembro/2026 mostrava 0
  contratos fechados com 14 assinados (R$ 3.302.100, todos já em execução).
  Fechar é assinar; o status de hoje diz o que aconteceu depois. Decisão do
  usuário em 2026-12-11.
*/
const NOT_CLOSED = new Set(['negotiating', 'terminated'])

export function contractClosedIn(
  contract: { status: string; signature_date: string | null },
  range: { from: string; to: string },
): boolean {
  return (
    !NOT_CLOSED.has(contract.status) &&
    contract.signature_date != null &&
    contract.signature_date >= range.from &&
    contract.signature_date <= range.to
  )
}
