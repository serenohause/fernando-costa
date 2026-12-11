import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { changedOrder, withRenumberedOrder } from '@/lib/reorder'
import { phaseKeyFrom, phaseLabelIn } from './board'
import {
  groupObjectivesByColumn,
  normalizeObjectiveGroups,
  objectiveGroupsError,
  type ObjectiveTemplateGroup,
} from './objectives'
import {
  groupReviewMarksByColumn,
  reviewMarksError,
  type ReviewMarkTemplate,
} from './review-marks'
import type { KanbanBoard, KanbanColumnRow, OperationalTagRow } from './types'

/*
  O QUADRO CONFIGURÁVEL, lido por duas telas com papéis opostos: o Fluxo do
  Projeto DESENHA o que está aqui, e Configurações EDITA.

  Ficam no mesmo módulo, e não um hook em cada feature, por causa do cache: com
  duas chaves de consulta sobre a mesma tabela, renomear uma etapa em
  Configurações deixaria o quadro exibindo o nome antigo até alguém recarregar a
  página. Uma chave só, invalidada por quem escreve.
*/

export const kanbanKeys = {
  all: ['kanban'] as const,
  board: (key: string) => [...kanbanKeys.all, key] as const,
}

const KANBAN_ERROR_MESSAGES: DatabaseErrorMessages = {
  kanban_columns_label_not_blank_check: 'Dê um nome à etapa.',
  kanban_columns_label_length_check: 'O nome da etapa é longo demais (máximo de 40 caracteres).',
  kanban_columns_progress_range_check: 'O percentual da etapa precisa estar entre 0 e 100.',
  operational_tags_tenant_id_key_key:
    'Já existe um status com esse nome neste escritório. Se ele foi desativado, reative em vez de criar outro.',
  operational_tags_label_not_blank_check: 'Dê um nome ao status.',
  operational_tags_label_length_check: 'O nome do status é longo demais (máximo de 40 caracteres).',
  tasks_operational_tag_fkey:
    'Este status ainda está marcado em alguma tarefa. Tire a marca das tarefas antes de excluí-lo.',
  kanban_columns_tenant_id_key_key:
    'Já existe uma etapa com esse nome neste escritório. Se ela foi ocultada, mostre-a em vez de criar outra.',
  kanban_columns_board_id_key_key:
    'Já existe uma etapa com esse nome neste quadro. Se ela foi ocultada, mostre-a em vez de criar outra.',
  tasks_phase_fkey:
    'Esta etapa ainda tem tarefas dentro. Escolha para onde movê-las antes de excluir.',
  '23503': 'Esta etapa ainda tem tarefas dentro. Escolha para onde movê-las antes de excluir.',
  etapa_estrutural_nao_pode_ser_excluida:
    '“Não iniciado” e “Finalizado” não podem ser excluídas: são as etapas que o sistema usa para projeto sem tarefas e para projeto concluído. Oculte em vez de excluir.',
  kanban_boards_name_not_blank_check: 'Dê um nome ao quadro.',
  kanban_boards_name_length_check: 'O nome do quadro é longo demais (máximo de 60 caracteres).',
  /*
    A cor não é digitada — sai de uma lista fechada na tela. A frase existe para
    quem chega pela API: o check recusa classe do Tailwind justamente porque
    classe vinda do banco não entra no CSS e a cor sumiria sem erro nenhum.
  */
  kanban_columns_color_format_check:
    'Escolha uma cor da paleta. Nome de classe de estilo não é aceito aqui.',
  '42501': 'Sem permissão de edição em Configurações.',
  /* Objetivos padrão da etapa (0099). A tela recusa as duas primeiras antes
     (`objectiveGroupsError`), com o nome do que repetiu; estas são a rede. */
  kanban_column_objectives_column_id_title_key:
    'Há dois objetivos com o mesmo título nesta etapa. Cada título precisa ser único.',
  kanban_column_objective_sections_column_id_name_key:
    'Há duas seções com o mesmo nome nesta etapa. Use nomes diferentes.',
  kanban_column_objectives_title_not_blank_check: 'Dê um título a cada objetivo.',
  kanban_column_objectives_title_length_check:
    'O título do objetivo é longo demais (máximo de 300 caracteres).',
  kanban_column_objective_sections_name_not_blank_check: 'Dê um nome a cada seção.',
  kanban_column_objective_sections_name_length_check:
    'O nome da seção é longo demais (máximo de 60 caracteres).',
  sem_permissao_configuracoes: 'Sem permissão de edição em Configurações.',
  etapa_nao_encontrada:
    'A etapa não foi encontrada. Ela pode ter sido excluída — recarregue a página.',
  modelo_de_objetivos_invalido:
    'Os objetivos padrão não puderam ser lidos. Recarregue a página e tente de novo.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, KANBAN_ERROR_MESSAGES)
}

/*
  Traz o quadro e TODAS as etapas dele, inclusive as inativas: Configurações
  precisa mostrar o que está oculto para poder reexibir, e o Fluxo do Projeto
  filtra por `is_active` na hora de desenhar. Quinze linhas — dois recortes
  seriam duas listas capazes de discordar na tela, como já se decidiu em
  `useServiceTypes`.
*/
export function useKanbanBoard(boardKey: string) {
  return useQuery({
    queryKey: kanbanKeys.board(boardKey),
    queryFn: async (): Promise<KanbanBoard | null> => {
      const { data: board, error: boardError } = await supabase
        .from('kanban_boards')
        .select('*')
        .eq('key', boardKey)
        .maybeSingle()

      if (boardError) throw boardError
      if (!board) return null

      const { data: columns, error: columnsError } = await supabase
        .from('kanban_columns')
        .select('*')
        .eq('board_id', board.id)
        .order('display_order', { ascending: true })

      if (columnsError) throw columnsError

      /*
        QUAIS STATUS CADA ETAPA OFERECE — uma consulta a mais, e não um join
        aninhado, porque o PostgREST devolveria a linha da etapa repetida por
        status e a contagem de etapas passaria a depender de quantos status cada
        uma tem. São dezenas de pares no pior caso.
      */
      const { data: links, error: linksError } = await supabase
        .from('kanban_column_operational_tags')
        .select('column_id, operational_tags(key)')

      if (linksError) throw linksError

      const porColuna = new Map<string, string[]>()
      for (const link of links ?? []) {
        const key = (link.operational_tags as { key: string } | null)?.key
        if (!key) continue
        const atual = porColuna.get(link.column_id) ?? []
        atual.push(key)
        porColuna.set(link.column_id, atual)
      }

      /*
        O MODELO DE OBJETIVOS de cada etapa (0099). Duas consultas em paralelo,
        e não embed, pelo mesmo motivo dos status: o embed repetiria a etapa por
        objetivo. São algumas dezenas de linhas por escritório.
      */
      const columnIds = (columns ?? []).map((column) => column.id)
      const [secoes, objetivos, marcas] = await Promise.all([
        supabase
          .from('kanban_column_objective_sections')
          .select('id, column_id, name, display_order')
          .in('column_id', columnIds),
        supabase
          .from('kanban_column_objectives')
          .select('column_id, section_id, title, is_required, display_order')
          .in('column_id', columnIds),
        /* Os botões de revisão da etapa (0131). Mesma razão de não ser embed:
           repetiria a etapa por botão. São poucas linhas por escritório, e a
           tela do Fluxo do Projeto precisa deles para desenhar o objetivo de
           ambiente. */
        supabase
          .from('kanban_column_review_marks')
          .select('column_id, label, color, display_order')
          .in('column_id', columnIds),
      ])

      if (secoes.error) throw secoes.error
      if (objetivos.error) throw objetivos.error
      if (marcas.error) throw marcas.error

      const modelos = groupObjectivesByColumn(secoes.data ?? [], objetivos.data ?? [])
      const botoes = groupReviewMarksByColumn(marcas.data ?? [])

      return {
        ...board,
        columns: (columns ?? []).map((column) => ({
          ...column,
          tagKeys: porColuna.get(column.id) ?? [],
          objectiveGroups: modelos.get(column.id) ?? [],
          reviewMarks: botoes.get(column.id) ?? [],
        })),
      }
    },
    /*
      A configuração do quadro muda algumas vezes por ano, e é lida a cada
      abertura do Fluxo do Projeto. Cinco minutos evita uma consulta por
      navegação sem deixar o quadro exibir nome velho por muito tempo — e quem
      edita invalida na hora.
    */
    staleTime: 5 * 60_000,
  })
}

/*
  QUANTAS TAREFAS ABERTAS EM CADA ETAPA — e isto existe por causa de um gesto
  perigoso: ocultar uma etapa que tem trabalho dentro faz as tarefas dela
  SUMIREM do quadro sem aviso. Elas não são apagadas, mas quem as procura não as
  encontra mais, e nada na tela explica para onde foram.

  Com a contagem ao lado, Configurações consegue avisar antes. Só as ABERTAS
  contam: tarefa concluída já é desenhada na coluna "Finalizado", qualquer que
  seja a etapa dela (`tasksInColumn`, src/features/projects/flow.ts), então
  ocultar a etapa não a tira da vista.
*/
export function useOpenTaskCountByPhase() {
  return useQuery({
    queryKey: [...kanbanKeys.all, 'open-task-count'] as const,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase
        .from('tasks')
        .select('phase')
        .neq('status', 'completed')

      if (error) throw error

      const contagem: Record<string, number> = {}
      for (const row of data ?? []) {
        if (!row.phase) continue
        contagem[row.phase] = (contagem[row.phase] ?? 0) + 1
      }
      return contagem
    },
    staleTime: 60_000,
  })
}

/*
  O ROTULO DE UMA ETAPA, para quem só precisa exibir.

  Existe porque desde a migration 0094 a etapa pode ter um nome que o escritório
  inventou, e `labelOf(PROJECT_PHASE, ...)` só conhece as quinze embutidas — ele
  cairia no `?? value` e mostraria a chave crua ("aprovacao_cliente") no painel,
  no diário e na lista de atividades.

  Devolve uma FUNÇÃO, e não um mapa, para o degrau de fallback ficar num lugar
  só: quadro, depois rótulo embutido, depois a própria chave (ver `phaseLabelIn`).
  Enquanto a consulta não chega, o fallback embutido já responde certo para as
  quinze de sempre — a tela não pisca com traço no lugar do nome.
*/
export function usePhaseLabel() {
  const { data } = useKanbanBoard('project_flow')
  const columns = data?.columns ?? []
  return (phase: string | null | undefined) => phaseLabelIn(columns, phase)
}

/* As etapas na ORDEM DO QUADRO, para o menu Fase do filtro de lista
   (prototypes/janelas-filtro-v2.html). Etapa que não está no quadro entra no
   fim do menu, com o rótulo de `usePhaseLabel`. */
export function usePhaseOptions(): { value: string; label: string }[] {
  const { data } = useKanbanBoard('project_flow')
  return (data?.columns ?? []).map((column) => ({ value: column.key, label: column.label }))
}

/* ── Status operacional ──────────────────────────────────────────────────── */

/*
  OS STATUS DO ESCRITÓRIO (migration 0097). Eram dois valores de enum com rótulo
  e cor cravados no código; viraram cadastro porque o escritório pediu para
  escolher nome e cor de cada um.

  Traz também os INATIVOS: Configurações precisa listá-los para reativar, e o
  cartão de uma tarefa que já está marcada com um status desativado ainda precisa
  do rótulo dele. Quem filtra é quem desenha.
*/
export function useOperationalTags() {
  return useQuery({
    queryKey: [...kanbanKeys.all, 'operational-tags'] as const,
    queryFn: async (): Promise<OperationalTagRow[]> => {
      const { data, error } = await supabase
        .from('operational_tags')
        .select('*')
        .order('display_order', { ascending: true })

      if (error) throw error
      return data ?? []
    },
    staleTime: 5 * 60_000,
  })
}

export function useCreateOperationalTag() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      tenantId: string
      label: string
      color: string
      lastOrder: number
    }) => {
      const label = input.label.trim()
      /* A chave sai do nome, como em `phaseKeyFrom` e `serviceKeyFrom`: pedir os
         dois seria pedir que o escritório entendesse a diferença entre o que
         aparece na tela e o que fica gravado na tarefa. */
      const key = phaseKeyFrom(label)
      if (!key) {
        throw new WriteError('O nome do status precisa ter ao menos uma letra ou número.')
      }

      const { data, error } = await supabase
        .from('operational_tags')
        .insert({
          tenant_id: input.tenantId,
          key,
          label,
          color: input.color,
          display_order: input.lastOrder + 1,
        })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

export function useUpdateOperationalTag() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      ...columns
    }: {
      id: string
      label?: string
      color?: string
      is_active?: boolean
      display_order?: number
    }) => {
      const { data, error } = await supabase
        .from('operational_tags')
        .update(columns)
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O status não foi alterado. É preciso permissão de edição em Configurações.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      /* O crachá do cartão desenha o rótulo e a cor daqui: renomear precisa
         aparecer no quadro sem recarregar a página. */
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

/*
  EXCLUIR STATUS. Quem barra o estrago é o banco, não esta função: a chave
  estrangeira `tasks_operational_tag_fkey` é `restrict` e recusa enquanto houver
  tarefa marcada com ele. A oferta nas etapas cai junto por cascade, e isso é o
  desejado — a oferta não é trabalho de ninguém.
*/
export function useDeleteOperationalTag() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('operational_tags')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O status não foi excluído. É preciso permissão de edição em Configurações.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

/*
  QUAIS STATUS UMA ETAPA OFERECE. A troca é apagar os pares e gravar os
  escolhidos, e não um diff: a linha da ligação é só um par de chaves, não tem
  nada dentro que se possa preservar, e por isso a tabela nem tem policy de
  UPDATE (migration 0097).
*/
export function useSetColumnOperationalTags(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      columnId,
      tenantId,
      tagIds,
    }: {
      columnId: string
      tenantId: string
      tagIds: string[]
    }) => {
      const { error: deleteError } = await supabase
        .from('kanban_column_operational_tags')
        .delete()
        .eq('column_id', columnId)

      if (deleteError) throw deleteError

      if (tagIds.length === 0) return 0

      const { error: insertError } = await supabase
        .from('kanban_column_operational_tags')
        .insert(tagIds.map((tagId) => ({ tenant_id: tenantId, column_id: columnId, tag_id: tagId })))

      if (insertError) throw insertError
      return tagIds.length
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

export function useUpdateKanbanColumn(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      ...columns
    }: {
      id: string
      label?: string
      color?: string
      is_active?: boolean
      progress_percent?: number | null
      shows_project_rooms?: boolean
    }) => {
      const { data, error } = await supabase
        .from('kanban_columns')
        .update(columns)
        .eq('id', id)
        .select('id')

      if (error) throw error
      /*
        `kanban_columns_update_settings_editor` filtra por USING: sem can_edit no
        menu `settings` nenhuma linha é alcançada e o PostgREST devolve zero
        linhas SEM erro. Sem esta conferência a tela diria "salvo" e o quadro
        continuaria como estava.
      */
      assertRowAffected(
        data,
        'A etapa não foi alterada. É preciso permissão de edição em Configurações.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
      /* O progresso de cada projeto sai da escala que acabou de mudar
         (`project_progress` lê `kanban_columns` desde a migration 0093): sem
         isto, a barra do projeto continuaria no número antigo. */
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

/*
  CRIAR ETAPA. Existe a partir da migration 0094 — antes dela, uma etapa nova não
  teria como receber tarefa nenhuma, porque `tasks.phase` era o enum.

  A CHAVE SAI DO NOME (`phaseKeyFrom`), como em `serviceKeyFrom` (0084): pedir
  nome E chave ao escritório seria pedir que ele entendesse a diferença entre o
  que aparece na tela e o que fica gravado na tarefa. Colisão não é resolvida
  aqui — `unique (tenant_id, key)` recusa e a mensagem diz o que fazer; inventar
  `layout_2` criaria em silêncio uma segunda etapa com o mesmo nome visível.

  ENTRA NO FIM DA LISTA, e não no meio: ordem é decisão de quem configura, e o
  lugar previsível para um item novo é o fim. Reordenar é um gesto à parte.
*/
export function useCreateKanbanColumn() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      boardId: string
      tenantId: string
      label: string
      color: string
      progressPercent: number | null
      lastOrder: number
      showsProjectRooms?: boolean
    }) => {
      const label = input.label.trim()
      const key = phaseKeyFrom(label)
      if (!key) {
        throw new WriteError('O nome da etapa precisa ter ao menos uma letra ou número.')
      }

      const { data, error } = await supabase
        .from('kanban_columns')
        .insert({
          tenant_id: input.tenantId,
          board_id: input.boardId,
          key,
          label,
          color: input.color,
          display_order: input.lastOrder + 1,
          progress_percent: input.progressPercent,
          shows_project_rooms: input.showsProjectRooms ?? false,
          is_active: true,
        })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

/*
  EXCLUIR ETAPA, movendo antes o que está dentro dela.

  Duas coisas do banco governam este gesto, e nenhuma delas está aqui:
  `tasks_phase_fkey` é `on delete restrict` — o banco RECUSA apagar etapa com
  tarefa dentro —, e um gatilho protege "Não iniciado" e "Finalizado", que são
  os dois valores que o sistema grava sozinho em `projects.current_phase`.

  Então a ordem importa: mover primeiro, apagar depois. Se o UPDATE das tarefas
  falhar, o DELETE nem é tentado — e a etapa continua lá, com o trabalho dentro,
  que é o estado seguro.

  QUEM MOVE PRECISA DE OUTRA PERMISSÃO: escrever em `tasks` é
  `can_edit_menu('project_flow')`, e configurar o quadro é
  `can_edit_menu('settings')`. Não são o mesmo recorte. Sem a primeira, o UPDATE
  alcança zero linhas SEM ERRO e o DELETE cairia na chave estrangeira com uma
  mensagem que não explica nada — por isso a conferência explícita abaixo.
*/
export function useDeleteKanbanColumn() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      column,
      moveToKey,
      openTaskCount,
    }: {
      column: KanbanColumnRow
      moveToKey: string | null
      openTaskCount: number
    }) => {
      if (openTaskCount > 0) {
        if (!moveToKey) {
          throw new WriteError('Escolha para qual etapa as tarefas devem ir.')
        }

        const { data: movidas, error: moveError } = await supabase
          .from('tasks')
          .update({ phase: moveToKey })
          .eq('phase', column.key)
          .select('id')

        if (moveError) throw moveError
        assertRowAffected(
          movidas,
          'As tarefas não foram movidas, então a etapa não foi excluída. Mover tarefa exige permissão de edição em Fluxo do Projeto.',
        )
      }

      const { data, error } = await supabase
        .from('kanban_columns')
        .delete()
        .eq('id', column.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A etapa não foi excluída. É preciso permissão de edição em Configurações.',
      )
      return column.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      /* As tarefas mudaram de etapa e o progresso sai da escala: as duas telas
         precisam relê-las sem recarregar a página. */
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

export function useRenameKanbanBoard(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error } = await supabase
        .from('kanban_boards')
        .update({ name: name.trim() })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'O quadro não foi renomeado. É preciso permissão de edição em Configurações.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
    },
  })
}

/*
  REORDENAR AS ETAPAS DO QUADRO — por arrastar e soltar desde que as setas saíram
  de Configurações.

  UMA ESCRITA POR LINHA, e o motivo de não ser uma só está no banco: `upsert` o
  PostgREST manda como INSERT ... ON CONFLICT, e isso passaria pela policy de
  INSERT em vez da de UPDATE. Só as linhas que mudaram de posição são enviadas
  (`changedOrder`), com a ordem reescrita inteira de 1 a n.

  OTIMISTA: o quadro inteiro (Configurações e o próprio Fluxo do Projeto, que lê
  a mesma chave) mostra a ordem nova ao soltar, e volta se o banco recusar.

  A primeira linha recusada interrompe o resto — deixar seguir faria as demais
  escritas falharem também, e a tela diria "reordenado" sobre um quadro que não
  mudou.
*/
export function useReorderKanbanColumns(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (ordered: KanbanColumnRow[]) => {
      const mudaram = changedOrder(ordered)
      for (const { id, display_order } of mudaram) {
        const { data, error } = await supabase
          .from('kanban_columns')
          .update({ display_order })
          .eq('id', id)
          .select('id')

        if (error) throw error
        assertRowAffected(
          data,
          'A ordem não foi salva. É preciso permissão de edição em Configurações.',
        )
      }
      return mudaram.length
    },
    onMutate: async (ordered) => {
      const chave = kanbanKeys.board(boardKey)
      await queryClient.cancelQueries({ queryKey: chave })
      const previous = queryClient.getQueryData<KanbanBoard | null>(chave)
      if (previous) {
        const porId = new Map(ordered.map((column, index) => [column.id, index + 1]))
        const next: KanbanBoard = {
          ...previous,
          columns: previous.columns
            .map((column) => ({ ...column, display_order: porId.get(column.id) ?? column.display_order }))
            .sort((a, b) => a.display_order - b.display_order),
        }
        queryClient.setQueryData(chave, next)
      }
      return { previous }
    },
    onError: (_error, _ordered, resultado) => {
      if (resultado?.previous) {
        queryClient.setQueryData(kanbanKeys.board(boardKey), resultado.previous)
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
    },
  })
}

/*
  REORDENAR OS STATUS OPERACIONAIS por arrastar e soltar. A ordem é a do submenu
  "Status operacional" do cartão e a da lista de status ao editar uma etapa.

  Mesmo desenho das etapas: renumera, grava só o que mudou, uma linha por vez, e
  mostra a ordem nova na hora.
*/
export function useReorderOperationalTags() {
  const queryClient = useQueryClient()
  const chave = [...kanbanKeys.all, 'operational-tags'] as const

  return useMutation({
    mutationFn: async (ordered: OperationalTagRow[]) => {
      const mudaram = changedOrder(ordered)
      for (const { id, display_order } of mudaram) {
        const { data, error } = await supabase
          .from('operational_tags')
          .update({ display_order })
          .eq('id', id)
          .select('id')

        if (error) throw error
        assertRowAffected(
          data,
          'A ordem não foi salva. É preciso permissão de edição em Configurações.',
        )
      }
      return mudaram.length
    },
    onMutate: async (ordered) => {
      await queryClient.cancelQueries({ queryKey: chave })
      const previous = queryClient.getQueryData<OperationalTagRow[]>(chave)
      queryClient.setQueryData(chave, withRenumberedOrder(ordered))
      return { previous }
    },
    onError: (_error, _ordered, resultado) => {
      if (resultado?.previous) queryClient.setQueryData(chave, resultado.previous)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

export { WriteError }

/*
  GRAVAR OS OBJETIVOS PADRÃO DE UMA ETAPA — o modelo inteiro de uma vez, pela
  função `replace_kanban_column_objectives` (0099), que troca seções e objetivos
  numa transação. Uma recusa no meio devolve o modelo anterior intacto.

  O que JÁ FOI CRIADO nas tarefas não muda: o item da tarefa é uma cópia. A
  tarefa aberta nesta etapa recebe só os títulos novos que ainda não tem, na
  próxima vez que o Fluxo do Projeto for aberto.
*/
export function useReplaceColumnObjectives(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ columnId, groups }: { columnId: string; groups: ObjectiveTemplateGroup[] }) => {
      const recusa = objectiveGroupsError(groups)
      if (recusa) throw new WriteError(recusa)

      const { data, error } = await supabase.rpc('replace_kanban_column_objectives', {
        p_column_id: columnId,
        p_sections: normalizeObjectiveGroups(groups),
      })

      if (error) throw error
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}

/*
  GRAVAR OS BOTÕES DE REVISÃO DE UMA ETAPA — a lista inteira de uma vez, pela
  função `replace_kanban_column_review_marks` (0131). Mesma forma de
  `useReplaceColumnObjectives`, e pelo mesmo motivo: o diálogo edita a lista
  toda, e uma falha no meio deixaria metade dos botões novos com metade dos
  velhos.

  O QUE JÁ FOI MARCADO NÃO MUDA. A marca no objetivo da tarefa é cópia do rótulo
  e da cor (migration 0131): renomear "Alterado" aqui não reescreve a revisão de
  março, e apagar um botão não apaga a revisão de ninguém. O preço é conhecido —
  o cartão antigo mostra o texto e a cor de quando foi marcado.
*/
export function useReplaceColumnReviewMarks(boardKey: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      columnId,
      marks,
    }: {
      columnId: string
      marks: ReviewMarkTemplate[]
    }) => {
      const recusa = reviewMarksError(marks)
      if (recusa) throw new WriteError(recusa)

      const { data, error } = await supabase.rpc('replace_kanban_column_review_marks', {
        p_column_id: columnId,
        p_marks: marks.map((mark) => ({ label: mark.label.trim(), color: mark.color })),
      })

      if (error) throw error
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: kanbanKeys.board(boardKey) })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
}
