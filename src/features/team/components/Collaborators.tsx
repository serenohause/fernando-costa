import { useMemo, useState } from 'react'
import { Clock, Lock, Mail, MoreVertical, Pencil, Trash2, UserCircle, UserCog } from 'lucide-react'
import { toast } from 'sonner'
import PageHeader from '@/components/shared/PageHeader'
import DataTable, { type Column } from '@/components/shared/DataTable'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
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
import SeatLimitDialog from '@/features/subscription/components/SeatLimitDialog'
import { useSeatLimit } from '@/features/subscription/hooks'
import { isSeatLimitError, seatLimitSentence } from '@/features/subscription/model'
import { acessarComoDisponivel } from '@/features/impersonation/hooks'
import { COLLABORATOR_AREA, COLLABORATOR_ROLE, COLLABORATOR_STATUS, labelOf } from '@/lib/enums'
import AcessoNegado from './AcessoNegado'
import CollaboratorForm, { type CollaboratorFormValues } from './CollaboratorForm'
import PermissoesManager from './PermissoesManager'
import {
  describeDatabaseError,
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
*/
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

  const collaboratorsQuery = useCollaborators()
  const collaborators = collaboratorsQuery.data ?? []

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

  /*
    O LIMITE DO PLANO (prototypes/assinatura.html, tela 9). Conferido aqui
    antes de abrir o formulário, e de novo pelo banco ao salvar (trigger da
    0135): se duas pessoas cadastrarem ao mesmo tempo, a recusa do banco vira
    o mesmo texto, em vermelho, dentro do formulário.
  */
  const seat = useSeatLimit()
  const [seatDialogOpen, setSeatDialogOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const seatErrorText = seat.limit
    ? seatLimitSentence(seat.limit)
    : 'O plano do escritório chegou ao limite de usuários. Veja a assinatura em Configurações.'
  const onWriteError = (prefixo: string) => (error: unknown) => {
    if (isSeatLimitError(error)) {
      setFormError(seatErrorText)
      return
    }
    toast.error(prefixo + describeDatabaseError(error))
  }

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
    setFormError(null)
    if (editingCollaborator) {
      /* A volta de Férias/Afastado para Ativo ocupa um lugar do plano. */
      if (seat.full && editingCollaborator.status !== 'active' && data.status === 'active') {
        setSeatDialogOpen(true)
        return
      }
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
          onError: onWriteError('Erro ao atualizar: '),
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
      onError: onWriteError('Erro ao criar: '),
    })
  }

  const handleEdit = (collaborator: Collaborator) => {
    if (!isDirector) {
      toast.error('Você não tem permissão para executar esta ação.')
      return
    }
    setFormError(null)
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
    /* Cadastro novo nasce Ativo: com o plano cheio, o aviso no lugar do formulário. */
    if (seat.full) {
      setSeatDialogOpen(true)
      return
    }
    setFormError(null)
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
            <p className="font-medium text-foreground">{row.name}</p>
            <p className="text-sm text-muted-foreground">{labelOf(COLLABORATOR_ROLE, row.role)}</p>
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
        subtitle="Gerencie sua equipe e permissões"
        actionLabel="Novo Membro"
        actionTour="team-new"
        onAction={handleCreateClick}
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
        errorMessage={formError}
        isLoading={createMutation.isPending || updateMutation.isPending || senhaMutation.isPending}
      />

      <SeatLimitDialog open={seatDialogOpen} onOpenChange={setSeatDialogOpen} limit={seat.limit} />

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

function toFormValues(collaborator: Collaborator): CollaboratorFormValues {
  return {
    name: collaborator.name,
    role: collaborator.role,
    area: collaborator.area ?? '',
    email: collaborator.email,
    status: collaborator.status,
    weekly_hours: collaborator.weekly_hours == null ? '' : String(collaborator.weekly_hours),
    /* Nunca pré-preenchida: não há senha para ler de volta, e campo com ponto
       alguma coisa sugeriria que há. */
    senha_provisoria: '',
  }
}
