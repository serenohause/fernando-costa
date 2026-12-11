import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd'
import {
  Calendar,
  Columns3,
  FileText,
  GripVertical,
  List,
  MoreVertical,
  Pencil,
  Receipt,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { privateName } from '@/lib/privacy'
import ClientLink from '@/features/crm/components/ClientLink'
import PageHeader from '@/components/shared/PageHeader'
import { N, countPhrase, joinCount } from '@/components/shared/CountLine'
import { formatBRLShort } from '@/features/dashboards/overview'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { useNavigation } from '@/components/shared/useNavigation'
import { useFocusParam } from '@/components/shared/useFocusParam'
import { EntityLink, RowHit, useOpenDetail } from '@/components/shared/detail-window'
import { useProjectIdByContract } from '@/features/projects/hooks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { useMenuPermissions } from '@/features/auth/hooks'
import { useClients } from '@/features/crm/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { CONTRACT_STATUS, CONTRACT_TYPE, labelOf, type ContractStatus } from '@/lib/enums'
import { formatCurrencyBRL } from '@/lib/format'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { rangeOf, todayLocal, type Period } from '@/lib/period'
import { sortContracts } from '../list'
import {
  describeContractFunctionError,
  describeDatabaseError,
  useChangeContractStatus,
  useContractMatches,
  useContracts,
  useCreateContract,
  useDeleteContract,
  useReorderContracts,
  useUpdateContract,
  type ContractDeleteBlock,
  type ContractDeleteResult,
  type ContractListFilters,
} from '../hooks'
import ContractKanban from './ContractKanban'
import GerarParcelasDialog from './GerarParcelasDialog'
import { useAprovarProposta } from './useAprovarProposta'
import ContractForm, {
  toFormValues,
  type ContractFormValues,
} from './ContractForm'
import type { ContractInput, ContractRow } from '../types'

/*
  Porta de projeto-original/src/pages/Contracts.jsx.

  O cabeçalho, a busca, as cinco abas de status, a lista de linhas arrastáveis
  com a alça, o quadrado esmeralda com o ícone de documento, a grade de seis
  colunas de cada linha, o selo de parcelas, o menu de três pontos, o diálogo de
  geração de parcelas e o de exclusão são os do original, na mesma ordem.

  O array `columns` do original (linhas 772-861) NÃO foi portado: ele monta uma
  tabela que a página nunca renderiza — sobrou de uma versão anterior da tela. O
  que está no ar é a lista de cartões, e é ela que está aqui.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete (migration 0030):

  - Leitura é larga (`contracts_select_active_collaborator`): qualquer
    colaborador ativo do escritório lê. O original também não fecha esta página.
  - Escrita é `can_edit` no menu `contracts` OU ser Diretor — `can_edit_menu()`,
    migration 0019. Sem isso os botões somem, a lista não arrasta, e o banco
    recusa de qualquer forma.

  "GERAR PARCELAS" (MÓDULO 7) — o item de menu (Contracts.jsx:995) e o diálogo
  (Contracts.jsx:1038-1106) estão aqui, com os DOIS ramos do original: o contrato
  que já tem plano salvo mostra a caixa esmeralda, e o que não tem mostra os
  campos "Número de parcelas" e "Data de vencimento da 1ª parcela" e gera na hora.

  A DIFERENÇA ESTÁ NA ORDEM DOS DOIS PASSOS DO SEGUNDO RAMO, e ela vem do banco.
  `public.generate_contract_installments` (migration 0044) NÃO aceita quantidade,
  data e periodicidade por parâmetro: ela lê o plano gravado no contrato. No
  original os valores digitados aqui geram as parcelas SEM NUNCA SEREM GRAVADOS,
  e o contrato passa a descrever um parcelamento diferente do que foi emitido —
  a própria 0044 registra que a saída é a tela gravar o plano e depois chamar a
  função. É o que `confirmGenerateInstallments` faz, nessa ordem.

  O QUE NÃO FOI PORTADO, E O MÓDULO QUE TRAZ DE VOLTA:

  - A criação automática de projeto e tarefa ao aprovar (Contracts.jsx:416-599)
    → PORTADO na migration 0078, e não mais aqui: aprovar chama
    `approve_contract_proposal`, que muda o status, cria (ou reaproveita) o
    projeto e cria o cartão do Fluxo na MESMA transação. Daqui seriam três
    gravações soltas, e a falha no meio deixaria contrato aprovado sem projeto.
    A exclusão em cascata (Contracts.jsx:682-720) veio junto, em
    `delete_contract_cascade`, com dois recortes decididos pelo usuário: alcança
    só os projetos DESTE contrato, e nunca o lead.
  - A geocodificação do endereço da obra (`updateProjectGeolocation`) → MÓDULO 9,
    onde `map_properties` e o PostGIS entram.
  - `updateClientCRM` (Contracts.jsx:215-367): a cada gravação o original varre
    a lista inteira de clientes no navegador e escreve de volta no cadastro do
    CRM os campos que estiverem vazios lá. É o sentido CONTRÁRIO do congelamento
    deste módulo — e escreve em `clients`, exigindo permissão do menu `crm`, a
    partir de uma tela de contratos. Fica de fora; a conferência campo a campo
    entre dado recebido e cadastro já existe no módulo 3 (BriefingReview).

  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu a busca solta e as
  abas: busca em nº, cliente e projeto; período por assinatura (ou criação),
  sem "Próximos" (assinatura é data passada), padrão "Todo o período"; Filtros
  com Responsável; chips Todos / Em negociação / Aprovados / Em execução /
  Concluídos / Rescindidos (Rescindidos ganhou chip — antes só aparecia em
  Todos); e o Kanban deixou de ser uma aba no meio dos status para virar o
  seletor Lista/Kanban à direita dos chips. O Kanban respeita os chips. Tudo
  na URL (`visao=kanban` inclusive).

  Busca, período e Responsável rodam no BANCO (`useContractMatches`, que
  devolve os ids); a ordem, o status e o arraste continuam saindo da lista
  completa de `useContracts()` — o porquê está no hook. Os chips recortam
  aqui, e as contagens deles respeitam busca, período e Filtros, não o
  próprio chip.
*/

const STATUS_PARAMS = [
  'all',
  'negociacao',
  'aprovados',
  'execucao',
  'concluidos',
  'rescindidos',
] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase, e não ganha "de M". */
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  all: ['contrato ou proposta', 'contratos e propostas'],
  negociacao: ['contrato em negociação', 'contratos em negociação'],
  aprovados: ['contrato aprovado', 'contratos aprovados'],
  execucao: ['contrato em execução', 'contratos em execução'],
  concluidos: ['contrato concluído', 'contratos concluídos'],
  rescindidos: ['contrato rescindido', 'contratos rescindidos'],
}

const STATUS_OF: Record<Exclude<StatusParam, 'all'>, ContractStatus> = {
  negociacao: 'negotiating',
  aprovados: 'approved',
  execucao: 'in_progress',
  concluidos: 'completed',
  rescindidos: 'terminated',
}

const STATUS_LABEL: Record<StatusParam, string> = {
  all: 'Todos',
  negociacao: 'Em negociação',
  aprovados: 'Aprovados',
  execucao: 'Em execução',
  concluidos: 'Concluídos',
  rescindidos: 'Rescindidos',
}

const FILTER_SCHEMA = z.object({
  q: z.string(),
  responsavel: z.guid(),
  status: z.enum(STATUS_PARAMS),
  visao: z.enum(['lista', 'kanban']),
})

const FILTER_DEFAULTS = { q: '', responsavel: '', status: 'all' as string, visao: 'lista' as string }

const PERIOD_DEFAULT: Period = { k: 'all' }
const PERIOD_OPTIONS = { future: false, all: true }
const PERIOD_CONFIG = { default: PERIOD_DEFAULT, options: PERIOD_OPTIONS }

function describeCount(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`
}

/* Cada motivo de recusa diz ONDE resolver: a lista sem o caminho deixa a pessoa
   sabendo que não pode, e não sabendo o que fazer. */
function describeBlock(block: ContractDeleteBlock): string {
  switch (block.kind) {
    case 'paid_receivables':
      return `${describeCount(block.count, 'parcela já paga', 'parcelas já pagas')}${
        block.total ? ` (${formatCurrencyBRL(block.total)})` : ''
      } — desfaça a baixa em Financeiro antes.`
    case 'activities':
      return `${describeCount(block.count, 'atividade', 'atividades')} da equipe no projeto — remova ou desvincule em Atividades.`
    case 'payables':
      return `${describeCount(block.count, 'conta a pagar', 'contas a pagar')} no projeto — remova ou desvincule em Financeiro.`
    case 'budgets':
      return `${describeCount(block.count, 'orçamento', 'orçamentos')} do cliente ligado ao projeto — desvincule em Orçamento por Cliente.`
    case 'map_pins':
      return `${describeCount(block.count, 'propriedade', 'propriedades')} marcada no Mapa — remova ou desvincule no Mapa.`
    case 'other_receivables':
      return `${describeCount(block.count, 'parcela', 'parcelas')} de outro contrato apontando para o projeto — desvincule em Financeiro.`
    default:
      /* Motivo novo no banco sem frase aqui: diz o que é em vez de sumir da
         lista, que faria a recusa parecer sem causa. */
      return 'Há registros ligados ao projeto que precisam ser resolvidos antes.'
  }
}

export default function Contracts() {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ContractRow | null>(null)
  /* O que a exclusão levaria junto, medido pela própria função em modo de
     conferência. Nulo enquanto a contagem não volta. */
  const [deletePreview, setDeletePreview] = useState<ContractDeleteResult | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; contract: ContractRow | null }>({
    open: false,
    contract: null,
  })
  const [installmentsDialog, setInstallmentsDialog] = useState<ContractRow | null>(null)

  const { saveOrigin } = useNavigation()
  const { canEdit } = useMenuPermissions('contracts')
  /* Chegada da busca global: `?focus=<id>` rola até o contrato e o destaca. */
  const { registerFocusRef, focusClassName } = useFocusParam()
  const openDetail = useOpenDetail()
  const projectIdOf = useProjectIdByContract().data ?? new Map<string, string>()
  const { canView: canViewProjects } = useMenuPermissions('projects')

  useEffect(() => {
    saveOrigin()
  }, [saveOrigin])

  const today = todayLocal()
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, PERIOD_CONFIG)
  const period = filter.period ?? PERIOD_DEFAULT
  const statusParam = filter.values.status as StatusParam
  const isKanban = filter.values.visao === 'kanban'

  const listFilters = useMemo<ContractListFilters>(
    () => ({
      range: rangeOf(period, today),
      search: filter.values.q.trim(),
      ownerId: filter.values.responsavel,
    }),
    [period, today, filter.values.q, filter.values.responsavel],
  )
  const narrows = Boolean(listFilters.range || listFilters.search || listFilters.ownerId)

  const contractsQuery = useContracts()
  const matchesQuery = useContractMatches(listFilters, narrows)

  /*
    O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html): busca e Filtros
    estreitam; período e chip não. M é o mesmo período e o mesmo chip, sem busca
    e sem Filtros — com período, `useContractMatches` só com ele.
  */
  const narrowed = Boolean(listFilters.search || listFilters.ownerId)
  const baseFilters = useMemo<ContractListFilters>(
    () => ({ range: listFilters.range, search: '', ownerId: '' }),
    [listFilters.range],
  )
  const baseNeedsQuery = narrowed && Boolean(listFilters.range)
  const baseQuery = useContractMatches(baseFilters, baseNeedsQuery)
  const clientsQuery = useClients('')
  const collaboratorsQuery = useCollaborators()

  const contracts = useMemo(
    () => sortContracts(contractsQuery.data ?? []),
    [contractsQuery.data],
  )

  /* O recorte de busca, período e Filtros — sem o chip de status. */
  const matchedContracts = useMemo(() => {
    if (!narrows) return contracts
    const ids = matchesQuery.data
    return ids ? contracts.filter((contract) => ids.has(contract.id)) : []
  }, [contracts, narrows, matchesQuery.data])

  const statusCounts = useMemo(() => {
    const counts: Record<StatusParam, number> = {
      all: matchedContracts.length,
      negociacao: 0,
      aprovados: 0,
      execucao: 0,
      concluidos: 0,
      rescindidos: 0,
    }
    for (const contract of matchedContracts) {
      const key = (Object.keys(STATUS_OF) as Exclude<StatusParam, 'all'>[]).find(
        (k) => STATUS_OF[k] === contract.status,
      )
      if (key) counts[key] += 1
    }
    return counts
  }, [matchedContracts])

  const visibleContracts = useMemo(
    () =>
      statusParam === 'all'
        ? matchedContracts
        : matchedContracts.filter((contract) => contract.status === STATUS_OF[statusParam]),
    [matchedContracts, statusParam],
  )

  const isListLoading = contractsQuery.isLoading || (narrows && matchesQuery.isLoading)
  const listError = contractsQuery.isError
    ? contractsQuery
    : narrows && matchesQuery.isError
      ? matchesQuery
      : null

  const baseCount = useMemo(() => {
    if (!narrowed) return null
    const ids = baseNeedsQuery ? baseQuery.data : null
    const scoped = baseNeedsQuery
      ? ids
        ? contracts.filter((contract) => ids.has(contract.id))
        : []
      : contracts
    return statusParam === 'all'
      ? scoped.length
      : scoped.filter((contract) => contract.status === STATUS_OF[statusParam]).length
  }, [narrowed, baseNeedsQuery, baseQuery.data, contracts, statusParam])
  const shownTotal = visibleContracts.reduce((sum, contract) => sum + (contract.total_value ?? 0), 0)
  const countState = {
    loading: isListLoading || (baseNeedsQuery && baseQuery.isLoading),
    error: Boolean(listError) || (baseNeedsQuery && baseQuery.isError),
    line: joinCount(
      countPhrase(visibleContracts.length, baseCount, STATUS_NOUN[statusParam]),
      visibleContracts.length > 0 ? <N>{formatBRLShort(shownTotal)}</N> : null,
    ),
  }

  const ownerOptions = useMemo(
    () =>
      (collaboratorsQuery.data ?? [])
        .filter((collaborator) => collaborator.status === 'active')
        .map((collaborator) => ({ value: collaborator.id, label: collaborator.name })),
    [collaboratorsQuery.data],
  )
  const ownerName = ownerOptions.find((o) => o.value === filter.values.responsavel)?.label ?? ''

  const clearPopoverFilters = () => filter.set({ responsavel: '' })

  const filterFields: FilterField[] = [
    {
      type: 'select',
      key: 'responsavel',
      label: 'Responsável',
      all: 'Todos responsáveis',
      options: ownerOptions,
      value: filter.values.responsavel,
      onChange: (responsavel) => filter.set({ responsavel }),
    },
  ]

  const activeFilters: ActiveFilter[] = filter.values.responsavel
    ? [
        {
          key: 'responsavel',
          label: 'Responsável',
          value: ownerName,
          onRemove: () => filter.set({ responsavel: '' }),
        },
      ]
    : []

  /*
    SOLTAR EM "APROVADO" PERGUNTA ANTES, e as outras colunas não.

    O gesto de aprovar não muda só uma coluna: cria o projeto em Projetos e o
    cartão no Fluxo do Projeto, numa transação (migration 0078). Isso é grande
    demais para acontecer a partir de um arraste que a pessoa pode ter errado —
    e, diferente de mudar de "Em execução" para "Concluído", não se desfaz
    arrastando de volta.

    As demais colunas mudam direto: `useChangeContractStatus` nem aceita
    'approved' no tipo, para que este caminho não exista por engano.
  */
  const [approveDialog, setApproveDialog] = useState<ContractRow | null>(null)
  const changeStatus = useChangeContractStatus()

  const handleKanbanStatusChange = (contract: ContractRow, status: ContractStatus) => {
    if (status === 'approved') {
      setApproveDialog(contract)
      return
    }

    changeStatus(
      { id: contract.id, status },
      {
        onError: (error) => toast.error('Erro ao mover: ' + describeDatabaseError(error)),
      },
    )
  }

  const createMutation = useCreateContract()
  const updateMutation = useUpdateContract()
  const deleteMutation = useDeleteContract()
  const reorderContracts = useReorderContracts()

  /*
    Referência estável de propósito: ContractForm reinicia o formulário quando
    `initialData` muda, como no original. Recriar o objeto a cada render apagaria
    o que está sendo digitado assim que qualquer query se atualizasse.
  */
  const formInitialData = useMemo<ContractFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSubmit = (data: ContractInput) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input: data },
        {
          onSuccess: () => {
            closeForm()
            toast.success('Contrato atualizado com sucesso!')
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    createMutation.mutate(data, {
      onSuccess: () => {
        closeForm()
        toast.success('Contrato criado com sucesso!')
      },
      onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
    })
  }

  const { aprovar } = useAprovarProposta()
  const handleApprove = (contract: ContractRow) => aprovar(contract.id)

  /*
    O DIÁLOGO CONTA ANTES DE APAGAR.

    A exclusão passou a levar junto o projeto, as tarefas, o diário e as parcelas
    do contrato — e isso não pode ser desfeito. Abrir o diálogo chama a função em
    modo de conferência (`confirm: false`), que não escreve nada e devolve as
    contagens; é o que a lista abaixo mostra. Se algo impedir, o mesmo retorno já
    diz o quê, e o botão de excluir some.
  */
  const openDeleteDialog = (contract: ContractRow) => {
    setDeleteDialog({ open: true, contract })
    setDeletePreview(null)
    deleteMutation.mutate(
      { id: contract.id, confirm: false },
      {
        onSuccess: (result) => setDeletePreview(result),
        onError: (error) =>
          toast.error('Não foi possível conferir: ' + describeContractFunctionError(error)),
      },
    )
  }

  const confirmDelete = () => {
    const target = deleteDialog.contract
    if (!target) return

    deleteMutation.mutate(
      { id: target.id, confirm: true },
      {
        onSuccess: (result) => {
          if (result.outcome === 'blocked') {
            setDeletePreview(result)
            return
          }
          setDeleteDialog({ open: false, contract: null })
          setDeletePreview(null)
          toast.success(
            result.projects > 0
              ? `Contrato excluído, junto com ${describeCount(result.projects, 'projeto', 'projetos')} e o que estava dentro dele.`
              : 'Contrato excluído.',
          )
        },
        onError: (error) => toast.error('Erro ao excluir: ' + describeContractFunctionError(error)),
      },
    )
  }

  /* O diálogo (e o que ele grava) mora em GerarParcelasDialog, o mesmo da
     ficha do contrato. */

  /*
    A ordem gravada é a da lista COMPLETA, não a da filtrada.

    No original o índice sai de `filteredContracts` (linha 754): arrastar com um
    filtro de status ativo reescreve `ordem_exibicao` de todo mundo usando a
    posição dentro do filtro, e os contratos que o filtro escondeu recebem
    índices repetidos. Aqui o contrato arrastado é movido para a posição que o
    contrato de destino ocupa na lista inteira, e o resto se acomoda em volta.
  */
  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return
    if (result.destination.index === result.source.index) return

    const movedId = visibleContracts[result.source.index].id
    const targetId = visibleContracts[result.destination.index].id

    const reordered = [...contracts]
    const from = reordered.findIndex((contract) => contract.id === movedId)
    const to = reordered.findIndex((contract) => contract.id === targetId)
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)

    reorderContracts(
      reordered.map((contract) => ({
        id: contract.id,
        display_order: contract.display_order,
      })),
      {
        onSuccess: () => toast.success('Ordem atualizada!'),
        onError: (error) => toast.error('Erro ao atualizar ordem: ' + describeDatabaseError(error)),
      },
    )
  }

  const hasContracts = contracts.length > 0

  /*
    O contrato do diálogo vem da LISTA, e não do objeto guardado no clique.

    Gravar o plano de parcelamento invalida a lista, e a linha volta do banco com
    `installment_count` e `first_due_date` preenchidos. Lendo do objeto congelado,
    uma geração que falhasse DEPOIS da gravação deixaria o diálogo mostrando os
    campos vazios de um plano que já está salvo. O congelado fica como reserva,
    para o contrato que sumiu da lista entre o clique e o render.
  */
  const installmentsContract = installmentsDialog
    ? (contracts.find((contract) => contract.id === installmentsDialog.id) ?? installmentsDialog)
    : null

  return (
    <div>
      <PageHeader
        title="Contratos & Propostas"
        count={countState}
        actionLabel={canEdit ? 'Nova Proposta' : undefined}
        actionTour="contracts-new"
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        tools={
          <FilterBar label="Filtrar Contratos & Propostas">
            <SearchInput
              value={filter.values.q}
              onChange={(q) => filter.set({ q })}
              searchIn="nº, cliente, projeto"
              dataTour="contracts-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy="por assinatura (ou criação)"
              today={today}
              dataTour="contracts-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Contratos & Propostas"
              resultCount={visibleContracts.length}
              onClear={clearPopoverFilters}
              dataTour="contracts-filters"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="contracts-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['contrato', 'contratos']}
        chips={[
          { key: 'all', label: 'Todos', count: statusCounts.all },
          { key: 'negociacao', label: 'Em negociação', tone: 'amber', count: statusCounts.negociacao },
          { key: 'aprovados', label: 'Aprovados', tone: 'blue', count: statusCounts.aprovados },
          { key: 'execucao', label: 'Em execução', tone: 'blue', count: statusCounts.execucao },
          { key: 'concluidos', label: 'Concluídos', tone: 'emerald', count: statusCounts.concluidos },
          { key: 'rescindidos', label: 'Rescindidos', tone: 'rose', count: statusCounts.rescindidos },
        ]}
        aside={
          <div
            role="group"
            aria-label="Visualização"
            data-tour="contracts-view"
            className="inline-flex gap-0.5 rounded-lg border border-border bg-card p-[3px]"
          >
            {(
              [
                ['lista', 'Lista', List],
                ['kanban', 'Kanban', Columns3],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter.values.visao === value}
                aria-label={label}
                onClick={() => filter.set({ visao: value })}
                className="inline-flex h-[1.875rem] cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius)-3px)] px-2.5 text-[0.8125rem] font-medium text-soft aria-pressed:bg-muted aria-pressed:text-foreground max-sm:px-2"
              >
                <Icon className="h-[0.9375rem] w-[0.9375rem]" />
                <span className="max-sm:hidden">{label}</span>
              </button>
            ))}
          </div>
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/*
        Quatro estados. O original só distingue dois — lista vazia e lista
        cheia — e falha de leitura nele deixa a tela igualzinha a "não há
        contrato nenhum". "Nenhum contrato cadastrado" é o escritório sem
        contrato e pede cadastro; o vazio do recorte pede mudar o filtro, e é o
        do padrão de filtro.
      */}
      {listError ? (
        <ErrorState
          title="Não foi possível carregar os contratos"
          description="A lista de contratos não pôde ser lida agora."
          error={listError.error}
          onRetry={() => {
            void listError.refetch()
          }}
        />
      ) : isListLoading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, index) => (
            <Card key={index} className="border-0 shadow-xs">
              <div className="p-4">
                <Skeleton className="h-12 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : !hasContracts ? (
        <EmptyState
          icon={FileText}
          title="Nenhum contrato cadastrado"
          description="Crie contratos para gerenciar os acordos com seus clientes."
          actionLabel={canEdit ? 'Criar Contrato' : undefined}
          onAction={canEdit ? () => setFormOpen(true) : undefined}
        />
      ) : visibleContracts.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(filter.values.q),
            periodBit(period, today),
            ownerName ? `responsável ${ownerName}` : null,
            statusParam !== 'all' ? `o status ${STATUS_LABEL[statusParam]}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : isKanban ? (
        <ContractKanban
          contracts={visibleContracts}
          canEdit={canEdit}
          highlight={filter.values.q}
          onOpen={(contract) => openDetail({ kind: 'contrato', id: contract.id })}
          onStatusChange={handleKanbanStatusChange}
        />
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="contracts" isDropDisabled={!canEdit}>
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                {visibleContracts.map((contract, index) => (
                  <Draggable
                    key={contract.id}
                    draggableId={contract.id}
                    index={index}
                    isDragDisabled={!canEdit}
                  >
                    {(dragProvided, dragSnapshot) => (
                      <Card
                        ref={(node) => {
                          dragProvided.innerRef(node)
                          registerFocusRef(contract.id)(node)
                        }}
                        {...dragProvided.draggableProps}
                        className={`relative border border-transparent shadow-xs transition-[box-shadow,border-color,background-color] hover:border-border hover:bg-elevated ${focusClassName(contract.id)} ${
                          dragSnapshot.isDragging ? 'shadow-lg' : ''
                        }`}
                      >
                        <div className="p-4 flex items-center gap-4">
                          <div
                            {...dragProvided.dragHandleProps}
                            data-tour={index === 0 ? 'contracts-grip' : undefined}
                            className={`relative z-[1] ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}
                          >
                            <GripVertical className="w-5 h-5 text-faint" />
                          </div>

                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 to-emerald-200 dark:from-emerald-950/40 dark:to-emerald-900/40 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          </div>

                          <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-6 gap-4 items-center">
                            <div>
                              <p className="font-medium text-foreground">
                                <Highlight text={contract.contract_number} query={filter.values.q} />
                              </p>
                              {/* Nome ATUAL do cadastro, via join. O nome congelado
                                  na assinatura é `client_legal_name`, e os dois
                                  podem divergir legitimamente. */}
                              <p className="text-sm text-muted-foreground">
                                <ClientLink
                                  clientId={contract.client?.id}
                                  name={contract.client?.name}
                                  highlight={filter.values.q}
                                />
                              </p>
                              {contract.origin === 'referral' && contract.referrer_name && (
                                <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                                  Indicado por {privateName('person', null, contract.referrer_name)}
                                </p>
                              )}
                            </div>

                            <div>
                              {contract.project_name ? (
                                <span className="text-sm text-soft">
                                  <EntityLink
                                    to={{ kind: 'projeto', id: projectIdOf.get(contract.id) ?? '' }}
                                    enabled={canViewProjects && projectIdOf.has(contract.id)}
                                  >
                                    <Highlight text={contract.project_name} query={filter.values.q} />
                                  </EntityLink>
                                </span>
                              ) : (
                                <span className="text-faint">-</span>
                              )}
                            </div>

                            <div>
                              <Badge variant="outline" className="bg-elevated text-soft border-border">
                                {labelOf(CONTRACT_TYPE, contract.contract_type)}
                              </Badge>
                            </div>

                            <div>
                              <span className="font-semibold text-foreground">
                                {formatCurrencyBRL(contract.total_value)}
                              </span>
                            </div>

                            <div>
                              <StatusBadge status={labelOf(CONTRACT_STATUS, contract.status)} />
                            </div>

                            <div className="flex items-center justify-end gap-3">
                              {/* `installments_generated` é levantada por
                                  `generate_contract_installments` (migration 0044),
                                  na MESMA transação que cria as parcelas — o selo
                                  muda junto com elas, nunca antes. */}
                              {contract.installments_generated ? (
                                <Badge
                                  variant="outline"
                                  data-tour={index === 0 ? 'contracts-installments' : undefined}
                                  className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900"
                                >
                                  Geradas
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  data-tour={index === 0 ? 'contracts-installments' : undefined}
                                  className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900"
                                >
                                  Pendente
                                </Badge>
                              )}

                              {/* Quem não pode editar vê a lista sem os botões de ação. */}
                              {canEdit && (
                                <div className="relative z-[1]">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      data-tour={index === 0 ? 'contracts-menu' : undefined}
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setEditing(contract)
                                        setFormOpen(true)
                                      }}
                                    >
                                      <Pencil className="w-4 h-4 mr-2" />
                                      Editar
                                    </DropdownMenuItem>
                                    {contract.status === 'negotiating' && (
                                      <DropdownMenuItem onClick={() => handleApprove(contract)}>
                                        <Calendar className="w-4 h-4 mr-2" />
                                        Aprovar Proposta
                                      </DropdownMenuItem>
                                    )}
                                    {/*
                                      A condição é a do original (Contracts.jsx:995):
                                      some quando a bandeira já está levantada, e é a
                                      ÚNICA condição — status do contrato não entra.
                                    */}
                                    {!contract.installments_generated && (
                                      <DropdownMenuItem
                                        onClick={() => setInstallmentsDialog(contract)}
                                      >
                                        <Receipt className="w-4 h-4 mr-2" />
                                        Gerar Parcelas
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => openDeleteDialog(contract)}
                                      className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
                                    >
                                      <Trash2 className="w-4 h-4 mr-2" />
                                      Remover
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        {/* A linha inteira abre a ficha do contrato — valor e
                            selo de parcelas inclusive; cliente, projeto, alça e
                            ⋮ ficam por cima. */}
                        <RowHit
                          to={{ kind: 'contrato', id: contract.id }}
                          label={`Abrir contrato ${contract.contract_number}`}
                        />
                      </Card>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      )}

      <ContractForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={createMutation.isPending || updateMutation.isPending}
        clients={clientsQuery.data ?? []}
        installmentsGenerated={Boolean(editing?.installments_generated)}
      />

      <GerarParcelasDialog
        contract={installmentsContract}
        onClose={() => setInstallmentsDialog(null)}
      />

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir contrato?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p>
                  Contrato {deleteDialog.contract?.contract_number}.
                </p>

                {deletePreview === null ? (
                  <p className="mt-3 text-sm">Conferindo o que está ligado a este contrato...</p>
                ) : deletePreview.blocks.length > 0 ? (
                  <>
                    <p className="mt-3 text-sm font-medium text-rose-700 dark:text-rose-400">
                      Não dá para excluir enquanto houver:
                    </p>
                    <ul className="list-disc pl-5 mt-2 text-sm space-y-1">
                      {deletePreview.blocks.map((block) => (
                        <li key={block.kind}>{describeBlock(block)}</li>
                      ))}
                    </ul>
                    <p className="mt-3 text-sm">
                      Resolva o que está na lista e tente de novo. Nada foi apagado.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-3 text-sm font-medium">Isto será apagado, sem volta:</p>
                    <ul className="list-disc pl-5 mt-2 text-sm space-y-1">
                      <li>O contrato</li>
                      {deletePreview.receivables > 0 && (
                        <li>{describeCount(deletePreview.receivables, 'parcela', 'parcelas')} do contrato</li>
                      )}
                      {deletePreview.projects > 0 && (
                        <li>{describeCount(deletePreview.projects, 'projeto', 'projetos')} deste contrato</li>
                      )}
                      {deletePreview.tasks > 0 && (
                        <li>{describeCount(deletePreview.tasks, 'cartão', 'cartões')} do Fluxo do Projeto</li>
                      )}
                      {deletePreview.diaryEntries > 0 && (
                        <li>
                          {describeCount(deletePreview.diaryEntries, 'registro', 'registros')} do Diário
                          do Projeto
                        </li>
                      )}
                    </ul>
                    {/* O cliente e a negociação ficam por decisão do usuário
                        ("menos o lead") — dizer isso evita a dúvida de quem
                        hesita em apagar por medo de perder o cadastro. */}
                    <p className="mt-3 text-sm text-muted-foreground">
                      O cadastro do cliente e a negociação no Pipeline não são apagados.
                    </p>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {/* `text-white` explícito: o token do botão inverte no tema escuro e
                rose-600 é escuro o bastante para texto branco nos dois. */}
            {/* Some quando algo impede: oferecer o botão seria oferecer um
                gesto que já se sabe que vai ser recusado. */}
            {deletePreview !== null && deletePreview.blocks.length === 0 && (
              <AlertDialogAction
                onClick={confirmDelete}
                className="bg-rose-600 text-white hover:bg-rose-700"
              >
                Excluir
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/*
        A CONFIRMAÇÃO DIZ O QUE VAI NASCER, e não só "tem certeza?".

        Quem arrasta para "Aprovado" está a um clique de criar um projeto e um
        cartão no Fluxo. "Deseja continuar?" não dá a essa pessoa nada em que
        pensar; a lista do que será criado dá.
      */}
      <AlertDialog
        open={approveDialog !== null}
        onOpenChange={(open) => {
          if (!open) setApproveDialog(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aprovar a proposta {approveDialog?.contract_number}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p>Aprovar não muda só a coluna. Isto será criado:</p>
                <ul className="list-disc pl-5 mt-2 text-sm space-y-1">
                  <li>
                    O projeto{' '}
                    <strong>
                      {(approveDialog?.project_name?.trim() &&
                        privateName('project', projectIdOf.get(approveDialog.id), approveDialog.project_name)) ||
                        privateName('client', approveDialog?.client?.id, approveDialog?.client?.name) ||
                        approveDialog?.contract_number}
                    </strong>{' '}
                    em Projetos
                  </li>
                  <li>O cartão inicial no Fluxo do Projeto</li>
                </ul>
                <p className="mt-3 text-sm text-muted-foreground">
                  Se o contrato já tiver projeto, ele é reaproveitado — nenhum segundo projeto é
                  criado.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = approveDialog
                if (!target) return
                setApproveDialog(null)
                handleApprove(target)
              }}
            >
              Aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
