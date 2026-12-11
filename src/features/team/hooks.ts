import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAllPages } from '@/lib/fetch-all'
import { accentInsensitivePattern, foldText, normalizeSearchTerm } from '@/lib/search-pattern'
import { COLLABORATOR_ROLE, type CollaboratorRole } from '@/lib/enums'
import { invokeEdgeFunction } from '@/lib/edge-functions'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { authKeys, useCurrentCollaborator } from '@/features/auth/hooks'
import { MENUS_SISTEMA } from './permissions-matrix'
import {
  approveAccessRequestSchema,
  collaboratorInputSchema,
  type ApproveAccessRequestInput,
} from './schemas'
import type { AccessRequest, Collaborator, CollaboratorInput, PermissionDraftMap } from './types'

export const teamKeys = {
  all: ['team'] as const,
  collaborators: () => [...teamKeys.all, 'collaborators'] as const,
  accessRequests: (status: string) => [...teamKeys.all, 'access-requests', status] as const,
}

/*
  As constraints desta feature, em português. A mecânica (Zod primeiro, SQLSTATE
  depois, `error.message` como último recurso) mora em src/lib/db-errors.ts e é a
  mesma de todos os módulos — aqui ficam só as frases que dependem das tabelas
  daqui.
*/
const TEAM_ERROR_MESSAGES: DatabaseErrorMessages = {
  access_requests_tenant_id_email_pending_key:
    'Já existe um pedido de acesso pendente para este e-mail. Aprove ou recuse o que está na fila antes de abrir outro.',
  collaborators_tenant_id_user_id_key:
    'Esta conta de login já está ligada a outro colaborador deste escritório. Uma pessoa tem um cadastro só — abra o que já existe em vez de criar um segundo.',
  /*
    APAGAR UM COLABORADOR esbarra em tudo que registra QUEM fez o quê. Nenhum
    tem cascade, e é isso que preserva o histórico: quem foi responsável por um
    projeto continua tendo sido, mesmo depois de sair do escritório. Por isso a
    saída certa quase nunca é excluir — é marcar como Afastado, que já tira o
    acesso e mantém o registro.
  */
  projects_operational_responsible_id_fkey:
    'Esta pessoa é responsável operacional de projeto. Passe o projeto para outra pessoa, ou marque este colaborador como Afastado em vez de excluir — Afastado perde o acesso e preserva o histórico.',
  projects_commercial_responsible_id_fkey:
    'Esta pessoa é responsável comercial de projeto. Passe o projeto para outra pessoa, ou marque o colaborador como Afastado em vez de excluir.',
  negotiations_commercial_owner_id_fkey:
    'Esta pessoa é responsável por negociação no Pipeline. Passe a negociação para outra pessoa, ou marque o colaborador como Afastado em vez de excluir.',
  tasks_responsible_id_fkey:
    'Esta pessoa é responsável por tarefa no Fluxo do Projeto. Passe a tarefa para outra pessoa, ou marque o colaborador como Afastado.',
  activities_collaborator_id_fkey:
    'Esta pessoa tem atividades registradas. O histórico de produtividade não é excluído junto — marque o colaborador como Afastado em vez de excluir.',
  activities_coordinator_id_fkey:
    'Esta pessoa coordena atividades de outras. Troque o coordenador dessas atividades, ou marque o colaborador como Afastado.',
  collaborators_coordinator_id_fkey:
    'Esta pessoa é coordenadora de outros colaboradores. Troque o coordenador deles antes de excluir.',
  budget_checklists_responsible_id_fkey:
    'Esta pessoa é responsável por checklist de orçamento. Troque o responsável antes de excluir.',
  budget_checklist_items_responsible_id_fkey:
    'Esta pessoa é responsável por item de orçamento. Troque o responsável antes de excluir.',
  /*
    O DIÁRIO DO PROJETO (módulo 11) acrescenta cinco tabelas que apontam para
    colaborador, e nenhuma cascateia — pelo mesmo motivo de sempre: o diário é a
    memória do escritório, e quem registrou uma visita continua tendo registrado.
    Os três primeiros são responsabilidade transferível; os quatro últimos são
    AUTORIA de um ato passado, e para esses não existe "trocar o responsável".
  */
  project_diary_entries_responsible_id_fkey:
    'Esta pessoa é responsável por registro no Diário do Projeto. Troque o responsável do registro, ou marque o colaborador como Afastado em vez de excluir.',
  project_site_visits_responsible_id_fkey:
    'Esta pessoa é responsável por visita à obra no Diário do Projeto. Troque o responsável da visita antes de excluir.',
  project_issues_responsible_id_fkey:
    'Esta pessoa é responsável por pendência de obra no Diário do Projeto. Troque o responsável da pendência antes de excluir.',
  project_diary_entries_created_by_id_fkey:
    'Esta pessoa criou registros no Diário do Projeto, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  project_diary_entries_updated_by_id_fkey:
    'Esta pessoa alterou registros do Diário do Projeto, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  project_site_visits_created_by_id_fkey:
    'Esta pessoa registrou visitas à obra, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  project_issues_resolved_by_id_fkey:
    'Esta pessoa resolveu pendências de obra, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  project_issue_events_author_id_fkey:
    'Esta pessoa aparece no histórico de pendências de obra, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  project_diary_files_uploaded_by_id_fkey:
    'Esta pessoa anexou arquivos ao Diário do Projeto, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  /*
    Estes quatro guardam AUTORIA de um ato passado — quem iniciou, quem
    concluiu, quem excluiu, quem aprovou. Não há "trocar o responsável": o ato
    aconteceu. A saída é Afastado.
  */
  activities_started_by_fkey:
    'Esta pessoa iniciou atividades, e isso é registro do que aconteceu — não dá para transferir. Marque o colaborador como Afastado em vez de excluir.',
  activities_completed_by_fkey:
    'Esta pessoa concluiu atividades, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  activities_deleted_by_fkey:
    'Esta pessoa excluiu atividades, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  access_requests_decided_by_fkey:
    'Esta pessoa aprovou ou recusou pedidos de acesso, e isso é registro do que aconteceu. Marque o colaborador como Afastado em vez de excluir.',
  collaborators_tenant_id_email_key:
    'Já existe um colaborador com este e-mail no escritório. Se a pessoa mudou de função ou voltou, edite o cadastro que já existe em vez de criar um segundo.',
  '23505': 'Já existe um colaborador com esse e-mail no escritório.',
  '23514': 'Algum campo está fora do formato aceito. Confira e-mail e carga horária.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, TEAM_ERROR_MESSAGES)
}

function useTenantId() {
  const { data } = useCurrentCollaborator()
  return data?.tenant_id
}

/* ── Colaboradores ─────────────────────────────────────────────────────── */

export function useCollaborators() {
  return useQuery({
    queryKey: teamKeys.collaborators(),
    queryFn: async (): Promise<Collaborator[]> => {
      const { data, error } = await supabase
        .from('collaborators')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

/*
  UM colaborador, para a ficha dele (janela de detalhe). Debaixo de
  `teamKeys.collaborators()`: editar e salvar permissões já invalidam o
  prefixo, e a ficha se atualiza por baixo do formulário.
*/
export function useCollaboratorDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...teamKeys.collaborators(), 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<Collaborator | null> => {
      const { data, error } = await supabase.from('collaborators').select('*').eq('id', id!).maybeSingle()
      if (error) throw error
      return data ?? null
    },
  })
}

/*
  A LISTA DA TELA EQUIPE DEPOIS DO PADRÃO DE FILTRO (prototypes/filtros.html).

  A busca roda no banco: nome (sem acento, `imatch`) OU função. A função é enum,
  e o que a pessoa digita é o RÓTULO ("arquit" acha Arquiteto), então o termo
  escolhe aqui as funções cujo rótulo bate e a consulta pede `role.in.(…)`.

  O status NÃO vai para o banco: os chips contam a lista da busca sem olhar o
  próprio status (decisão do protótipo), então a lista vem com todos os status
  e a tela recorta. Vem inteira, em páginas, sem teto.

  Fica sob `teamKeys.collaborators()`: as escritas que já invalidam a lista de
  colaboradores invalidam esta junto.
*/
export function useCollaboratorList(search: string) {
  const term = search.trim()
  return useQuery({
    queryKey: [...teamKeys.collaborators(), 'filtered', term] as const,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Collaborator[]> => {
      const pattern = term ? accentInsensitivePattern(term) : ''
      const folded = foldText(normalizeSearchTerm(term))
      const roles = term
        ? (Object.keys(COLLABORATOR_ROLE) as CollaboratorRole[]).filter((role) =>
            foldText(COLLABORATOR_ROLE[role]).includes(folded),
          )
        : []
      return fetchAllPages<Collaborator>((from, to) => {
        let query = supabase.from('collaborators').select('*')
        if (pattern) {
          query = query.or(
            [`name.imatch."${pattern}"`, ...(roles.length ? [`role.in.(${roles.join(',')})`] : [])].join(','),
          )
        }
        return query.order('created_at', { ascending: false }).order('id').range(from, to)
      })
    },
  })
}

export function useCreateCollaborator() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: CollaboratorInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = collaboratorInputSchema.parse(input)

      const { data, error } = await supabase
        .from('collaborators')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('*')
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.collaborators() })
    },
  })
}

export function useUpdateCollaborator() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CollaboratorInput }) => {
      const parsed = collaboratorInputSchema.parse(input)

      const { data, error } = await supabase
        .from('collaborators')
        .update(parsed)
        .eq('id', id)
        .select('*')
      if (error) throw error
      assertRowAffected(data, 'Nenhum colaborador foi alterado. Apenas o Diretor pode editar.')
      return data![0]
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.collaborators() })
      /* Editar a si mesmo muda função e área que a sidebar já leu. */
      void queryClient.invalidateQueries({ queryKey: authKeys.all })
    },
  })
}

export function useDeleteCollaborator() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('collaborators')
        .delete()
        .eq('id', id)
        .select('id')
      if (error) throw error
      /*
        A policy 0012 impede o Diretor de apagar a própria linha — sem isso o
        escritório poderia ficar sem nenhum Diretor e sem volta pelo cliente.
      */
      assertRowAffected(
        data,
        'Nenhum colaborador foi excluído. Um Diretor não pode excluir o próprio cadastro.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.collaborators() })
    },
  })
}

/* ── Permissões ────────────────────────────────────────────────────────── */

/*
  Grava a matriz inteira de uma vez. O original faz um create/update por menu e
  dispara tudo em Promise.all — falha no meio deixa metade salva. Aqui é um
  UPSERT único: ou a matriz inteira entra, ou nenhuma linha entra.

  Linha com can_view e can_edit falsos é gravada de propósito, e não removida:
  é o mesmo estado que approve_access_request semeia na aprovação (migration
  0013), e o buildNavigation só olha can_view.
*/
export function useSaveCollaboratorPermissions(collaborator: Collaborator | null) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (draft: PermissionDraftMap) => {
      if (!collaborator) throw new WriteError('Colaborador não identificado.')

      const rows = MENUS_SISTEMA.map((menuKey) => {
        const perm = draft[menuKey] ?? { can_view: false, can_edit: false }
        return {
          tenant_id: collaborator.tenant_id,
          collaborator_id: collaborator.id,
          menu_key: menuKey,
          can_view: perm.can_view,
          /* O check do banco recusa can_edit sem can_view; a UI já impede, isto é a rede. */
          can_edit: perm.can_view && perm.can_edit,
        }
      })

      const { error } = await supabase
        .from('collaborator_permissions')
        .upsert(rows, { onConflict: 'collaborator_id,menu_key' })
      if (error) throw error
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: authKeys.permissions(collaborator?.id) })
      void queryClient.invalidateQueries({ queryKey: teamKeys.collaborators() })
    },
  })
}

/* ── Fila de acesso ────────────────────────────────────────────────────── */

/*
  Só Diretor lê (policy access_requests_select_director, migration 0011/0012).
  Para quem não é Diretor a RLS devolve lista VAZIA, não erro — por isso quem
  distingue "não pode ver" de "não há nada" é o guarda de função da tela, nunca
  o resultado desta consulta.
*/
export function useAccessRequests(enabled = true) {
  return useQuery({
    queryKey: teamKeys.accessRequests('pending'),
    enabled,
    queryFn: async (): Promise<AccessRequest[]> => {
      const { data, error } = await supabase
        .from('access_requests')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

type ApproveResponse = {
  status: 'approved'
  collaboratorId: string
  created: boolean
  permissionsSeeded: number
}

export function useApproveAccessRequest() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: ApproveAccessRequestInput) => {
      const body = approveAccessRequestSchema.parse(input)
      return invokeEdgeFunction<ApproveResponse>('approve-access-request', body)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.all })
    },
  })
}

type LoginResponse = {
  status: 'created' | 'password_reset'
  collaborator_id: string
  tenant_id: string
  outcome: 'linked' | 'relinked'
  message: string
}

/*
  CRIAR O LOGIN DO COLABORADOR com uma senha provisória, ou redefinir a senha de
  quem já tem login.

  A senha NÃO passa por `collaborators`: ela vai direto para a edge function, que
  a entrega ao Auth do Supabase (hash) e devolve só o resultado. A coluna
  `senha_temporaria` do original, em texto puro, segue fora de escopo — ver o
  cabeçalho da migration 0108.

  Chave de serviço é obrigatória para criar usuário, e por isso isto é edge
  function e não uma escrita daqui: chave de serviço no navegador passa por cima
  de toda a RLS do sistema.

  Invalida `authKeys` junto porque o vínculo recém-criado muda o que a sessão de
  OUTRA aba enxergaria — e porque a própria lista de equipe passa a mostrar a
  pessoa como "com login".
*/
export function useDefinirSenhaProvisoria() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      collaboratorId,
      password,
    }: {
      collaboratorId: string
      password: string
    }) => {
      if (password.trim().length < 8) {
        throw new WriteError('A senha provisória precisa ter pelo menos 8 caracteres.')
      }

      return invokeEdgeFunction<LoginResponse>('create-collaborator-login', {
        collaboratorId,
        password,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.all })
      void queryClient.invalidateQueries({ queryKey: authKeys.all })
    },
  })
}

type RejectResponse = { status: 'rejected'; requestId: string }

export function useRejectAccessRequest() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (requestId: string) =>
      invokeEdgeFunction<RejectResponse>('reject-access-request', { requestId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.accessRequests('pending') })
    },
  })
}
