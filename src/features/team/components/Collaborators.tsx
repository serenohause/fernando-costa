import { useMemo, useState } from 'react'
import { z } from 'zod'
import { Clock, Lock, Mail, MoreVertical, Pencil, Trash2, UserCircle, UserCog } from 'lucide-react'
import { toast } from 'sonner'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase } from '@/components/shared/CountLine'
import DataTable, { type Column } from '@/components/shared/DataTable'
import { useOpenDetail } from '@/components/shared/detail-window'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  FilterBar,
  FilterEmptyState,
  Highlight,
  SearchInput,
  StatusChips,
  useFilterParams,
} from '@/components/shared/filter-bar'
import AvatarPicture from '@/features/profile/components/AvatarPicture'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import AcessarComoDialog from '@/features/impersonation/components/AcessarComoDialog'
import { acessarComoDisponivel } from '@/features/impersonation/hooks'
import { COLLABORATOR_AREA, COLLABORATOR_ROLE, COLLABORATOR_STATUS, labelOf } from '@/lib/enums'
import { describeActiveFilters, searchBit } from '@/lib/filter-text'
import AcessoNegado from './AcessoNegado'
import CollaboratorForm from './CollaboratorForm'
import { toFormValues } from './EditarColaborador'
import PermissoesManager from './PermissoesManager'
import {
  describeDatabaseError,
  useCollaboratorList,
  useCollaborators,
  useCreateCollaborator,
  useDefinirSenhaProvisoria,
  useDeleteCollaborator,
  useUpdateCollaborator,
} from '../hooks'
import type { Collaborator, CollaboratorInput } from '../types'

/*
  Porta de projeto-original/src/pages/Collaborators.jsx.

  O guarda do original é `user.role === 'admin' || collaborator.role === 'Diretor'`.
  O primeiro é o papel de plataforma do base44 e não tem equivalente aqui
  (migration 0012), então sobra o Diretor. A RLS é quem manda: mesmo que este
  guarda falhasse, escrever em `collaborators` sem ser Diretor é negado no banco.

  O PADRÃO DE FILTRO (prototypes/filtros.html): busca por nome e função, no
  banco (`useCollaboratorList`); sem período (cadastro não tem data que a
  pessoa procure) e sem "Filtros" (nenhum campo sobra que valha um popover:
  função já é buscável e status são os chips). Chips pelos três status do
  cadastro, que são os do banco (`collaborator_status`): Ativos, Férias,
  Afastados — não existe "Inativo"; quem saiu fica Afastado. "Todos" é o padrão,
  porque é o que a tela sempre mostrou. Tudo na URL.
*/
const STATUS_PARAMS = ['todos', 'active', 'vacation', 'on_leave'] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase, e não ganha "de M". */
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  todos: ['pessoa na equipe', 'pessoas na equipe'],
  active: ['pessoa ativa', 'pessoas ativas'],
  vacation: ['pessoa de férias', 'pessoas de férias'],
  on_leave: ['pessoa afastada', 'pessoas afastadas'],
}

const STATUS_LABEL: Record<StatusParam, string> = {
  todos: 'Todos',
  active: 'Ativos',
  vacation: 'Férias',
  on_leave: 'Afastados',
}

const FILTER_SCHEMA = z.object({
  q: z.string(),
  status: z.enum(STATUS_PARAMS),
})

const FILTER_DEFAULTS = { q: '', status: 'todos' as string }

export default function Collaborators() {
  const [formOpen, setFormOpen] = useState(false)
  const [editingCollaborator, setEditingCollaborator] = useState<Collaborator | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; collaborator: Collaborator | null }>({
    open: false,
    collaborator: null,
  })
  const [permissoesDialog, setPermissoesDialog] = useState<{
    open: boolean
    collaborator: Collaborator | null
  }>({ open: false, collaborator: null })
  const [acessarComoDialog, setAcessarComoDialog] = useState<{
    open: boolean
    collaborator: Collaborator | null
  }>({ open: false, collaborator: null })

  const currentCollaboratorQuery = useCurrentCollaborator()
  const currentCollaborator = currentCollaboratorQuery.data ?? null
  const isDirector = currentCollaborator?.role === 'director'
  const openDetail = useOpenDetail()

  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS)
  const search = filter.values.q
  const statusParam = filter.values.status as StatusParam

  const collaboratorsQuery = useCollaboratorList(search)
  const allRows = useMemo(() => collaboratorsQuery.data ?? [], [collaboratorsQuery.data])
  const collaborators = useMemo(
    () => (statusParam === 'todos' ? allRows : allRows.filter((c) => c.status === statusParam)),
    [allRows, statusParam],
  )
  /*
    A LINHA DE CONTAGEM (prototypes/contagens.html): a busca estreita ("2 de 12
    pessoas na equipe"); o chip não. M é a equipe inteira no mesmo chip, de
    `useCollaborators()` — a lista que o app todo já tem em cache.
  */
  const narrowed = Boolean(search.trim())
  const teamQuery = useCollaborators()
  const baseCount = useMemo(() => {
    if (!narrowed) return null
    const team = teamQuery.data ?? []
    return statusParam === 'todos' ? team.length : team.filter((c) => c.status === statusParam).length
  }, [narrowed, teamQuery.data, statusParam])
  const countState = {
    loading: collaboratorsQuery.isLoading || (narrowed && teamQuery.isLoading),
    error: collaboratorsQuery.isError || (narrowed && teamQuery.isError),
    line: countPhrase(collaborators.length, baseCount, STATUS_NOUN[statusParam]),
  }

  const counts = useMemo(
    () => ({
      active: allRows.filter((c) => c.status === 'active').length,
      vacation: allRows.filter((c) => c.status === 'vacation').length,
      on_leave: allRows.filter((c) => c.status === 'on_leave').length,
    }),
    [allRows],
  )

  /* As linhas que levam os `data-tour` do tour guiado: a primeira, e a primeira
     com o selo sem login. */
  const firstId = collaborators[0]?.id
  const firstNoLoginId = collaborators.find((c) => c.email && !c.user_id)?.id

  /*
    Referência estável de propósito: CollaboratorForm reinicia o formulário
    quando `initialData` muda, como no original. Recriar o objeto a cada render
    apagaria o que está sendo digitado assim que qualquer query se atualizasse.
  */
  const formInitialData = useMemo(
    () => (editingCollaborator ? toFormValues(editingCollaborator) : null),
    [editingCollaborator],
  )

  const createMutation = useCreateCollaborator()
  const updateMutation = useUpdateCollaborator()
  const deleteMutation = useDeleteCollaborator()
  const senhaMutation = useDefinirSenhaProvisoria()

  /*
    O CADASTRO E O LOGIN SÃO DUAS ESCRITAS, e em lugares diferentes: a linha de
    `collaborators` entra pela Data API, com RLS; o login entra pela edge
    function, que é quem tem a chave de serviço. Não dá para juntá-las numa
    transação, então a ordem importa — primeiro o cadastro, depois o login.

    Se o login falhar, o cadastro FICA: ele é válido sozinho (pessoa de equipe
    sem acesso ao sistema é um estado previsto), e desfazê-lo apagaria um dado
    que ninguém pediu para apagar. O aviso diz exatamente o que aconteceu, para
    a pessoa poder tentar o login de novo pelo botão de editar.
  */
  const definirSenha = (collaboratorId: string, password: string, aviso: string) => {
    senhaMutation.mutate(
      { collaboratorId, password },
      {
        onSuccess: (resposta) => toast.success(resposta.message),
        onError: (error) => toast.error(aviso + describeDatabaseError(error)),
      },
    )
  }

  const handleSubmit = (data: CollaboratorInput, senhaProvisoria: string) => {
    if (editingCollaborator) {
      const id = editingCollaborator.id
      updateMutation.mutate(
        { id, input: data },
        {
          onSuccess: () => {
            setFormOpen(false)
            setEditingCollaborator(null)
            toast.success('Colaborador atualizado com sucesso!')
            if (senhaProvisoria) {
              definirSenha(id, senhaProvisoria, 'Cadastro salvo, mas a senha não entrou: ')
            }
          },
          onError: (error) => {
            toast.error('Erro ao atualizar: ' + describeDatabaseError(error))
          },
        },
      )
      return
    }

    createMutation.mutate(data, {
      onSuccess: (criado) => {
        setFormOpen(false)
        /*
          O original avisa aqui que um e-mail de boas-vindas foi enviado. Não há
          provedor de e-mail neste projeto (docs/ARCHITECTURE.md) e nada é
          enviado — mesmo critério já aplicado em AcessoPendente.tsx.
        */
        toast.success('Colaborador criado com sucesso!')
        if (senhaProvisoria) {
          definirSenha(criado.id, senhaProvisoria, 'Colaborador criado, mas o login não: ')
        }
      },
      onError: (error) => {
        toast.error('Erro ao criar: ' + describeDatabaseError(error))
      },
    })
  }

  const handleEdit = (collaborator: Collaborator) => {
    if (!isDirector) {
      toast.error('Você não tem permissão para executar esta ação.')
      return
    }
    setEditingCollaborator(collaborator)
    setFormOpen(true)
  }

  const handleDelete = (collaborator: Collaborator) => {
    if (!isDirector) {
      toast.error('Você não tem permissão para executar esta ação.')
      return
    }
    setDeleteDialog({ open: true, collaborator })
  }

  const handleCreateClick = () => {
    if (!isDirector) {
      toast.error('Você não tem permissão para criar colaboradores.')
      return
    }
    setEditingCollaborator(null)
    setFormOpen(true)
  }

  const confirmDelete = () => {
    const alvo = deleteDialog.collaborator
    if (!alvo) return

    deleteMutation.mutate(alvo.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, collaborator: null })
        toast.success('Colaborador excluído com sucesso!')
      },
      onError: (error) => {
        toast.error('Erro ao excluir: ' + describeDatabaseError(error))
      },
    })
  }

  const columns: Column<Collaborator>[] = [
    {
      header: 'Colaborador',
      cell: (row) => (
        <div
          className="flex items-center gap-3"
          data-tour={row.id === firstId ? 'team-person' : undefined}
        >
          {/*
            A FOTO DE PERFIL DA PESSOA, quando ela tem uma (migration 0088). Sem
            foto continua a inicial no quadrado violeta, que é o visual desta
            tela desde o original — o que muda é ter foto, não a aparência.

            Quem pode ver: a policy do bucket libera leitura para qualquer
            colaborador ativo do escritório, e a foto já aparece ao lado do nome
            em outras telas.
          */}
          <AvatarPicture
            avatarPath={row.avatar_path}
            name={row.name}
            size={40}
            shapeClassName="rounded-xl bg-gradient-to-br from-violet-100 to-violet-200"
            initialClassName="text-violet-600"
          />
          <div>
            <p className="font-medium text-foreground">
              <Highlight text={row.name} query={search} />
            </p>
            <p className="text-sm text-muted-foreground">
              <Highlight text={labelOf(COLLABORATOR_ROLE, row.role)} query={search} />
            </p>
            {row.area && (
              <p className="text-xs text-faint">{labelOf(COLLABORATOR_AREA, row.area)}</p>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'E-mail',
      cell: (row) =>
        row.email ? (
          <div className="flex items-center gap-2 text-sm text-soft">
            <Mail className="w-4 h-4 text-faint" />
            {row.email}
            {/*
              SEM LOGIN é um estado comum e invisível até aqui: o cadastro de
              equipe existe, a pessoa aparece como responsável, e mesmo assim
              não entra no sistema. Quem não vê isso na lista descobre pelo
              suporte ("ela diz que a senha não funciona"). A saída está a um
              clique: editar e preencher a senha provisória.
            */}
            {!row.user_id && (
              <span
                data-tour={row.id === firstNoLoginId ? 'team-no-login' : undefined}
                className="text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5"
              >
                sem login
              </span>
            )}
          </div>
        ) : (
          <span className="text-faint">-</span>
        ),
    },
    /*
      A coluna "Senha Temporária" do original não existe mais: o campo guardava
      senha em texto puro e está fora de escopo desde docs/ARCHITECTURE.md. O
      que entrou no lugar é o campo "Senha provisória" do formulário, que cria o
      login de verdade no Auth (migration 0108) em vez de gravar texto no banco.
    */
    {
      header: 'Carga Horária',
      cell: (row) =>
        row.weekly_hours ? (
          <div className="flex items-center gap-2 text-sm text-soft">
            <Clock className="w-4 h-4 text-faint" />
            {row.weekly_hours}h/semana
          </div>
        ) : (
          <span className="text-faint">-</span>
        ),
    },
    {
      header: 'Status',
      cell: (row) => <StatusBadge status={labelOf(COLLABORATOR_STATUS, row.status)} />,
    },
    {
      header: '',
      cell: (row) =>
        isDirector ? (
          /* O ⋮ é atalho e não abre a ficha junto: o clique fica nele. */
          <span className="inline-flex" onClick={(event) => event.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                data-tour={row.id === firstId ? 'team-menu' : undefined}
              >
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleEdit(row)}>
                <Pencil className="w-4 h-4 mr-2" />
                Editar
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setPermissoesDialog({ open: true, collaborator: row })}
              >
                <Lock className="w-4 h-4 mr-2" />
                Permissões
              </DropdownMenuItem>
              {/*
                "ACESSAR COMO" aparece quando `acessarComoDisponivel()` diz que
                sim. O comentário aqui dizia "só existe no ambiente de
                desenvolvimento", e isso é falso: a feature está em produção, por
                decisão. Entra entre Permissões e Remover: ação destrutiva fica
                por último.

                QUANDO NÃO DÁ, O ITEM FICA VISÍVEL E DESABILITADO, com o motivo
                escrito. Esconder faria o Diretor procurar o que não está lá;
                desabilitar sem dizer por quê faria ele clicar duas vezes e
                desistir. Os quatro motivos são de verdade e vêm do banco
                (`start_impersonation`, 0109 e 0110, mais a 0118): sem login não
                há sessão, fora de atividade não se assume, a própria conta já é
                a dele, e Diretor não assume Diretor. O último entrou na 0118, e
                é o que fecha no servidor o encadeamento de sessões assumidas:
                se nenhum Diretor pode ser alvo, e só Diretor pode ser ator, não
                existe segunda volta.
              */}
              {acessarComoDisponivel() &&
                (() => {
                  const impedimento = !row.user_id
                    ? `${row.name.trim().split(/\s+/)[0]} não tem login no sistema. Defina uma senha provisória em Editar para liberar o acesso.`
                    : row.status !== 'active'
                      ? 'Só é possível acessar como quem está em atividade.'
                      : row.id === currentCollaborator?.id
                        ? 'Esta é a sua própria conta.'
                        : row.role === 'director'
                          ? 'Não é possível acessar como outro Diretor.'
                          : null

                  return (
                    <>
                      <DropdownMenuItem
                        disabled={impedimento !== null}
                        onClick={() => setAcessarComoDialog({ open: true, collaborator: row })}
                      >
                        <UserCog className="w-4 h-4 mr-2" />
                        Acessar como
                      </DropdownMenuItem>
                      {impedimento && (
                        <p className="px-2 pb-1.5 text-xs text-faint max-w-64">{impedimento}</p>
                      )}
                    </>
                  )
                })()}

              <DropdownMenuItem
                onClick={() => handleDelete(row)}
                className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </span>
        ) : (
          /*
            O original mostra aqui um botão desabilitado com cadeado, porque lá
            o Administrativo abre a tela e precisa entender por que não pode
            agir. Aqui a página inteira é bloqueada antes (ver AcessoNegado
            abaixo), então este ramo só existiria na janela entre a tabela
            montar e o colaborador atual carregar — e nessa janela ainda não há
            linha para renderizar célula.

            Fica vazio em vez de reproduzir o cadeado: um controle bloqueado
            visível anuncia uma ação que, neste sistema, quem chegou aqui já
            tem. Seria dizer "você não pode" para o Diretor.
          */
          null
        ),
    },
  ]

  // Bloquear acesso se não for Diretor
  if (currentCollaborator && !isDirector) {
    return <AcessoNegado detalhe="Apenas o Diretor pode gerenciar colaboradores." />
  }

  return (
    <div>
      <PageHeader
        title="Equipe"
        count={countState}
        actionLabel="Novo Membro"
        actionTour="team-new"
        onAction={handleCreateClick}
        tools={
          <FilterBar label="Filtrar Equipe">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="nome, função"
              dataTour="team-search"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="team-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['pessoa', 'pessoas']}
        chips={[
          { key: 'todos', label: 'Todos', count: allRows.length },
          { key: 'active', label: 'Ativos', tone: 'emerald', count: counts.active },
          { key: 'vacation', label: 'Férias', tone: 'neutral', count: counts.vacation },
          { key: 'on_leave', label: 'Afastados', tone: 'neutral', count: counts.on_leave },
        ]}
      />

      {collaboratorsQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar a equipe"
          description="A lista de colaboradores não pôde ser lida agora."
          error={collaboratorsQuery.error}
          onRetry={() => {
            void collaboratorsQuery.refetch()
          }}
        />
      ) : collaborators.length === 0 && !collaboratorsQuery.isLoading && !filter.isDefault ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(search),
            statusParam !== 'todos' ? `o status ${STATUS_LABEL[statusParam]}` : null,
          ])}
          onReset={filter.reset}
          withPeriod={false}
        />
      ) : collaborators.length === 0 && !collaboratorsQuery.isLoading ? (
        <EmptyState
          icon={UserCircle}
          title="Nenhum colaborador cadastrado"
          description="Adicione os membros da equipe para atribuir tarefas e projetos."
          actionLabel={isDirector ? 'Adicionar Colaborador' : undefined}
          onAction={isDirector ? handleCreateClick : undefined}
        />
      ) : (
        <DataTable
          columns={columns}
          data={collaborators}
          isLoading={collaboratorsQuery.isLoading}
          /* A linha abre a ficha do colaborador (janela de detalhe); Editar e
             Permissões ficam no rodapé dela e no ⋮. */
          onRowClick={(row) => openDetail({ kind: 'colaborador', id: row.id })}
          emptyMessage="Nenhum colaborador encontrado"
        />
      )}

      <CollaboratorForm
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
          setEditingCollaborator(null)
        }}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        temLogin={Boolean(editingCollaborator?.user_id)}
        isLoading={createMutation.isPending || updateMutation.isPending || senhaMutation.isPending}
      />

      <Dialog
        open={permissoesDialog.open}
        onOpenChange={(open) => setPermissoesDialog({ ...permissoesDialog, open })}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Permissões de {permissoesDialog.collaborator?.name}</DialogTitle>
          </DialogHeader>
          {permissoesDialog.collaborator && (
            <PermissoesManager
              collaborator={permissoesDialog.collaborator}
              isDirector={isDirector}
              onClose={() => setPermissoesDialog({ open: false, collaborator: null })}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir colaborador?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir {deleteDialog.collaborator?.name}? Esta ação não pode
              ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AcessarComoDialog
        collaborator={acessarComoDialog.collaborator}
        open={acessarComoDialog.open}
        onOpenChange={(open) => setAcessarComoDialog({ ...acessarComoDialog, open })}
      />
    </div>
  )
}
