import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
  type QueryClient,
} from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAllPages, mergeById } from '@/lib/fetch-all'
import type { DateRange } from '@/lib/period'
import { accentInsensitivePattern } from '@/lib/search-pattern'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import {
  diaryKeys,
  recordDiaryEvent,
  type RecordedDiaryEvent,
} from '@/features/diary/hooks'
import { OPERATIONAL_TAG, type PhaseKey } from '@/lib/enums'
import { useKanbanBoard, useOperationalTags } from '@/features/kanban/hooks'
import { phaseLabelIn } from '@/features/kanban/board'
import {
  phaseChangeText,
  phaseEventKey,
  responsibleChangeText,
  responsibleEventKey,
  tagEventKey,
  tagEventText,
} from './flow'
import { projectRoomsError, type RoomDraft } from './rooms'
import { projectInputSchema, taskInputSchema } from './schemas'
import { allTasksCompleted, calculateProjectPhase, type TaskPhaseSource } from './project-phase'
import type {
  PersonRef,
  ProjectInput,
  ProjectProgress,
  ProjectRow,
  TaskInput,
  TaskPhaseMove,
  TaskRow,
  ProjectRoomRef,
  TaskChecklistItem,
} from './types'

export const projectKeys = {
  all: ['projects'] as const,
  list: () => [...projectKeys.all, 'list'] as const,
  progress: () => [...projectKeys.all, 'progress'] as const,
  tasks: () => [...projectKeys.all, 'tasks'] as const,
  rooms: () => [...projectKeys.all, 'rooms'] as const,
}

/* `Project.list('-created_date')` e `Task.list('-created_date')` são como o
   original carrega as duas telas. */
const LIST_LIMIT = 500

const PROJECTS_ERROR_MESSAGES: DatabaseErrorMessages = {
  /*
    APAGAR UM PROJETO esbarra no que aponta para ele sem cascade. Dinheiro e
    histórico não somem junto com o projeto — é a mesma regra que vale para
    cliente e colaborador.
  */
  accounts_receivable_project_id_fkey:
    'Este projeto tem parcelas em Contas a Receber. Dinheiro a receber não é excluído junto — resolva as parcelas antes.',
  accounts_payable_project_id_fkey:
    'Este projeto tem lançamentos em Contas a Pagar. Resolva os lançamentos antes de excluir o projeto.',
  activities_project_id_fkey:
    'Este projeto tem atividades vinculadas. Exclua ou desvincule as atividades antes.',
  budget_checklists_project_id_fkey:
    'Este projeto tem checklist em Orçamento por Cliente. Exclua o checklist antes.',
  project_checklist_items_project_id_title_key:
    'Este projeto já tem um item de checklist com este título. Renomeie um dos dois para eles não se confundirem na conferência.',
  project_land_types_project_id_land_type_key:
    'Este tipo de terreno já está marcado neste projeto.',
  project_purposes_project_id_purpose_key:
    'Esta finalidade já está marcada neste projeto.',
  /*
    POR NOME DE CONSTRAINT, e não por código: `23503` aqui são duas situações
    opostas. A frase do código descreve o projeto apontando para algo que sumiu;
    esta descreve algo que aponta para o projeto e continua de pé.

    `map_properties.project_id` não tem cascade (migration 0057), de propósito:
    apagar um projeto não pode apagar em silêncio o pino que a equipe posicionou
    no mapa. A recusa é o comportamento certo — o que faltava era dizer o que
    aconteceu e onde a pessoa resolve.
  */
  map_properties_project_id_fkey:
    'Este projeto tem propriedade marcada no Mapa, e ela não é excluída junto. Remova ou desvincule a propriedade no Mapa antes de excluir o projeto.',

  '23505': 'Já existe um registro com esses dados neste escritório.',
  '23503':
    'O cliente, o contrato ou o responsável informado não existe mais neste escritório.',
  '23502': 'Falta um campo obrigatório: nome do projeto e tipo de projeto.',
  /*
    Os checks da migration 0032. Os schemas normalizam antes de gravar, então
    chegar aqui significa gravação vinda de outro caminho — a frase existe para
    não virar nome de constraint na tela.
  */
  '23514':
    'Algum campo está fora do que o sistema aceita. Confira as datas, as áreas e os prazos.',
}

/* Ambientes do projeto (0100). A tela recusa o nome repetido antes
   (`projectRoomsError`), dizendo qual; esta é a rede. */
const ROOMS_ERROR_MESSAGES: DatabaseErrorMessages = {
  project_rooms_project_id_name_key:
    'Este projeto já tem um ambiente com esse nome. Use nomes diferentes, como “Quarto 1” e “Quarto 2”.',
  project_rooms_name_not_blank_check: 'Dê um nome a cada ambiente.',
  project_rooms_name_length_check: 'O nome do ambiente é longo demais (máximo de 60 caracteres).',
  '42501': 'Sem permissão de edição em Projetos.',
}

export function describeRoomsError(error: unknown): string {
  return describeError(error, { ...PROJECTS_ERROR_MESSAGES, ...ROOMS_ERROR_MESSAGES })
}

const TASKS_ERROR_MESSAGES: DatabaseErrorMessages = {
  task_checklist_items_task_id_title_key:
    'Esta tarefa já tem um item de checklist com este título. Renomeie um dos dois para eles não se confundirem na conferência.',
  /* As três abaixo existem desde que o detalhe da tarefa passou a editar no
     lugar (TaskCard): título, prazo e objetivo são gravados campo a
     campo, sem passar pelo schema do formulário que barrava antes. */
  task_checklist_items_title_not_blank_check: 'Escreva o objetivo antes de adicionar.',
  task_checklist_item_assignees_pkey: 'Esta pessoa já responde por este objetivo.',
  tasks_title_not_blank_check: 'Dê um título à tarefa.',
  tasks_due_date_not_before_start_check:
    'O prazo não pode ser antes da data de início da tarefa.',
  ...PROJECTS_ERROR_MESSAGES,
  '23502': 'Falta um campo obrigatório: título da tarefa.',
  /*
    Três checks caem aqui, e todos são estado que o base44 aceita:
    `tasks_phase_not_finished_check`, `tasks_priority_not_urgent_check` e
    `tasks_completion_date_matches_status_check` (concluída exige data, e data
    exige concluída, nos dois sentidos).
  */
  '23514':
    'A tarefa está num estado que o sistema não aceita. Confira a etapa, o prazo e a data de conclusão.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, PROJECTS_ERROR_MESSAGES)
}

export function describeTaskError(error: unknown): string {
  return describeError(error, TASKS_ERROR_MESSAGES)
}

function useTenantId() {
  const { data } = useCurrentCollaborator()
  return data?.tenant_id
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  UMA consulta traz a lista com o que a tela mostra.

  As desnormalizações do base44 (`client_name`, `contract_number`,
  `commercial_responsible_name`, `responsible_name`) não existem no schema — a
  migration 0032 as removeu porque a lista quer o nome ATUAL. Voltam como embed,
  e o nome do relacionamento é o da CONSTRAINT, não o da tabela: as FK deste
  módulo são compostas (`(client_id, tenant_id)`), e `clients!inner(...)` não
  desambigua sozinho. Dois embeds saem da MESMA tabela (`collaborators`), o que
  torna o nome da constraint obrigatório e não só preferível.

  Leitura larga por decisão da policy `projects_select_active_collaborator`
  (migration 0033): qualquer colaborador ativo do escritório lê. Quem esconde o
  item Projetos da sidebar é a permissão de menu, não a RLS.
*/
const PROJECTS_SELECT = `
  *,
  client:clients!projects_client_id_fkey(id, name),
  commercial_responsible:collaborators!projects_commercial_responsible_id_fkey(id, name),
  operational_responsible:collaborators!projects_operational_responsible_id_fkey(id, name),
  contract:contracts!projects_contract_id_fkey(id, contract_number)
`

/*
  Só projeto visível, como nas DUAS telas do original (Projects.jsx:56 e
  Tasks.jsx:82, os dois filtrando `visivel_em_projetos === true`).

  A diferença é onde o filtro roda: lá a lista inteira desce para o navegador e é
  peneirada em memória; aqui é `WHERE visible_in_list`, que é justamente o
  recorte do índice parcial `projects_tenant_id_display_order_idx`. Mesmo
  Mesmo resultado em tela, sem trazer o que a tela vai jogar fora.

  A lista vem INTEIRA, em páginas (`fetchAllPages`), e não mais com o teto de
  500: os chips de status da tela de Projetos contam a partir dela
  (prototypes/filtros.html), e o teto cortaria em silêncio.
*/
export function useProjects() {
  return useQuery({
    queryKey: projectKeys.list(),
    queryFn: async (): Promise<ProjectRow[]> =>
      fetchAllPages<ProjectRow>(
        (from, to) =>
          supabase
            .from('projects')
            .select(PROJECTS_SELECT)
            .eq('visible_in_list', true)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: ProjectRow[] | null; error: unknown }>,
      ),
  })
}

/*
  O RECORTE DO PADRÃO DE FILTRO (prototypes/filtros.html) NO BANCO: busca
  (projeto, cliente — sem acento), período por data de início, Responsável e
  Fase. Devolve só os IDS — mesmo desenho de `useContractMatches`: a tela desenha
  a partir de `useProjects()`, que é onde o arraste de reordenação calcula a
  posição (a ordem gravada é a da lista INTEIRA) e faz a atualização otimista.

  RESPONSÁVEL é `commercial_responsible_id`, o nome que a linha mostra. PERÍODO
  é `start_date`, coluna `date`: projeto sem início sai do recorte quando o
  período limita. FASE é `current_phase`, a etapa do Fluxo do Projeto.
*/
export type ProjectListFilters = {
  range: DateRange | null
  search: string
  ownerId: string
  phase: string
}

export function useProjectMatches(filters: ProjectListFilters, enabled: boolean) {
  return useQuery({
    queryKey: [...projectKeys.all, 'matches', filters] as const,
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Set<string>> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
      const read = (by: 'own' | 'client' | null) =>
        fetchAllPages<{ id: string }>((from, to) => {
          const embeds =
            by === 'client' ? ['client:clients!projects_client_id_fkey!inner(id)'] : []
          let query = supabase
            .from('projects')
            .select(['id', ...embeds].join(', '))
            .eq('visible_in_list', true)
          if (filters.range) {
            query = query.gte('start_date', filters.range.from).lte('start_date', filters.range.to)
          }
          if (filters.ownerId) query = query.eq('commercial_responsible_id', filters.ownerId)
          if (filters.phase) query = query.eq('current_phase', filters.phase)
          if (by === 'own') query = query.filter('name', 'imatch', pattern)
          if (by === 'client') query = query.filter('client.name', 'imatch', pattern)
          return query
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: { id: string }[] | null; error: unknown }>
        })
      const rows = pattern
        ? mergeById(...(await Promise.all([read('own'), read('client')])))
        : await read(null)
      return new Set(rows.map((row) => row.id))
    },
  })
}

/*
  O progresso, que no original era COLUNA de `Project` e agora é a view
  `project_progress` (migrations 0034/0035).

  Consulta separada, e não embed: `projects` não tem FK para a view, então o
  PostgREST não a encaixa no select de cima. O cruzamento acontece por
  `project_id` na tela, que é o mesmo `find` que o original faz
  (TaskKanban.jsx:191-194) — a diferença é que o número vem calculado do banco em
  vez de gravado pelo navegador.

  A view é SECURITY INVOKER: as policies da 0033 valem para quem consulta, e não
  para o dono. Ninguém lê o progresso de projeto de outro escritório por aqui.
*/
export function useProjectProgress() {
  return useQuery({
    queryKey: projectKeys.progress(),
    queryFn: async (): Promise<Map<string, ProjectProgress>> => {
      /* Inteira, em páginas: os painéis cruzam todo projeto com a linha dele. */
      const data = await fetchAllPages<ProjectProgress>(
        (from, to) =>
          supabase
            .from('project_progress')
            .select(
              'project_id, progress_percent, phase_percent, tasks_total, tasks_completed, required_items_total, required_items_completed',
            )
            .order('project_id')
            .range(from, to) as unknown as PromiseLike<{ data: ProjectProgress[] | null; error: unknown }>,
      )

      const byProject = new Map<string, ProjectProgress>()
      for (const row of data) {
        if (row.project_id) byProject.set(row.project_id, row)
      }
      return byProject
    },
  })
}

/*
  O quadro inteiro numa consulta, com o checklist junto.

  No original o checklist é array dentro da linha da tarefa; aqui é
  `task_checklist_items`, uma linha por item, com id próprio (item C do módulo).
  O embed traz os itens completos porque a tela precisa de `is_required`,
  `is_completed` e `phase` para desenhar o contador e para saber se pode avançar.

  A ORDEM dos itens não é pedida ao banco: `display_order` é anulável e o
  original ordena em memória (`.sort((a,b) => (a.ordem||0)-(b.ordem||0))`,
  TaskKanban.jsx:549). Continua em memória, no componente.
*/
const TASKS_SELECT = `
  *,
  project:projects!tasks_project_id_fkey(id, name),
  responsible:collaborators!tasks_responsible_id_fkey(id, name, avatar_path),
  checklist:task_checklist_items(*, assignees:task_checklist_item_assignees(collaborator_id))
`

export function useTasks() {
  return useQuery({
    queryKey: projectKeys.tasks(),
    queryFn: async (): Promise<TaskRow[]> => {
      /* Inteira, em páginas: as mais antigas decidem responsável e
         "Sem responsável" nos painéis, e o teto cortava justamente elas. */
      return fetchAllPages<TaskRow>(
        (from, to) =>
          supabase
            .from('tasks')
            .select(TASKS_SELECT)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: TaskRow[] | null; error: unknown }>,
      )
    },
  })
}

/*
  O QUADRO DO FLUXO DO PROJETO DEPOIS DO PADRÃO DE FILTRO (prototypes/filtros.html).

  Busca (título da tarefa OU nome do projeto, sem acento), período por PRAZO
  (`due_date`), Responsável e Projeto viram WHERE. A busca são duas leituras —
  título batendo, ou projeto batendo com `!inner` num segundo embed só para
  filtrar — juntas sem repetir. Vem inteiro, em páginas, sem o teto de 500.

  A chave mora DEBAIXO de `projectKeys.tasks()`: toda escrita que já invalida as
  tarefas invalida o quadro junto, e o palpite otimista (`optimisticTaskWrite`)
  também escreve nele — é o que mantém o arrastar instantâneo com filtro ligado.
*/
export type TaskBoardFilters = {
  search: string
  range: DateRange | null
  responsibleId: string
  projectId: string
}

const taskBoardKey = (filters: TaskBoardFilters) => [...projectKeys.tasks(), 'board', filters] as const

export function useTaskBoard(filters: TaskBoardFilters) {
  return useQuery({
    queryKey: taskBoardKey(filters),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<TaskRow[]> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
      const read = (by: 'title' | 'project' | null) =>
        fetchAllPages<TaskRow>((from, to) => {
          const select =
            by === 'project'
              ? `${TASKS_SELECT}, matched:projects!tasks_project_id_fkey!inner(id)`
              : TASKS_SELECT
          let query = supabase.from('tasks').select(select)
          if (filters.range) query = query.gte('due_date', filters.range.from).lte('due_date', filters.range.to)
          if (filters.responsibleId) query = query.eq('responsible_id', filters.responsibleId)
          if (filters.projectId) query = query.eq('project_id', filters.projectId)
          if (by === 'title') query = query.filter('title', 'imatch', pattern)
          if (by === 'project') query = query.filter('matched.name', 'imatch', pattern)
          return query
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: TaskRow[] | null; error: unknown }>
        })
      if (!pattern) return read(null)
      const rows = mergeById(...(await Promise.all([read('title'), read('project')])))
      return rows
        .map(({ matched: _matched, ...row }: TaskRow & { matched?: unknown }) => row as TaskRow)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    },
  })
}

/*
  O "DE M" DA LINHA DE CONTAGEM DO FLUXO (prototypes/contagens.html): quantas
  tarefas há no período (por prazo), sem busca e sem Filtros. `head: true` — só
  a contagem, nenhuma linha. Mesma tabela e mesma RLS do quadro; só sai quando a
  busca ou os Filtros estreitam.
*/
export function useTaskCount(range: { from: string; to: string } | null, enabled: boolean) {
  return useQuery({
    queryKey: [...projectKeys.tasks(), 'count', range] as const,
    enabled,
    queryFn: async (): Promise<number> => {
      let query = supabase.from('tasks').select('id', { count: 'exact', head: true })
      if (range) query = query.gte('due_date', range.from).lte('due_date', range.to)
      const { count, error } = await query
      if (error) throw error
      return count ?? 0
    },
  })
}

/* ── Efeito colateral compartilhado ────────────────────────────────────── */

/*
  Recalcular a fase do projeto depois de mexer nas tarefas dele.

  É o `updateProjectPhase` que Tasks.jsx chama em toda criação, edição, exclusão
  e mudança de coluna. Continua existindo porque `projects.current_phase` é
  coluna gravada de propósito (ver project-phase.ts) — diferente do PROGRESSO,
  que virou view e não precisa de ninguém para se manter em dia.

  TRÊS DIFERENÇAS EM RELAÇÃO AO ORIGINAL:

  1. O original relista TODAS as tarefas do escritório para recalcular uma fase
     (`Task.list()` a cada gesto). Aqui a consulta é das tarefas DAQUELE projeto,
     e de três colunas.
  2. Falhar aqui NÃO derruba o gesto. Esta escrita é em `projects`, e quem está
     no Fluxo do Projeto tem `can_edit_menu('project_flow')` — não
     necessariamente `can_edit_menu('projects')`. Nesse caso a RLS não alcança a
     linha, o PostgREST devolve zero linhas sem erro, e a fase simplesmente não
     acompanha. Recusar a tarefa por causa disso seria pior: a tarefa já mudou.
  3. "Todas as tarefas concluídas → projeto concluído" (Tasks.jsx:170-179) entra
     no MESMO update, e não numa segunda chamada. No original são duas escritas,
     e uma falha no meio deixa a fase em "Finalizado" com o status por atualizar.
*/
async function syncProjectFromTasks(projectId: string): Promise<void> {
  /*
    A ESCADA DE ETAPAS VEM DO QUADRO desde a migration 0094 — antes era a ordem
    de declaração do enum. É uma consulta a mais por gesto, e ela é o preço de a
    etapa ser configurável: sem a ordem certa, "a etapa mais avançada com tarefa
    aberta" viraria outra coisa, e a fase do projeto passaria a mentir.

    Falhar aqui interrompe o recálculo em vez de calcular com escada vazia: com
    ela vazia, `calculateProjectPhase` não acharia etapa nenhuma e devolveria
    'finished' — gravaria projeto CONCLUÍDO com trabalho em andamento, que é o
    mesmo defeito que a 0079 causou por outro caminho.
  */
  const { data: columns, error: columnsError } = await supabase
    .from('kanban_columns')
    .select('key, display_order')
    .order('display_order', { ascending: true })

  if (columnsError || !columns || columns.length === 0) {
    console.error('[projects] falha ao ler as etapas do quadro:', columnsError)
    return
  }

  const orderedKeys = columns.map((column) => column.key)

  const { data, error } = await supabase
    .from('tasks')
    .select('project_id, phase, status')
    .eq('project_id', projectId)

  if (error) {
    console.error('[projects] falha ao reler as tarefas do projeto:', error)
    return
  }

  const tasks = (data ?? []) as TaskPhaseSource[]
  const patch: { current_phase: ReturnType<typeof calculateProjectPhase>; status?: 'completed' } = {
    current_phase: calculateProjectPhase(projectId, tasks, orderedKeys),
  }
  if (allTasksCompleted(projectId, tasks)) patch.status = 'completed'

  const { error: updateError } = await supabase.from('projects').update(patch).eq('id', projectId)
  if (updateError) {
    console.error('[projects] falha ao atualizar a fase do projeto:', updateError)
  }
}

/* ── Escrita: projetos ─────────────────────────────────────────────────── */

/*
  O QUE O ORIGINAL FAZ AQUI E ESTE MÓDULO NÃO FAZ (Projects.jsx:90-114): projeto
  criado já visível e com cliente dispara a criação automática de uma `Task`
  homônima no kanban. O gatilho não chega a acontecer pela tela — o formulário
  não escreve `visivel_em_projetos`, e a coluna nasce falsa (migration 0032) —,
  então portar o encadeamento significaria escrever código que nenhum gesto
  alcança. Quem levanta `visible_in_list` é a aprovação do contrato, e é lá que a
  criação automática precisa acontecer, numa transação só. Está registrado como
  pendência do módulo 4/5.
*/
export function useCreateProject() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: ProjectInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = projectInputSchema.parse(input)

      const { data, error } = await supabase
        .from('projects')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

/*
  O original faz mais duas coisas neste mesmo gesto (Projects.jsx:123-147):
  quando o nome do projeto muda, ele varre `Contract` e `Task` e reescreve
  `project_name` em cada linha encontrada. As duas cópias deixaram de existir —
  `tasks.project_name` virou join, e `contracts.project_name` é texto digitado no
  formulário do contrato, que não é o nome deste projeto. Renomear aqui já
  aparece renomeado em toda tela que lê o nome pelo join, sem escrita nenhuma.
*/
export function useUpdateProject() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: ProjectInput }) => {
      const parsed = projectInputSchema.parse(input)

      const { data, error } = await supabase
        .from('projects')
        .update(parsed)
        .eq('id', id)
        .select('id')

      if (error) throw error
      /*
        `projects_update_projects_editor` filtra por USING: sem can_edit no menu
        `projects` (nem ser Diretor), nenhuma linha é alcançada e o PostgREST
        devolve zero linhas, SEM erro. Sem esta conferência a tela diria
        "atualizado com sucesso" e nada teria mudado.
      */
      assertRowAffected(
        data,
        'Nenhum projeto foi alterado. É preciso permissão de edição em Projetos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

/*
  Exclusão do projeto. As tarefas vão junto, mas quem as leva é o banco:
  `tasks_project_id_fkey` tem ON DELETE CASCADE (migration 0032), e o mesmo vale
  para o checklist e para as tags.

  No original isso é uma segunda varredura no navegador depois de apagar o
  projeto, e uma falha no meio deixa tarefa apontando para projeto que não existe
  mais.
*/
export function useDeleteProject() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('projects').delete().eq('id', id).select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhum projeto foi excluído. É preciso permissão de edição em Projetos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

type DisplayOrder = { id: string; display_order: number | null }

/*
  O arrastar da lista, que grava `display_order` (Projects.jsx:229-248).

  DUAS DIFERENÇAS EM RELAÇÃO AO ORIGINAL, as mesmas já decididas na lista de
  Contratos (módulo 4), e as duas são sobre não escrever à toa:

  1. Só as linhas que MUDARAM de posição são gravadas. O original manda um update
     por projeto da lista inteira, em `Promise.all`, mesmo para as que ficaram
     onde estavam.
  2. A ordem gravada é a da lista COMPLETA, e não a da filtrada. No original o
     índice sai de `filteredProjects` (linha 232): arrastar com um filtro de
     status ativo reescreve a ordem de todo mundo usando a posição dentro do
     filtro, e os projetos escondidos herdam índices repetidos.
*/
export function useReorderProjects() {
  const queryClient = useQueryClient()

  const applyOrder = (ordered: { id: string }[]) => {
    /* A mesma conta que o `mutationFn` grava: a posição no array VIRA o
       `display_order`. Repetir a regra nos dois lugares é o que faz o palpite
       bater com o que o servidor vai devolver. */
    const positions = new Map(ordered.map((row, index) => [row.id, index]))
    queryClient.setQueryData<ProjectRow[]>(projectKeys.list(), (current) =>
      current?.map((row) => {
        const position = positions.get(row.id)
        return position === undefined ? row : { ...row, display_order: position }
      }),
    )
  }

  const mutation = useMutation({
    mutationFn: async (ordered: DisplayOrder[]) => {
      const changed = ordered
        .map((row, index) => ({ id: row.id, index }))
        .filter(({ index }) => ordered[index].display_order !== index)

      if (changed.length === 0) return 0

      const results = await Promise.all(
        changed.map(({ id, index }) =>
          supabase.from('projects').update({ display_order: index }).eq('id', id).select('id'),
        ),
      )

      const failed = results.find((result) => result.error)
      if (failed?.error) throw failed.error

      assertRowAffected(results[0]?.data, 'A ordem não foi alterada. É preciso permissão de edição em Projetos.')
      return changed.length
    },
    /*
      `onSettled`: a gravação são vários UPDATE em paralelo, um por linha que
      mudou de posição. Falhando no meio, parte já passou — a ordem no banco não
      é nem a antiga nem a nova, e só o servidor sabe qual ficou.
    */
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })

  /*
    A ORDEM MUDA NA MESMA BATIDA DO GESTO, antes de qualquer `await`. Mesmo
    defeito visual dos quadros e mesma correção — o porquê do "antes" está
    escrito em `useMoveNegotiationStage`. A lista é ordenada por
    `display_order` no cliente (`list.ts`), então escrever a posição nova no
    cache já basta.
  */
  return (ordered: DisplayOrder[], options?: MutateOptions<number, Error, DisplayOrder[]>) => {
    void queryClient.cancelQueries({ queryKey: projectKeys.list() })

    const previous = queryClient.getQueryData<ProjectRow[]>(projectKeys.list())
    applyOrder(ordered)

    mutation.mutate(ordered, {
      ...options,
      onError: (error, failed, onMutateResult, context) => {
        if (previous) queryClient.setQueryData(projectKeys.list(), previous)
        options?.onError?.(error, failed, onMutateResult, context)
      },
    })
  }
}

/* ── Escrita: tarefas ────────────────────────────────────────────────────

  AS ESCRITAS DO CARTÃO MUDAM A TELA NA MESMA BATIDA DO GESTO.

  Todas as quatro (mover de coluna, marcar item do checklist, trocar responsável,
  ligar status operacional) mexem numa linha de `tasks` e nada mais. Sem palpite,
  cada uma esperava a ida ao banco para o cartão mudar — e no gesto direto isso
  aparece como atraso: o escritório reportou o checkbox do checklist demorando
  para marcar e desmarcar.

  Este embrulho existe para que o "antes de qualquer `await`" seja escrito uma
  vez só. O porquê do "antes" está em `useMoveNegotiationStage`: `onMutate` do
  React Query não é síncrono, e o palpite tem que estar no cache dentro do
  próprio evento que o usuário disparou.

  O desfazer mora na CHAMADA, e não num estado do hook: cada gesto guarda a sua
  própria lista de antes, então dois cliques seguidos não disputam a mesma
  variável.
*/
function optimisticTaskWrite<TData, TVariables>(
  queryClient: QueryClient,
  mutation: {
    mutate: (variables: TVariables, options?: MutateOptions<TData, Error, TVariables>) => void
  },
  patch: (tasks: TaskRow[], variables: TVariables) => TaskRow[],
) {
  return (variables: TVariables, options?: MutateOptions<TData, Error, TVariables>) => {
    /* Refetch já em voo pousaria DEPOIS e reescreveria o cache com o estado
       antigo. Sem `await`: esperar aqui devolveria o atraso que este trecho
       existe para eliminar. */
    void queryClient.cancelQueries({ queryKey: projectKeys.tasks() })

    /* A lista inteira e cada recorte do quadro filtrado (`useTaskBoard`). As
       outras consultas debaixo de `tasks()` (eventos do cartão) não são listas
       de tarefa e ficam de fora. */
    const previous = [
      ...queryClient.getQueriesData<TaskRow[]>({ queryKey: projectKeys.tasks(), exact: true }),
      ...queryClient.getQueriesData<TaskRow[]>({ queryKey: [...projectKeys.tasks(), 'board'] }),
      /* A ficha da tarefa na janela (`useTaskDetail`) guarda a linha como lista
         de uma, justamente para o mesmo palpite valer para ela. */
      ...queryClient.getQueriesData<TaskRow[]>({ queryKey: [...projectKeys.tasks(), 'detail'] }),
    ]
    for (const [key, data] of previous) {
      if (data) queryClient.setQueryData<TaskRow[]>(key, patch(data, variables))
    }

    mutation.mutate(variables, {
      ...options,
      onError: (error, failed, onMutateResult, context) => {
        for (const [key, data] of previous) if (data) queryClient.setQueryData(key, data)
        options?.onError?.(error, failed, onMutateResult, context)
      },
    })
  }
}

export function useCreateTask() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: TaskInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = taskInputSchema.parse(input)

      const { data, error } = await supabase
        .from('tasks')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('id, project_id')
        .single()

      if (error) throw error
      if (data.project_id) await syncProjectFromTasks(data.project_id)
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: TaskInput }) => {
      const parsed = taskInputSchema.parse(input)

      const { data, error } = await supabase
        .from('tasks')
        .update(parsed)
        .eq('id', id)
        .select('id, project_id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma tarefa foi alterada. É preciso permissão de edição no Fluxo do Projeto.',
      )

      const projectId = data![0].project_id
      if (projectId) await syncProjectFromTasks(projectId)
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, projectId }: { id: string; projectId: string | null }) => {
      const { data, error } = await supabase.from('tasks').delete().eq('id', id).select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma tarefa foi excluída. É preciso permissão de edição no Fluxo do Projeto.',
      )

      if (projectId) await syncProjectFromTasks(projectId)
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

/* ── Os eventos automáticos do diário ──────────────────────────────────── */

/*
  QUATRO GESTOS DO FLUXO DO PROJETO SE ESCREVEM NO DIÁRIO SOZINHOS: mover o
  cartão, trocar o responsável, ligar e desligar a tag operacional. Quem grava é
  `recordDiaryEvent` (src/features/diary/hooks.ts), que chama a função
  `record_project_diary_event` do banco.

  POR QUE AQUI, E NUNCA NO COMPONENTE: na versão nova as quatro chamadas estão
  dentro do JSX do cartão (TaskKanban.jsx:216-232, :385-393, :534-570), e é de lá
  que vêm dois dos defeitos do plano — o evento do arraste é gravado ANTES da
  validação de checklist que pode barrar o movimento (defeito 4: o diário
  registra o que não aconteceu), e cada chamada monta a sua própria chave, todas
  com `Date.now()` (defeito 5). Aqui o evento é passo do MESMO hook que grava, e
  vem sempre DEPOIS do `assertRowAffected`: só é registrado o que o banco
  confirmou ter mudado.

  A PERMISSÃO É A DO FLUXO, e a tela não acrescenta trava nenhuma. A função do
  banco confere `can_edit_menu('project_flow')` por dentro — a mesma permissão de
  quem move o cartão — e não a do diário: uma Arquiteta ativa com permissão de
  Fluxo grava o evento automático sem poder escrever no diário à mão, que é
  exatamente o desenho da migration 0070 e o modo de falha silenciosa que ela
  existe para evitar.

  TAREFA SEM PROJETO NÃO GERA EVENTO: o diário é do projeto, e a função recusaria
  com `project_not_found`. O evento volta `null`, e `null` não é falha — a tela só
  avisa quando `outcome` é `failed`.
*/
type TaskDiaryEvent = RecordedDiaryEvent | null

/*
  A mudança de coluna do kanban — o gesto central da tela.

  Grava a etapa, o andamento, a data de conclusão, a limpeza da tag operacional e
  os itens de checklist que a nova etapa acrescenta. O QUE decidir vive em
  `moveTaskToPhase` (flow.ts), que é função pura; o que está aqui é só a gravação
  e o registro no diário.

  A TAG SAI NO MESMO UPDATE, e isso conserta um estado que a versão nova produz:
  lá são duas escritas (TaskKanban.jsx:217-219 limpa a tag, e só depois vem a
  validação de checklist que pode barrar o movimento), então a tarefa PERDE A TAG
  SEM TER SAÍDO DO LUGAR — o cartão continua na coluna, sem o crachá que dizia
  por que ele estava parado. Numa escrita só, ou as duas coisas acontecem ou
  nenhuma.

  A LIMPEZA É INCONDICIONAL, como lá: a tag diz "parada esperando alguém" e o
  cartão acabou de se mover. Escrever nulo sobre nulo não muda nada.

  MUDAR DE COLUNA NÃO GERA `tag_off`, também como lá (a limpeza do arraste não
  chama `registrarTagDesativada`): o evento da coluna já conta o que aconteceu, e
  dois registros para um gesto só encheriam a linha do tempo.

  DUAS DIFERENÇAS EM RELAÇÃO AO ORIGINAL:

  1. O original manda a LINHA INTEIRA de volta (`{ ...task, ... }`,
     Tasks.jsx:153-161), o que reescreve todas as colunas com o que estava em
     memória — inclusive o que outra pessoa mudou no meio. Aqui vão as quatro
     colunas do gesto.
  2. O checklist da nova etapa é INSERIDO como linha, em vez de o array inteiro
     ser reescrito. `task_checklist_items_task_id_title_key` garante que o mesmo
     item não entre duas vezes; no original quem garante isso é o filtro por
     título no navegador, e só ele.

  A inserção do checklist não derruba o movimento: a tarefa já mudou de etapa, e
  o item que faltou pode ser acrescentado no próximo movimento.
*/
type MoveTaskPhase = {
  move: TaskPhaseMove
  projectId: string | null
}

export function useMoveTaskPhase() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()
  /*
    O texto que vai para o diário precisa do RÓTULO da etapa, e desde a 0094 o
    rótulo mora no quadro do escritório — `PROJECT_PHASE` só conhece as quinze
    embutidas. O texto fica gravado na linha do tempo: escrever a chave crua ali
    seria escrevê-la para sempre.
  */
  const boardQuery = useKanbanBoard('project_flow')
  const phaseLabel = (phase: PhaseKey | null) =>
    phaseLabelIn(boardQuery.data?.columns ?? [], phase)

  const mutation = useMutation({
    mutationFn: async ({
      move,
      projectId,
    }: {
      move: TaskPhaseMove
      projectId: string | null
    }) => {
      const { data, error } = await supabase
        .from('tasks')
        .update({
          phase: move.phase,
          status: move.status,
          completion_date: move.completion_date,
          operational_tag: null,
        })
        .eq('id', move.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A tarefa não foi movida. É preciso permissão de edição no Fluxo do Projeto.',
      )

      /*
        DEPOIS DO `assertRowAffected`, e é o defeito 4 do plano. Na versão nova o
        evento é gravado no começo do `handleDragEnd`, antes da conferência do
        checklist obrigatório — e quando ela barra o movimento o cartão fica onde
        estava com o diário dizendo que ele andou. Aqui só chega a esta linha o
        que o banco já confirmou: a validação roda antes (em `moveTaskToPhase`) e
        a gravação já respondeu.
      */
      let event: TaskDiaryEvent = null
      if (projectId) {
        event = await recordDiaryEvent({
          projectId,
          systemEvent: 'phase_change',
          fromPhase: move.fromPhase,
          toPhase: move.toPhase,
          ...phaseChangeText(move, phaseLabel),
          eventKey: phaseEventKey(projectId, move),
          /* O original não registra responsável no evento de etapa: quem moveu o
             cartão não é necessariamente quem responde pela tarefa. */
          responsibleId: null,
        })
      }

      if (move.newChecklistItems.length > 0 && tenantId) {
        const { error: checklistError } = await supabase.from('task_checklist_items').insert(
          move.newChecklistItems.map((item) => ({
            ...item,
            tenant_id: tenantId,
            task_id: move.id,
          })),
        )
        if (checklistError) {
          console.error('[projects] falha ao criar o checklist da etapa:', checklistError)
        }
      }

      if (projectId) await syncProjectFromTasks(projectId)
      return { id: move.id, event }
    },
    /*
      `onSettled` importa mais aqui do que no Pipeline. Esta mutação tem etapas
      DEPOIS do UPDATE que podem falhar por conta própria — o evento do diário e
      o recálculo da fase. Se uma delas cair, a tarefa JÁ MUDOU de etapa no banco;
      desfazer o palpite e parar por aí deixaria a tela mostrando o cartão na
      coluna velha, que é mentira. Buscar do servidor nos dois desfechos põe a
      tela no que de fato aconteceu.
    */
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
      /* A gaveta do diário pode estar aberta sobre o mesmo projeto — o evento
         que acabou de nascer é uma linha nova na Timeline dela. */
      void queryClient.invalidateQueries({ queryKey: diaryKeys.all })
    },
  })

  /*
    O palpite copia os QUATRO campos que o UPDATE grava, não só a etapa: prazo,
    atraso e crachá de status operacional saem deles, e adivinhar só a coluna
    deixaria o cartão pousar certo com o crachá errado por um instante.

    Aqui o atraso pesava mais do que nas outras escritas: além do UPDATE, esta
    gravação registra o evento do diário, cria o checklist da etapa nova e
    recalcula a fase do projeto. O cartão esperava a fila inteira.
  */
  return optimisticTaskWrite(queryClient, mutation, (tasks, { move }: MoveTaskPhase) =>
    tasks.map((task) =>
      task.id === move.id
        ? {
            ...task,
            phase: move.phase,
            status: move.status,
            completion_date: move.completion_date,
            operational_tag: null,
          }
        : task,
    ),
  )
}

/*
  Marcar e desmarcar item do checklist.

  No original é `novoChecklist[itemIndex] = {...}` seguido da reescrita do array
  inteiro (TaskKanban.jsx:260-270): o item é identificado pela POSIÇÃO, que muda
  quando a lista é reordenada ou um item some, e duas pessoas marcando ao mesmo
  tempo sobrescrevem uma à outra. Aqui é um UPDATE por id.

  `completed_at` acompanha `is_completed` porque o banco cobra os dois juntos em
  item obrigatório (`task_checklist_items_required_completed_needs_date_check`):
  item obrigatório concluído é o que libera a tarefa a avançar, e sem data não há
  como auditar quando a trava caiu.
*/
export function useToggleChecklistItem() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({ id, isCompleted }: { id: string; isCompleted: boolean }) => {
      const { data, error } = await supabase
        .from('task_checklist_items')
        .update({
          is_completed: isCompleted,
          completed_at: isCompleted ? new Date().toISOString() : null,
        })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O item não foi alterado. É preciso permissão de edição no Fluxo do Projeto.',
      )
      /* Não recalcula a fase do projeto: item de checklist não muda etapa nem
         andamento de tarefa. O que ele muda é a contagem de obrigatórios da view
         `project_progress`, que se atualiza sozinha na próxima leitura. */
      return id
    },
    /*
      `onSettled`, e não `onSuccess`: o cache passa a carregar um palpite, e a
      tela tem que terminar no que o banco tem nos dois desfechos.
    */
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })

  /*
    `completed_at` acompanha o palpite pelo mesmo motivo que acompanha a
    gravação: os dois andam juntos, e deixar a data para trás faria o item
    aparecer concluído sem quando durante a ida ao banco.

    O que NÃO é adivinhado é a barra de progresso do projeto: ela vem da view
    `project_progress`, que conta obrigatórios concluídos do lado do servidor.
    Refazer essa conta aqui seria manter uma segunda versão da regra, e a hora
    em que as duas discordassem a tela mostraria um número que não existe. A
    barra continua atualizando na volta da gravação; o checkbox, que é o gesto
    direto, responde na hora.
  */
  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { id, isCompleted }: { id: string; isCompleted: boolean }) =>
      tasks.map((task) =>
        task.checklist.some((item) => item.id === id)
          ? {
              ...task,
              checklist: task.checklist.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      is_completed: isCompleted,
                      completed_at: isCompleted ? new Date().toISOString() : null,
                    }
                  : item,
              ),
            }
          : task,
      ),
  )
}

/*
  EDIÇÃO NO LUGAR, campo a campo — o gesto do detalhe da tarefa, que funciona como
  o cartão do Trello: clica no título, muda, sai; clica na descrição, escreve,
  salva. Sem abrir o formulário inteiro.

  NÃO PASSA PELO `taskInputSchema` de propósito: aquele schema valida o
  formulário COMPLETO e exige todos os campos, e aqui chega um só. As regras que
  importam continuam valendo onde sempre valeram — o banco recusa título em
  branco (`tasks_title_not_blank_check`) e prazo antes do início
  (`tasks_due_date_not_before_start_check`), e as duas têm frase própria.

  Otimista, como o checklist: o título novo aparece no cartão e no detalhe na
  hora, e volta ao anterior se o banco recusar.
*/
export type TaskFieldsPatch = {
  title?: string
  description?: string | null
  /* As DUAS datas, e não só o prazo: o painel passou a mostrar quando a pessoa
     deve começar, não só quando deve entregar. Esta lista é branca de
     propósito, então um campo que não esteja aqui não chega ao banco mesmo que
     a tela mande. */
  start_date?: string | null
  due_date?: string | null
}

export function useUpdateTaskFields() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TaskFieldsPatch }) => {
      const limpo: TaskFieldsPatch = { ...patch }
      if (limpo.title !== undefined) {
        limpo.title = limpo.title.trim()
        if (!limpo.title) throw new WriteError('Dê um título à tarefa.')
      }
      /* Descrição apagada vira nulo, e não string vazia: é o que o formulário
         grava, e as duas formas de "sem descrição" não devem coexistir. */
      if (limpo.description !== undefined) limpo.description = limpo.description?.trim() || null
      if (limpo.start_date !== undefined) limpo.start_date = limpo.start_date || null
      if (limpo.due_date !== undefined) limpo.due_date = limpo.due_date || null

      const { data, error } = await supabase.from('tasks').update(limpo).eq('id', id).select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A tarefa não foi alterada. É preciso permissão de edição no Fluxo do Projeto.',
      )
      return id
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })

  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { id, patch }: { id: string; patch: TaskFieldsPatch }) =>
      tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)),
  )
}

/*
  ADICIONAR UM OBJETIVO ao checklist da tarefa, direto no detalhe.

  O item nasce na ETAPA ATUAL da tarefa (`phase`), e isso não é detalhe: o
  checklist mostrado é o da etapa (`currentChecklist`), então um item sem etapa
  seria gravado e não apareceria em lugar nenhum.

  NASCE NÃO OBRIGATÓRIO. Obrigatório é o item que TRAVA o avanço de etapa
  (`moveTaskToPhase`), e esses vêm dos modelos de checklist da etapa; deixar
  qualquer objetivo digitado no cartão travar o fluxo seria dar a quem escreve um
  poder que hoje só o modelo tem.

  Não é otimista: a linha precisa do id que só o banco dá, e um item fantasma
  sem id não teria como ser marcado ou removido até a volta.
*/
export function useAddChecklistItem() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async ({
      taskId,
      phase,
      title,
      displayOrder,
    }: {
      taskId: string
      phase: string
      title: string
      displayOrder: number
    }) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const titulo = title.trim()
      if (!titulo) throw new WriteError('Escreva o objetivo antes de adicionar.')

      const { error } = await supabase.from('task_checklist_items').insert({
        tenant_id: tenantId,
        task_id: taskId,
        phase,
        title: titulo,
        is_required: false,
        display_order: displayOrder,
      })

      if (error) throw error
      return titulo
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })
}

/*
  REMOVER UM OBJETIVO. Otimista: some da lista na hora e volta se o banco recusar.

  ITEM OBRIGATÓRIO NÃO SE REMOVE POR AQUI, e a recusa é deste hook, não do banco
  (a RLS permite o DELETE a quem edita o fluxo). O motivo: obrigatório é o que
  segura a tarefa na etapa até ser cumprido. Um "x" no cartão que apagasse o
  item seria o jeito mais curto de pular a trava sem cumprir nada — o mesmo que
  marcar concluído sem ter feito, só que sem deixar rastro.
*/
export function useDeleteChecklistItem() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({ id, isRequired }: { id: string; isRequired: boolean }) => {
      if (isRequired) {
        throw new WriteError(
          'Item obrigatório não pode ser removido: ele é o que libera a tarefa para a próxima etapa.',
        )
      }

      const { data, error } = await supabase
        .from('task_checklist_items')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O objetivo não foi removido. É preciso permissão de edição no Fluxo do Projeto.',
      )
      return id
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })

  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { id, isRequired }: { id: string; isRequired: boolean }) =>
      /* O obrigatório nem sai do cache: a recusa vem logo em seguida, e tirar
         para pôr de volta faria o item piscar. */
      isRequired
        ? tasks
        : tasks.map((task) =>
            task.checklist.some((item) => item.id === id)
              ? { ...task, checklist: task.checklist.filter((item) => item.id !== id) }
              : task,
          ),
  )
}

/*
  RESPONSÁVEL E PRAZO DE UM OBJETIVO — os dois botões ao lado de cada item no
  detalhe da tarefa, como no Trello (migration 0098).

  Otimista: o avatar e a data aparecem no item na hora, e voltam ao que eram se o
  banco recusar. Nulo em qualquer dos dois é "remover".

  Não recalcula nada da tarefa. O prazo do objetivo não mexe no prazo da tarefa
  nem na regra de atraso do quadro — ver o cabeçalho da 0098.
*/
export type ChecklistItemPatch = {
  due_date?: string | null
}

export function useUpdateChecklistItem() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: ChecklistItemPatch }) => {
      const { data, error } = await supabase
        .from('task_checklist_items')
        .update(patch)
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O objetivo não foi alterado. É preciso permissão de edição no Fluxo do Projeto.',
      )
      return id
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })

  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { id, patch }: { id: string; patch: ChecklistItemPatch }) =>
      tasks.map((task) =>
        task.checklist.some((item) => item.id === id)
          ? {
              ...task,
              checklist: task.checklist.map((item) =>
                item.id === id ? { ...item, ...patch } : item,
              ),
            }
          : task,
      ),
  )
}

/*
  MARCAR (OU DESMARCAR) A REVISÃO DE UM AMBIENTE — migration 0131.

  O rótulo e a cor são COPIADOS do botão configurado na etapa, e não referenciados:
  renomear o botão em Configurações não reescreve a revisão de março, e apagá-lo
  não apaga revisão nenhuma. Quem explica o porquê é o cabeçalho da 0131.

  `null` DESMARCA, e zera os quatro campos de uma vez — é o que a constraint
  `task_checklist_items_review_mark_needs_label_check` cobra, e é o que evita
  cor órfã ou "revisado por fulano" sem dizer o que ele decidiu.

  MARCAR NÃO CONCLUI O OBJETIVO. `is_completed` não é tocado aqui: a marca diz o
  resultado da revisão, e o check continua sendo a trava de avanço de etapa.
  Ambiente obrigatório marcado como "Reprovado" segue prendendo o cartão, que é
  a decisão tomada com o escritório.

  Otimista como as outras escritas do objetivo: quem marca vê o crachá na hora, e
  a recusa da RLS devolve a lista ao que era.
*/
export function useSetChecklistReviewMark() {
  const queryClient = useQueryClient()
  const { data: collaborator } = useCurrentCollaborator()
  const collaboratorId = collaborator?.id ?? null

  type Entrada = { id: string; mark: { label: string; color: string } | null }

  const patchDe = (mark: Entrada['mark']) =>
    mark
      ? {
          review_mark_label: mark.label,
          review_mark_color: mark.color,
          review_marked_by_id: collaboratorId,
          review_marked_at: new Date().toISOString(),
        }
      : {
          review_mark_label: null,
          review_mark_color: null,
          review_marked_by_id: null,
          review_marked_at: null,
        }

  const mutation = useMutation({
    mutationFn: async ({ id, mark }: Entrada) => {
      const { data, error } = await supabase
        .from('task_checklist_items')
        .update(patchDe(mark))
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A revisão não foi marcada. É preciso permissão de edição no Fluxo do Projeto.',
      )
      return id
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })

  return optimisticTaskWrite(queryClient, mutation, (tasks, { id, mark }: Entrada) =>
    tasks.map((task) =>
      task.checklist.some((item) => item.id === id)
        ? {
            ...task,
            checklist: task.checklist.map((item) =>
              item.id === id ? { ...item, ...patchDe(mark) } : item,
            ),
          }
        : task,
    ),
  )
}

/*
  Os itens do template que a tarefa ainda não tem, criados de uma vez.

  No original isso acontece DENTRO do render (`getTasksByPhase` chama
  `onUpdateTask` enquanto monta a coluna, TaskKanban.jsx:299-301), o que é
  escrita disparada por leitura, a cada montagem do quadro, em todo mundo que
  abre a tela. Aqui é uma mutação explícita, chamada uma vez por tarefa pela tela
  do Fluxo e só por quem pode editar — mesmo desfecho visível (o checklist da
  etapa aparece sozinho), sem gravar no meio da renderização.
*/
export function useSeedTaskChecklist() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async ({
      taskId,
      items,
    }: {
      taskId: string
      items: TaskPhaseMove['newChecklistItems']
    }) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      if (items.length === 0) return 0

      const { error } = await supabase
        .from('task_checklist_items')
        .insert(items.map((item) => ({ ...item, tenant_id: tenantId, task_id: taskId })))

      if (error) throw error
      return items.length
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })
}

/*
  "Alterar Responsável" do menu do cartão (TaskKanban.jsx:446-465). Um UPDATE de
  uma coluna: `responsible_name` era a segunda metade desse gesto no original e
  não existe mais — o nome vem do join.

  O NOME AINDA IMPORTA, mas só para o TEXTO do evento: o do responsável que sai
  vem do embed da própria tarefa (`task.responsible`), o do que entra vem da
  lista de colaboradores da tela. Nenhum dos dois é gravado como coluna; o que a
  entrada do diário guarda é o `responsible_id`, e o nome dela também vem de
  join.
*/
export function useChangeTaskResponsible() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({ task, responsible }: { task: TaskRow; responsible: PersonRef & { avatar_path?: string | null } }) => {
      const previousName = task.responsible?.name ?? null

      const { data, error } = await supabase
        .from('tasks')
        .update({ responsible_id: responsible.id })
        .eq('id', task.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O responsável não foi alterado. É preciso permissão de edição no Fluxo do Projeto.',
      )

      let event: TaskDiaryEvent = null
      if (task.project_id) {
        event = await recordDiaryEvent({
          projectId: task.project_id,
          systemEvent: 'responsible_change',
          ...responsibleChangeText(previousName, responsible.name),
          eventKey: responsibleEventKey(task.project_id, task.id, responsible.id),
          /* Aqui o responsável do evento É o fato: a entrada aponta para quem
             passou a responder pela tarefa. */
          responsibleId: responsible.id,
        })
      }

      return { id: task.id, event }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
      void queryClient.invalidateQueries({ queryKey: diaryKeys.all })
    },
  })

  /*
    O palpite escreve a coluna E o embed. `responsible_id` é o que vai para o
    banco, mas quem o cartão desenha é `responsible.name` — adivinhar só o id
    deixaria o nome antigo na tela até a volta da gravação, que é o mesmo atraso
    com outra cara.
  */
  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { task, responsible }: { task: TaskRow; responsible: PersonRef & { avatar_path?: string | null } }) =>
      tasks.map((candidate) =>
        candidate.id === task.id
          ? {
              ...candidate,
              responsible_id: responsible.id,
              /* A foto entra no palpite também: sem ela o avatar do cartão
                 piscaria as iniciais até a volta da gravação. */
              responsible: { ...responsible, avatar_path: responsible.avatar_path ?? null },
            }
          : candidate,
      ),
  )
}

/*
  O STATUS OPERACIONAL DA TAREFA — o submenu do cartão (TaskKanban.jsx:522-576 da
  versão nova).

  UM UPDATE DE UMA COLUNA, e ele aceita qualquer tag em qualquer fase, como o
  banco (migration 0074). O recorte "Layout e Perspectivas têm as duas, Projeto
  Legal e Projeto Executivo só Em Revisão" é oferta de MENU e vive em
  `operationalTagOptions` (flow.ts) — repeti-lo aqui como validação faria a tela
  recusar o que o banco aceita, e transformaria em erro o dia em que as duas
  listas discordassem.

  QUAL EVENTO NASCE DE QUAL GESTO, como no original:
  - escolher uma tag grava `tag_on` com a tag escolhida;
  - escolher "Sem status" com tag ativa grava `tag_off` com a tag que SAIU — é a
    informação que se perderia depois da escrita, e por isso ela é lida da
    tarefa antes;
  - escolher "Sem status" sem tag ativa não gera evento nenhum. O UPDATE
    acontece do mesmo jeito, como lá, e não muda nada.

  Escolher a tag que já está ativa também grava — e a chave devolve
  `already_recorded`, sem segunda linha na Timeline.
*/
export function useSetTaskOperationalTag() {
  const queryClient = useQueryClient()
  /*
    O rótulo do status vai para o TEXTO da linha do tempo e fica gravado. Desde a
    0097 ele mora em `operational_tags`; o mapa embutido cobre só os dois de
    fábrica, e é o fallback para o histórico de um status já apagado.
  */
  const { data: tags } = useOperationalTags()
  const tagLabel = (key: string) =>
    tags?.find((tag) => tag.key === key)?.label ??
    (OPERATIONAL_TAG as Record<string, string>)[key] ??
    key

  const mutation = useMutation({
    mutationFn: async ({ task, tag }: { task: TaskRow; tag: string | null }) => {
      const previous = task.operational_tag

      const { data, error } = await supabase
        .from('tasks')
        .update({ operational_tag: tag })
        .eq('id', task.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O status operacional não foi alterado. É preciso permissão de edição no Fluxo do Projeto.',
      )

      let event: TaskDiaryEvent = null
      if (task.project_id && (tag ?? previous)) {
        const changed = tag ?? (previous as string)

        event = await recordDiaryEvent({
          projectId: task.project_id,
          systemEvent: tag ? 'tag_on' : 'tag_off',
          operationalTag: changed,
          ...tagEventText(task.title, tagLabel(changed), tag !== null),
          eventKey: tagEventKey(task.project_id, task.id, changed, tag !== null),
          responsibleId: null,
        })
      }

      return { id: task.id, event }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
      void queryClient.invalidateQueries({ queryKey: diaryKeys.all })
    },
  })

  /* O crachá suprime o prazo e a borda de atraso do cartão, então este palpite
     muda três coisas na tela de uma vez — e é justamente por isso que ele não
     pode esperar a volta do banco. */
  return optimisticTaskWrite(
    queryClient,
    mutation,
    (tasks, { task, tag }: { task: TaskRow; tag: string | null }) =>
      tasks.map((candidate) =>
        candidate.id === task.id ? { ...candidate, operational_tag: tag } : candidate,
      ),
  )
}

/* ── Ambientes do projeto (0100) ───────────────────────────────────────── */

/*
  TODOS OS AMBIENTES DO ESCRITÓRIO, numa consulta: o Fluxo do Projeto precisa dos
  de cada projeto com tarefa no quadro, e o formulário de projeto recorta os do
  projeto aberto. São poucas linhas por projeto.
*/
export function useProjectRooms() {
  return useQuery({
    queryKey: projectKeys.rooms(),
    queryFn: async (): Promise<ProjectRoomRef[]> => {
      const { data, error } = await supabase
        .from('project_rooms')
        .select('id, project_id, name, display_order')
        .order('display_order', { ascending: true })

      if (error) throw error
      return data ?? []
    },
  })
}

/*
  GRAVAR OS AMBIENTES DE UM PROJETO a partir do que o formulário deixou: exclui
  os que saíram, renomeia e reordena os que ficaram, cria os novos.

  EXCLUIR PRIMEIRO, e é o que evita a recusa por nome repetido quando alguém
  apaga "Quarto" e cria outro "Quarto" no mesmo gesto.

  Renomear leva junto os objetivos das tarefas (gatilho da 0100), e excluir os
  tira — por isso o formulário avisa antes de remover.
*/
export function useSaveProjectRooms() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async ({
      projectId,
      drafts,
      previous,
    }: {
      projectId: string
      drafts: RoomDraft[]
      previous: ProjectRoomRef[]
    }) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const recusa = projectRoomsError(drafts)
      if (recusa) throw new WriteError(recusa)

      const limpos = drafts
        .map((draft) => ({ ...draft, name: draft.name.trim() }))
        .filter((draft) => draft.name !== '')
      const mantidos = new Set(limpos.flatMap((draft) => (draft.id ? [draft.id] : [])))
      const removidos = previous.filter((room) => !mantidos.has(room.id)).map((room) => room.id)
      const semPermissao = 'Os ambientes não foram salvos. É preciso permissão de edição em Projetos.'

      if (removidos.length > 0) {
        const { data, error } = await supabase
          .from('project_rooms')
          .delete()
          .in('id', removidos)
          .select('id')
        if (error) throw error
        assertRowAffected(data, semPermissao)
      }

      for (const [index, draft] of limpos.entries()) {
        const ordem = index + 1
        if (draft.id) {
          const antes = previous.find((room) => room.id === draft.id)
          if (antes && antes.name === draft.name && antes.display_order === ordem) continue
          const { data, error } = await supabase
            .from('project_rooms')
            .update({ name: draft.name, display_order: ordem })
            .eq('id', draft.id)
            .select('id')
          if (error) throw error
          assertRowAffected(data, semPermissao)
        } else {
          const { error } = await supabase.from('project_rooms').insert({
            tenant_id: tenantId,
            project_id: projectId,
            name: draft.name,
            display_order: ordem,
          })
          if (error) throw error
        }
      }
    },
    onSettled: () => {
      /* Ambientes e tarefas: renomear e excluir mudam os objetivos dos cartões. */
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

/*
  LIGA OU DESLIGA UM RESPONSÁVEL DO OBJETIVO (migration 0103).

  Um por clique, e não a lista inteira a cada gesto: é o que o menu do cartão faz
  (marcar e desmarcar nomes), e é o que deixa duas pessoas mexerem no mesmo
  objetivo sem uma apagar a escolha da outra.

  Sem UPDATE no banco — a policy não tem —, então trocar é tirar um e pôr outro.
*/
export function useToggleChecklistItemAssignee() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: async ({
      item,
      collaboratorId,
      assign,
    }: {
      item: TaskChecklistItem
      collaboratorId: string
      assign: boolean
    }) => {
      if (assign) {
        const { error } = await supabase.from('task_checklist_item_assignees').insert({
          tenant_id: item.tenant_id,
          item_id: item.id,
          collaborator_id: collaboratorId,
        })
        if (error) throw error
        return item.id
      }

      const { data, error } = await supabase
        .from('task_checklist_item_assignees')
        .delete()
        .eq('item_id', item.id)
        .eq('collaborator_id', collaboratorId)
        .select('item_id')

      if (error) throw error
      assertRowAffected(
        data,
        'O responsável não foi removido. É preciso permissão de edição no Fluxo do Projeto.',
      )
      return item.id
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.tasks() })
    },
  })

  return optimisticTaskWrite(
    queryClient,
    mutation,
    (
      tasks,
      {
        item,
        collaboratorId,
        assign,
      }: { item: TaskChecklistItem; collaboratorId: string; assign: boolean },
    ) =>
      tasks.map((task) => ({
        ...task,
        checklist: task.checklist.map((candidate) =>
          candidate.id === item.id
            ? {
                ...candidate,
                assignees: assign
                  ? [...(candidate.assignees ?? []), { collaborator_id: collaboratorId }]
                  : (candidate.assignees ?? []).filter(
                      (assignee) => assignee.collaborator_id !== collaboratorId,
                    ),
              }
            : candidate,
        ),
      })),
  )
}

/*
  O HISTÓRICO DO CARTÃO (migration 0104).

  Lia o Diário do Projeto e encontrava três fatos — etapa, responsável e status.
  Agora lê `task_events`, que o BANCO escreve por gatilho a cada mudança: criação,
  título, descrição, prazos, objetivos concluídos e reabertos, responsáveis do
  objetivo. Três consequências que a tela ganhou de graça:

  - tarefa SEM projeto tem histórico (o diário é do projeto, e ela não tinha);
  - o que for gravado por outro caminho também aparece;
  - o autor vem do JWT, não do que a tela mandou junto.

  O Diário do Projeto continua existindo e continua sendo do PROJETO: lá a
  mudança de etapa aparece na linha do tempo da obra, aqui no cartão.
*/
export type TaskEventRow = {
  id: string
  kind: string
  details: Record<string, unknown> | null
  created_at: string
  actor_name: string | null
  actor: { id: string; name: string; avatar_path: string | null } | null
}

export function useTaskEvents(taskId: string | null) {
  return useQuery({
    /* DENTRO da chave das tarefas, e é isso que mantém o histórico vivo: toda
       gravação do cartão invalida `projectKeys.tasks()`, e esta consulta vem
       junto por prefixo. Sob a chave do Diário — onde ela nasceu — a lista só
       se atualizava ao reabrir o cartão. */
    queryKey: [...projectKeys.tasks(), 'events', taskId] as const,
    enabled: Boolean(taskId),
    queryFn: async (): Promise<TaskEventRow[]> => {
      const { data, error } = await supabase
        .from('task_events')
        .select(
          'id, kind, details, created_at, actor_name, actor:collaborators!task_events_actor_fkey(id, name, avatar_path)',
        )
        .eq('task_id', taskId as string)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw error
      return (data ?? []) as unknown as TaskEventRow[]
    },
    /* Cada gesto no cartão gera evento novo; o feed tem de relê-lo ao abrir. */
    staleTime: 0,
  })
}

/* ── Janela de detalhe (prototypes/janelas.html) ───────────────────────── */

/*
  A FICHA DO PROJETO lê UM projeto, com o que ela desenha: os dois
  responsáveis, o cliente, o contrato vinculado com o que a linha dele mostra
  (tipo, parcelamento, valor, status) e o progresso da view `project_progress`.

  As chaves ficam DENTRO de `projectKeys.all`: toda escrita do módulo já
  invalida esse prefixo, então editar o projeto por cima da ficha atualiza a
  ficha. Leitura sem `visible_in_list`: a ficha abre o projeto que alguém
  apontou, inclusive o que a lista ainda não mostra.
*/
export type ProjectContractRef = {
  id: string
  contract_number: string
  contract_type: string
  installment_count: number | null
  total_value: number
  status: string
  installments_generated: boolean
}

export type ProjectDetail = Omit<ProjectRow, 'contract' | 'client'> & {
  contract: ProjectContractRef | null
  client: (PersonRef & { client_type: string | null; phone: string }) | null
  progress: ProjectProgress | null
}

const PROJECT_DETAIL_SELECT = `
  *,
  client:clients!projects_client_id_fkey(id, name, client_type, phone),
  commercial_responsible:collaborators!projects_commercial_responsible_id_fkey(id, name),
  operational_responsible:collaborators!projects_operational_responsible_id_fkey(id, name),
  contract:contracts!projects_contract_id_fkey(id, contract_number, contract_type, installment_count, total_value, status, installments_generated)
`

export function useProjectDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.all, 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<ProjectDetail | null> => {
      const [projectResult, progressResult] = await Promise.all([
        supabase.from('projects').select(PROJECT_DETAIL_SELECT).eq('id', id!).maybeSingle(),
        supabase
          .from('project_progress')
          .select(
            'project_id, progress_percent, phase_percent, tasks_total, tasks_completed, required_items_total, required_items_completed',
          )
          .eq('project_id', id!)
          .maybeSingle(),
      ])
      if (projectResult.error) throw projectResult.error
      if (progressResult.error) throw progressResult.error
      if (!projectResult.data) return null
      return {
        ...(projectResult.data as unknown as ProjectDetail),
        progress: progressResult.data ?? null,
      }
    },
  })
}

/*
  Os projetos com o que a LINHA de projeto de uma ficha mostra (fase,
  progresso, responsável operacional, status) — por id ou por cliente. A ficha
  da parcela pede um; a do cliente, todos os dele. O nome do cliente é o filtro
  Cliente das listas de projeto nas janelas (prototypes/janelas-filtro-v2.html).
*/
export type ProjectRowSummary = {
  id: string
  name: string
  status: string
  current_phase: string
  client_id: string | null
  client: PersonRef | null
  operational_responsible: PersonRef | null
  progress_percent: number
}

async function readProjectSummaries(filter: {
  ids?: string[]
  clientId?: string
  contractId?: string
  responsibleId?: string
}): Promise<ProjectRowSummary[]> {
  let query = supabase
    .from('projects')
    .select(
      'id, name, status, current_phase, client_id, client:clients!projects_client_id_fkey(id, name), operational_responsible:collaborators!projects_operational_responsible_id_fkey(id, name)',
    )
  if (filter.ids) query = query.in('id', filter.ids)
  if (filter.clientId) query = query.eq('client_id', filter.clientId)
  if (filter.contractId) query = query.eq('contract_id', filter.contractId)
  if (filter.responsibleId) {
    /* O id vem da URL da janela e entra num `or` montado em texto: só uuid passa. */
    if (!/^[0-9a-f-]{36}$/i.test(filter.responsibleId)) return []
    query = query.or(
      `commercial_responsible_id.eq.${filter.responsibleId},operational_responsible_id.eq.${filter.responsibleId}`,
    )
  }
  const { data, error } = await query.order('created_at', { ascending: false }).limit(LIST_LIMIT)
  if (error) throw error
  const rows = (data ?? []) as unknown as Omit<ProjectRowSummary, 'progress_percent'>[]
  if (rows.length === 0) return []
  const progress = await supabase
    .from('project_progress')
    .select('project_id, progress_percent')
    .in(
      'project_id',
      rows.map((row) => row.id),
    )
  if (progress.error) throw progress.error
  const byId = new Map((progress.data ?? []).map((row) => [row.project_id, row.progress_percent ?? 0]))
  return rows.map((row) => ({ ...row, progress_percent: byId.get(row.id) ?? 0 }))
}

export function useProjectSummary(id: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.all, 'summary', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<ProjectRowSummary | null> => (await readProjectSummaries({ ids: [id!] }))[0] ?? null,
  })
}

export function useClientProjectSummaries(clientId: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.all, 'by-client', clientId] as const,
    enabled: Boolean(clientId),
    queryFn: () => readProjectSummaries({ clientId: clientId! }),
  })
}

/* O projeto que aponta para o contrato: a ligação é `projects.contract_id`
   (MÓDULO 5), e o contrato não sabe dele. Pode não haver nenhum (proposta
   ainda não aprovada). */
export function useContractProjectSummaries(contractId: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.all, 'by-contract', contractId] as const,
    enabled: Boolean(contractId),
    queryFn: () => readProjectSummaries({ contractId: contractId! }),
  })
}

/* Os projetos em que a pessoa é responsável (comercial ou operacional): a
   ficha do colaborador os lista. */
export function useCollaboratorProjectSummaries(collaboratorId: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.all, 'by-responsible', collaboratorId] as const,
    enabled: Boolean(collaboratorId),
    queryFn: () => readProjectSummaries({ responsibleId: collaboratorId! }),
  })
}

/*
  As tarefas do Fluxo de UM projeto, por início e prazo, com o responsável e a
  prioridade (o filtro e a ordem por prioridade da lista na ficha). A ficha do
  projeto só lista; abrir a tarefa é outro nível.
*/
export type ProjectTaskRow = {
  id: string
  title: string
  phase: string
  status: string
  priority: string | null
  due_date: string | null
  start_date: string | null
  responsible: PersonRef | null
}

export function useProjectTasks(projectId: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.tasks(), 'by-project', projectId] as const,
    enabled: Boolean(projectId),
    queryFn: async (): Promise<ProjectTaskRow[]> => {
      const { data, error } = await supabase
        .from('tasks')
        .select(
          'id, title, phase, status, priority, due_date, start_date, responsible:collaborators!tasks_responsible_id_fkey(id, name)',
        )
        .eq('project_id', projectId!)
        .order('start_date', { ascending: true, nullsFirst: false })
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true })
        .limit(LIST_LIMIT)
      if (error) throw error
      return (data ?? []) as unknown as ProjectTaskRow[]
    },
  })
}

/* Uma tarefa, só o que o cabeçalho da ficha provisória mostra. */
export type TaskSummary = {
  id: string
  title: string
  phase: string
  status: string
  project: PersonRef | null
}

export function useTaskSummary(id: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.tasks(), 'summary', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<TaskSummary | null> => {
      const { data, error } = await supabase
        .from('tasks')
        .select('id, title, phase, status, project:projects!tasks_project_id_fkey(id, name)')
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return (data ?? null) as unknown as TaskSummary | null
    },
  })
}


/*
  A TAREFA INTEIRA PARA A FICHA DA JANELA (o cartão do antigo TaskDetailDialog).

  Guardada como LISTA DE UMA linha, debaixo de `projectKeys.tasks()`: assim o
  palpite otimista de cada escrita do cartão (`optimisticTaskWrite`) a alcança
  com o mesmo `patch` das listas, e o check do objetivo marca na hora também
  aqui. Toda escrita que invalida `tasks()` relê esta junto.
*/
export function useTaskDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...projectKeys.tasks(), 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<TaskRow[]> => {
      const { data, error } = await supabase
        .from('tasks')
        .select(TASKS_SELECT)
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return data ? [data as unknown as TaskRow] : []
    },
    select: (rows) => rows[0] ?? null,
  })
}

/*
  QUAL PROJETO NASCEU DE CADA CONTRATO, para a lista de Contratos ligar o nome
  do projeto à ficha dele. O contrato não sabe do projeto (`projects.contract_id`
  é quem aponta), e `project_name` do contrato é só o texto digitado.
*/
export function useProjectIdByContract() {
  return useQuery({
    queryKey: [...projectKeys.all, 'id-by-contract'] as const,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, contract_id')
        .not('contract_id', 'is', null)
      if (error) throw error
      return new Map((data ?? []).map((row) => [row.contract_id as string, row.id as string]))
    },
  })
}
