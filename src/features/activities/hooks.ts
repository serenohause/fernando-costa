import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAllPages, mergeById } from '@/lib/fetch-all'
import { accentInsensitivePattern } from '@/lib/search-pattern'
import type { PriorityLevel } from '@/lib/enums'
import { instantRangeOf, rangeOf, todayLocal, type DateRange } from '@/lib/period'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { useCurrentCollaborator, useMenuPermissions } from '@/features/auth/hooks'
import { activityInputSchema } from './schemas'
import {
  includesDeleted,
  lateCutDay,
  lateCutEndIso,
  rowInAtvRecorte,
  serializeAtvRecorte,
  type AtvRecorteDef,
} from './recortes'
import { applyStatus, completePatch, softDeletePatch, startPatch } from './execution'
import type { Activity, ActivityInput, ActivityRow } from './types'

export const activityKeys = {
  all: ['activities'] as const,
  list: () => [...activityKeys.all, 'list'] as const,
  mine: (collaboratorId: string | undefined) =>
    [...activityKeys.all, 'mine', collaboratorId] as const,
  completed: () => [...activityKeys.all, 'completed'] as const,
}

/* `Atividade.list('-prazo_termino')` é como o original carrega as telas. */
const LIST_LIMIT = 500

const ACTIVITIES_ERROR_MESSAGES: DatabaseErrorMessages = {
  activities_tenant_id_collaborator_id_execution_order_key:
    'Duas atividades desta pessoa ficaram na mesma posição da fila. Recarregue a tela e reordene de novo — provavelmente alguém reordenou ao mesmo tempo.',
  /*
    `activities_tenant_id_collaborator_id_execution_order_key`. A fila é POR
    PESSOA (migration 0037, item 4), e duas atividades do mesmo responsável não
    ocupam a mesma posição. No original nada impede isso, e a lista passa a
    depender do critério de desempate.
  */
  '23505': 'Duas atividades do mesmo responsável ficaram na mesma posição da fila.',
  '23503': 'O responsável, o coordenador, o projeto ou o cliente não existe mais neste escritório.',
  '23502': 'Falta um campo obrigatório: descrição, responsável e os dois prazos.',
  /*
    Os checks da migration 0037. `activityInputSchema` e `execution.ts` normalizam
    antes de gravar, então chegar aqui significa gravação vinda de outro caminho
    — a frase existe para não virar nome de constraint na tela.
  */
  '23514':
    'A atividade está num estado que o sistema não aceita. Confira os prazos, o andamento e a data de conclusão.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, ACTIVITIES_ERROR_MESSAGES)
}

function useCurrentIds() {
  const { data } = useCurrentCollaborator()
  return { tenantId: data?.tenant_id, collaboratorId: data?.id }
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  DE QUEM É O NÚMERO QUE A TELA ESTÁ MOSTRANDO — o escopo de leitura de quem
  está olhando, do lado do cliente.

  Espelho do predicado de SELECT de `activities_select_own_or_activities_viewer`
  (migration 0059, que substituiu o da 0038): quem tem can_view OU can_edit no
  menu `activities` lê todas as atividades do escritório; quem não tem nenhum
  dos dois lê só as próprias e as de quem coordena. O atalho de Diretor está
  embutido nos dois lados — no banco pelos helpers `can_view_menu` e
  `can_edit_menu` (0019/0059), aqui pelo `isDirector` de `useMenuPermissions`.

  ISTO NÃO AUTORIZA NADA: quando a lista chega aqui, a RLS já recortou. Serve
  para a tela poder dizer de quem é o número — ver o rótulo condicional dos
  cartões do Painel Executivo. Fica num lugar só de propósito: duas telas
  perguntando a mesma coisa de jeitos diferentes é como o rótulo volta a mentir
  quando a policy mudar de novo.

  Enquanto as permissões carregam, os dois vêm falsos e o escopo aparece como
  pessoal — a mesma janela em que `useMenuPermissions` já esconde os botões de
  quem edita. Não custa requisição nova: a chave é a que o AppLayout já usou
  para montar a barra lateral.
*/
export function useActivityReadScope() {
  const { canView, canEdit, isLoading, isError } = useMenuPermissions('activities')
  return { readsAllActivities: canView || canEdit, isLoading, isError }
}

/*
  UMA consulta traz a lista com os quatro nomes que as telas mostram.

  Os quatro `*_name` do base44 saíram do schema (migration 0037, item 1) e voltam
  como embed; o nome do relacionamento é o da CONSTRAINT porque as FK são
  compostas e porque DOIS embeds saem de `collaborators`.

  O RECORTE POR PESSOA NÃO ESTÁ AQUI, e é de propósito. Este é o único módulo do
  sistema em que a leitura não é larga: `activities_select_own_or_activities_viewer`
  (migration 0059) devolve todas as atividades do escritório a quem tem can_view
  OU can_edit no menu `activities` — Diretor incluído pelo atalho da 0019 — e SÓ
  as próprias (ou as de quem a pessoa coordena) para os demais. No original esse
  recorte é filtro de navegador (MinhasAtividades.jsx:58), que nada impede de
  contornar chamando a entidade direto.

  `deleted_at is null` É filtro de consulta, e não de policy: a atividade
  excluída continua legível porque quem administra precisa poder recuperá-la
  (migration 0037). Quem a esconde da listagem é este `.is()` — e o índice
  parcial `activities_tenant_id_end_date_idx` é exatamente este recorte.
*/
const ACTIVITIES_SELECT = `
  *,
  collaborator:collaborators!activities_collaborator_id_fkey(id, name),
  coordinator:collaborators!activities_coordinator_id_fkey(id, name),
  project:projects!activities_project_id_fkey(id, name),
  client:clients!activities_client_id_fkey(id, name)
`

export function useActivities(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: activityKeys.list(),
    enabled: options.enabled ?? true,
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select(ACTIVITIES_SELECT)
        .is('deleted_at', null)
        .order('end_date', { ascending: false })
        .limit(LIST_LIMIT)

      if (error) throw error
      return (data ?? []) as unknown as ActivityRow[]
    },
  })
}

/*
  UMA atividade, para a ficha dela (janela de detalhe). Sem o filtro de
  `deleted_at`: o Relatório de Produtividade lista a excluída, e a linha de lá
  precisa abrir — a ficha diz que ela foi excluída. Quem não pode ler a linha
  (RLS da 0059) recebe nulo, e a janela mostra o erro de leitura.
*/
export function useActivityDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...activityKeys.all, 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<ActivityRow | null> => {
      const { data, error } = await supabase
        .from('activities')
        .select(ACTIVITIES_SELECT)
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return (data ?? null) as unknown as ActivityRow | null
    },
  })
}

/*
  AS LINHAS DE UM RECORTE DE ATIVIDADES (janela de detalhe,
  `recorte:atividades.…`). O banco faz o recorte grosso (status, pessoa,
  projeto, prioridade e as datas), e a regra fina de `recortes.ts` passa por
  cima do que voltou — é ela que decide atraso e "dia local" da conclusão,
  exatamente como os cartões que abrem o recorte contam. Vem inteira, em
  páginas.
*/
export function useActivityRecorteRows(def: AtvRecorteDef | null, today: string) {
  return useQuery({
    queryKey: [...activityKeys.all, 'recorte', def ? serializeAtvRecorte(def) : null, today] as const,
    enabled: Boolean(def),
    queryFn: async (): Promise<ActivityRow[]> => {
      const d = def!
      const range = rangeOf(d.period, today)
      const rows = await fetchAllPages<ActivityRow>((from, to) => {
        let query = supabase.from('activities').select(ACTIVITIES_SELECT)
        if (!includesDeleted(d)) query = query.is('deleted_at', null)
        if (d.collaboratorId) query = query.eq('collaborator_id', d.collaboratorId)
        if (d.projectId) query = query.eq('project_id', d.projectId)
        if (d.priority) query = query.eq('priority', d.priority)
        switch (d.kind) {
          case 'abertas':
            query = query.in('status', ['not_started', 'in_progress'])
            break
          case 'nao-iniciadas':
            query = query.eq('status', 'not_started')
            break
          case 'andamento':
            query = query.eq('status', 'in_progress')
            break
          case 'atrasadas':
            if (d.period.k === 'all') {
              query = query.in('status', ['not_started', 'in_progress']).lt('end_date', today)
            } else {
              /* No fim do período: o mesmo WHERE do ladrilho do Painel
                 Executivo (`useActivityCounts`). */
              const cut = lateCutDay(d.period, today)
              query = query
                .or(`status.neq.completed,completed_at.gt."${lateCutEndIso(cut)}"`)
                .lt('end_date', cut)
            }
            break
          case 'prazo':
            if (range) query = query.gte('end_date', range.from).lte('end_date', range.to)
            break
          default: {
            query = query.eq('status', 'completed')
            if (range) {
              const { gte, lt } = instantRangeOf(range)
              query = query.gte('completed_at', gte).lt('completed_at', lt)
            }
          }
        }
        return query
          .order('end_date', { ascending: true })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>
      })
      return rows.filter((row) => rowInAtvRecorte(row, d, today))
    },
  })
}

/*
  A TELA DE ATIVIDADES DEPOIS DO PADRÃO DE FILTRO (prototypes/filtros.html).

  O QUE VAI PARA O BANCO: o escopo ("Ver atividades de todos" desligado = as
  minhas e as que eu coordeno), o período por PRAZO (`end_date`), a busca
  (título ou projeto, sem acento) e os campos de Filtros (Responsável, Projeto,
  Prioridade). Antes a tela baixava as 500 atividades de prazo mais distante e
  peneirava tudo em memória — com o escritório crescendo, as de prazo mais
  próximo, que são as que importam, eram justamente as que sobravam fora.

  O STATUS SE DIVIDE EM DOIS, e é por volume:

  - ABERTAS (não iniciadas + em andamento) vêm COMPLETAS para o recorte, em
    páginas. Delas saem os chips Abertas / Não iniciadas / Em andamento /
    Atrasadas e o aviso de atrasadas — contagens que respeitam busca, período e
    Filtros, e não o próprio chip (decisão do protótipo).
  - CONCLUÍDAS só crescem com o tempo. O chip conta no banco (`head: true`, a
    contagem viaja no cabeçalho, nenhuma linha desce) e a lista delas só é lida
    quando o chip Concluídas está escolhido.

  A busca é a de src/lib/search-pattern.ts: duas leituras (título batendo, ou
  projeto batendo com `!inner` no embed), juntas sem repetir.
*/
export type ActivityListFilters = {
  range: { from: string; to: string } | null
  search: string
  /* Desligado "Ver atividades de todos": o id de quem está logado. */
  scopeTo: string | null
  collaboratorId: string
  projectId: string
  priority: PriorityLevel | ''
}

const activitiesSelect = (inner: boolean) => `
  *,
  collaborator:collaborators!activities_collaborator_id_fkey(id, name),
  coordinator:collaborators!activities_coordinator_id_fkey(id, name),
  project:projects!activities_project_id_fkey${inner ? '!inner' : ''}(id, name),
  client:clients!activities_client_id_fkey(id, name)
`

/* O mesmo recorte nas três leituras: lista aberta, lista concluída, contagem. */
function applyActivityFilters<Q extends ActivityQuery<Q>>(query: Q, filters: ActivityListFilters): Q {
  let q = query.is('deleted_at', null)
  if (filters.range) q = q.gte('end_date', filters.range.from).lte('end_date', filters.range.to)
  if (filters.scopeTo) q = q.or(`collaborator_id.eq.${filters.scopeTo},coordinator_id.eq.${filters.scopeTo}`)
  if (filters.collaboratorId) q = q.eq('collaborator_id', filters.collaboratorId)
  if (filters.projectId) q = q.eq('project_id', filters.projectId)
  if (filters.priority) q = q.eq('priority', filters.priority)
  return q
}

type ActivityQuery<Q> = {
  is(column: string, value: null): Q
  gte(column: string, value: string): Q
  lte(column: string, value: string): Q
  or(filters: string): Q
  eq(column: string, value: string): Q
}

async function readActivities(
  filters: ActivityListFilters,
  completed: boolean,
): Promise<ActivityRow[]> {
  const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
  const read = (by: 'title' | 'project' | null) =>
    fetchAllPages<ActivityRow>((from, to) => {
      let query = applyActivityFilters(
        supabase.from('activities').select(activitiesSelect(by === 'project')),
        filters,
      )
      query = completed ? query.eq('status', 'completed') : query.neq('status', 'completed')
      if (by === 'title') query = query.filter('description', 'imatch', pattern)
      if (by === 'project') query = query.filter('project.name', 'imatch', pattern)
      return query
        .order(completed ? 'completed_at' : 'end_date', { ascending: !completed })
        .order('id')
        .range(from, to) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>
    })
  if (!pattern) return read(null)
  const [byTitle, byProject] = await Promise.all([read('title'), read('project')])
  return mergeById(byTitle, byProject)
}

export function useOpenActivityList(filters: ActivityListFilters, enabled = true) {
  return useQuery({
    queryKey: [...activityKeys.all, 'filtered', 'open', filters] as const,
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => readActivities(filters, false),
  })
}

export function useCompletedActivityList(filters: ActivityListFilters, enabled: boolean) {
  return useQuery({
    queryKey: [...activityKeys.all, 'filtered', 'completed', filters] as const,
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => readActivities(filters, true),
  })
}

export function useCompletedActivityCount(filters: ActivityListFilters, enabled = true) {
  return useQuery({
    queryKey: [...activityKeys.all, 'filtered', 'completed-count', filters] as const,
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<number> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
      const count = async (by: 'title' | 'project' | null) => {
        let query = applyActivityFilters(
          supabase
            .from('activities')
            .select(by === 'project' ? 'id, project:projects!activities_project_id_fkey!inner(id)' : 'id', {
              count: 'exact',
              head: true,
            }),
          filters,
        ).eq('status', 'completed')
        if (by === 'title') query = query.filter('description', 'imatch', pattern)
        if (by === 'project') query = query.filter('project.name', 'imatch', pattern)
        const { count: n, error } = await query
        if (error) throw error
        return n ?? 0
      }
      if (!pattern) return count(null)
      /* Título E projeto batendo ao mesmo tempo contaria duas vezes: a soma
         desconta a interseção, que é a terceira contagem. */
      const both = async () => {
        let query = applyActivityFilters(
          supabase
            .from('activities')
            .select('id, project:projects!activities_project_id_fkey!inner(id)', { count: 'exact', head: true }),
          filters,
        )
          .eq('status', 'completed')
          .filter('description', 'imatch', pattern)
          .filter('project.name', 'imatch', pattern)
        const { count: n, error } = await query
        if (error) throw error
        return n ?? 0
      }
      const [a, b, ab] = await Promise.all([count('title'), count('project'), both()])
      return a + b - ab
    },
  })
}

/*
  O "DE M" DA LINHA DE CONTAGEM DE ATIVIDADES (prototypes/contagens.html): o
  recorte do chip no mesmo período e no mesmo escopo, SEM busca e sem Filtros —
  quem chama manda o recorte já sem eles. `head: true`: só a contagem. Mesma
  tabela, mesma RLS e o mesmo `applyActivityFilters` da lista; só sai quando a
  busca ou os Filtros estreitam.

  Atrasada é a regra de `isOverdue` (list.ts): não concluída, prazo antes de
  hoje.
*/
export type ActivityCountKind = 'open' | 'not_started' | 'in_progress' | 'overdue' | 'completed'

export function useActivityCount(
  filters: ActivityListFilters,
  kind: ActivityCountKind,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...activityKeys.all, 'filtered', 'count', kind, filters] as const,
    enabled,
    queryFn: async (): Promise<number> => {
      let query = applyActivityFilters(
        supabase.from('activities').select('id', { count: 'exact', head: true }),
        filters,
      )
      if (kind === 'completed') query = query.eq('status', 'completed')
      else if (kind === 'open') query = query.neq('status', 'completed')
      else if (kind === 'overdue') query = query.neq('status', 'completed').lt('end_date', todayLocal())
      else query = query.eq('status', kind)
      const { count, error } = await query
      if (error) throw error
      return count ?? 0
    },
  })
}

/*
  O "DE M" DO RELATÓRIO DE PRODUTIVIDADE: as concluídas com execução registrada
  no período, sem busca e sem Filtros — o recorte de `useCompletedActivities`,
  contado com `head: true`.
*/
export function useCompletedActivitiesCount(range: DateRange | null, enabled: boolean) {
  return useQuery({
    queryKey: [...activityKeys.completed(), 'count', range] as const,
    enabled,
    queryFn: async (): Promise<number> => {
      let query = supabase
        .from('activities')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'completed')
        .not('started_at', 'is', null)
        .not('completed_at', 'is', null)
      if (range) {
        const bounds = instantRangeOf(range)
        query = query.gte('completed_at', bounds.gte).lt('completed_at', bounds.lt)
      }
      const { count, error } = await query
      if (error) throw error
      return count ?? 0
    },
  })
}

/*
  As atividades de QUEM ESTÁ LOGADO — a tela "Minhas Atividades".

  Existe separada de `useActivities` por um motivo que vale escrever, porque as
  duas parecem a mesma consulta com um filtro a mais e não são.

  A policy do banco já recorta por pessoa para quem não tem can_view nem
  can_edit no menu `activities` (migration 0059). Para quem tem qualquer um dos
  dois — Diretor, Coordenador, Administrativo — ela devolve o escritório
  inteiro, e aí "Minhas Atividades" mostraria as de todo mundo, KPIs incluídos.

  Este `.eq('collaborator_id', …)` não é filtro de segurança duplicado: é o
  PROPÓSITO da tela. Segurança é o que a policy faz e o cliente não pode
  afrouxar; "minhas" é o recorte que a tela promete no próprio nome. Reproduzir
  o primeiro no navegador seria redundância perigosa; omitir o segundo é a tela
  mentindo.
*/
export function useMyActivities(collaboratorId: string | undefined) {
  return useQuery({
    queryKey: activityKeys.mine(collaboratorId),
    enabled: Boolean(collaboratorId),
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select(ACTIVITIES_SELECT)
        .is('deleted_at', null)
        .eq('collaborator_id', collaboratorId!)
        .order('end_date', { ascending: false })
        .limit(LIST_LIMIT)

      if (error) throw error
      return (data ?? []) as unknown as ActivityRow[]
    },
  })
}

/*
  O que o Relatório de Produtividade lê: só atividade concluída COM execução
  registrada, que é o filtro do original (RelatorioProdutividade.jsx:57-65) — sem
  os dois carimbos não há tempo total para somar.

  A diferença é onde o filtro roda: lá a lista inteira desce para o navegador e é
  peneirada em memória; aqui é WHERE. `total_minutes` não precisa entrar na
  condição: ele é derivado dos dois carimbos e é nulo exatamente quando um deles
  falta.

  ATIVIDADE EXCLUÍDA ENTRA AQUI, e só aqui.

  Toda outra listagem filtra `deleted_at is null`. Esta não, e é o que o original
  faz (RelatorioProdutividade.jsx:59), com crachá "Excluída" na linha. O motivo:
  trabalho feito é trabalho feito. Uma atividade concluída em seis horas e
  excluída depois — porque o cliente cancelou o escopo — não desfaz as seis horas
  que a pessoa passou nela. Filtrar aqui subtrairia do relatório de produtividade
  justamente o trabalho que foi jogado fora por decisão de terceiro, que é o pior
  lugar para uma pessoa perder crédito.
*/
export type ProductivityFilters = {
  /* O recorte por DATA DE CONCLUSÃO, em dia local; nulo = "Todo o período". */
  range: DateRange | null
  search: string
  collaboratorId: string
  projectId: string
  priority: PriorityLevel | ''
}

/*
  O RELATÓRIO DEPOIS DO PADRÃO DE FILTRO (prototypes/filtros.html): período por
  conclusão, busca no título da atividade, Colaborador, Projeto e Prioridade —
  tudo WHERE. `completed_at` é instante, então o dia local vira as duas pontas
  de `instantRangeOf`. Antes a lista descia com teto de 500 e era peneirada aqui
  (`filterByPeriod`); "Todas" num escritório com histórico parava em silêncio no
  500º registro. Agora vem inteira, em páginas.
*/
export function useCompletedActivities(filters: ProductivityFilters) {
  return useQuery({
    queryKey: [...activityKeys.completed(), filters] as const,
    placeholderData: keepPreviousData,
    queryFn: (): Promise<ActivityRow[]> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
      const bounds = filters.range ? instantRangeOf(filters.range) : null
      return fetchAllPages<ActivityRow>((from, to) => {
        let query = supabase
          .from('activities')
          .select(ACTIVITIES_SELECT)
          .eq('status', 'completed')
          .not('started_at', 'is', null)
          .not('completed_at', 'is', null)
        if (bounds) query = query.gte('completed_at', bounds.gte).lt('completed_at', bounds.lt)
        if (filters.collaboratorId) query = query.eq('collaborator_id', filters.collaboratorId)
        if (filters.projectId) query = query.eq('project_id', filters.projectId)
        if (filters.priority) query = query.eq('priority', filters.priority)
        if (pattern) query = query.filter('description', 'imatch', pattern)
        return query
          .order('completed_at', { ascending: false })
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>
      })
    },
  })
}

/* ── Escrita ───────────────────────────────────────────────────────────── */

/*
  Criar exige `can_edit_menu('activities')`, e não basta ser o responsável: a
  policy de INSERT (migration 0038) continua sendo a do padrão dos módulos
  anteriores, porque criar atividade é ATRIBUIR trabalho. Só o UPDATE foi
  afrouxado para o dono da linha (migration 0039).

  `execution_order` nasce nula, como no original (AtividadeForm.jsx:69) —
  atividade nova entra sem posição na fila e cai no critério de prazo.
*/
export function useCreateActivity() {
  const queryClient = useQueryClient()
  const { tenantId, collaboratorId } = useCurrentIds()

  return useMutation({
    mutationFn: async (input: ActivityInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = activityInputSchema.parse(input)

      const { data, error } = await supabase
        .from('activities')
        .insert({
          ...parsed,
          ...applyStatus(parsed.status, null, collaboratorId),
          tenant_id: tenantId,
        })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}

/*
  Editar alcança quem tem o menu OU o responsável OU o coordenador da linha
  (migration 0039) — o mesmo recorte da leitura.

  DUAS COLUNAS QUE O FORMULÁRIO NÃO TEM E ESTE GESTO GRAVA:

  1. `completed_at` / `completed_by`, amarradas ao status por `applyStatus` — ver
     execution.ts.
  2. `execution_order`, zerada quando o responsável muda. É o que o original faz
     no próprio formulário (AtividadeForm.jsx:132), e aqui é obrigatório: a fila é
     por pessoa, e a posição 3 do antigo responsável não significa nada na fila
     do novo — pior, colide com a posição 3 que já existe lá.
*/
export function useUpdateActivity() {
  const queryClient = useQueryClient()
  const { collaboratorId } = useCurrentIds()

  return useMutation({
    mutationFn: async ({
      id,
      input,
      current,
    }: {
      id: string
      input: ActivityInput
      current: Activity
    }) => {
      const parsed = activityInputSchema.parse(input)
      const reassigned = parsed.collaborator_id !== current.collaborator_id

      const { data, error } = await supabase
        .from('activities')
        .update({
          ...parsed,
          ...applyStatus(parsed.status, current, collaboratorId),
          ...(reassigned ? { execution_order: null } : {}),
        })
        .eq('id', id)
        .select('id')

      if (error) throw error
      /*
        Escrita negada pela RLS em UPDATE não vira erro: a linha só não é
        alcançada e o PostgREST devolve zero linhas. Sem esta conferência a tela
        diria "atualizada com sucesso" e nada teria mudado.
      */
      assertRowAffected(
        data,
        'Nenhuma atividade foi alterada. É preciso ser o responsável, o coordenador ou ter permissão de edição em Atividades.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}

/*
  A exclusão, que é UPDATE (migration 0037, item 2). A policy de DELETE existe no
  banco e nenhuma tela a usa.

  Quem exclui precisa de `can_edit_menu('activities')` — não porque o UPDATE o
  exija (a 0039 aceita o responsável), mas porque excluir remove da auditoria de
  quem fez o quê, e a tela do original também só oferece o botão a gestor
  (Atividades.jsx:415-419). Quem decide é a tela; o banco aceitaria o dono.
*/
export function useSoftDeleteActivity() {
  const queryClient = useQueryClient()
  const { collaboratorId } = useCurrentIds()

  return useMutation({
    mutationFn: async (id: string) => {
      if (!collaboratorId) throw new WriteError('Colaborador não identificado na sua sessão.')

      const { data, error } = await supabase
        .from('activities')
        .update(softDeletePatch(collaboratorId))
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma atividade foi excluída. É preciso permissão de edição em Atividades.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}

/* "Começar agora" — o botão que a migration 0039 existe para destravar: sem ela,
   Arquiteto e Estagiário liam as próprias atividades e não conseguiam iniciá-las. */
export function useStartActivity() {
  const queryClient = useQueryClient()
  const { collaboratorId } = useCurrentIds()

  return useMutation({
    mutationFn: async (activity: Activity) => {
      if (!collaboratorId) throw new WriteError('Colaborador não identificado na sua sessão.')

      const { data, error } = await supabase
        .from('activities')
        .update(startPatch(activity, collaboratorId))
        .eq('id', activity.id)
        .select('id')

      if (error) throw error
      assertRowAffected(data, 'A atividade não foi iniciada. Ela não está sob sua responsabilidade.')
      return activity.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}

/* "Concluir". `total_minutes` NÃO vai no patch: quem o calcula é o banco. */
export function useCompleteActivity() {
  const queryClient = useQueryClient()
  const { collaboratorId } = useCurrentIds()

  return useMutation({
    mutationFn: async (activity: Activity) => {
      if (!collaboratorId) throw new WriteError('Colaborador não identificado na sua sessão.')

      const { data, error } = await supabase
        .from('activities')
        .update(completePatch(collaboratorId))
        .eq('id', activity.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A atividade não foi concluída. Ela não está sob sua responsabilidade.',
      )
      return activity.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}

/*
  O arrastar de ReordenarAtividades: reescrever 1..n a fila de UMA pessoa.

  POR QUE ISTO É UM ÚNICO UPSERT, E NÃO N UPDATES COMO NA LISTA DE PROJETOS

  `activities_tenant_id_collaborator_id_execution_order_key` é DEFERRABLE
  INITIALLY DEFERRED: a unicidade é conferida no COMMIT, e não a cada linha. É o
  que permite trocar duas posições sem inventar uma posição temporária. Mas isso
  só vale DENTRO de uma transação — N requisições paralelas são N transações, e a
  troca de 1 por 2 colidiria na segunda delas. Por isso a lista inteira vai numa
  chamada só.

  E o árbitro do ON CONFLICT é `id`, a chave primária: constraint diferível não
  serve de árbitro (o Postgres recusa), como a própria migration 0037 registra.

  O payload leva as colunas NOT NULL da tabela junto porque `upsert` é
  `INSERT ... ON CONFLICT`; como a linha sempre existe, o caminho tomado é o de
  UPDATE, e elas são regravadas com o valor que já tinham. `total_minutes` fica
  de fora — é gerada, e enviá-la é 428C9.
*/
export function useReorderActivities() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (ordered: ActivityRow[]) => {
      const changed = ordered
        .map((activity, index) => ({ activity, position: index + 1 }))
        .filter(({ activity, position }) => activity.execution_order !== position)

      if (changed.length === 0) return 0

      const { data, error } = await supabase
        .from('activities')
        .upsert(
          changed.map(({ activity, position }) => ({
            id: activity.id,
            tenant_id: activity.tenant_id,
            description: activity.description,
            collaborator_id: activity.collaborator_id,
            start_date: activity.start_date,
            end_date: activity.end_date,
            execution_order: position,
          })),
          { onConflict: 'id' },
        )
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A ordem não foi alterada. É preciso permissão de edição em Atividades.',
      )
      return changed.length
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.all })
    },
  })
}
