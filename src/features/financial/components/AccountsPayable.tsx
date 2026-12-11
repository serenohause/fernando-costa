import { privateDescription, privateName } from '@/lib/privacy'
import { Sig, SigHighlight, useRealDataConfirm } from '@/components/shared/Sigilo'
import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import {
  AlertTriangle,
  ArrowUpCircle,
  Calendar,
  CheckCircle,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Repeat,
  Tag,
  Trash2,
  X as XIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase } from '@/components/shared/CountLine'
import DataTable, { type Column } from '@/components/shared/DataTable'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityLink, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import {
  ActiveFilterChips,
  DateBasisSwitch,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { useNavigation } from '@/components/shared/useNavigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { useProjects } from '@/features/projects/hooks'
import { formatCurrencyBRL, formatDateBR } from '@/lib/format'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { cardRecorteStatus, recorteId, type RecorteStatus } from '../recortes'
import FinancialStatCard from './FinancialStatCard'
import { presetToPeriod, rangeOf, todayLocal } from '@/lib/period'
import {
  EXPENSE_CATEGORY,
  FINANCIAL_STATUS,
  labelOf,
  type ExpenseCategory,
  type PayablePaymentMethod,
} from '@/lib/enums'
import {
  countFinancialByStatus,
  describeDatabaseError,
  filterFinancialByStatus,
  sortPayables,
  summarizeFinancial,
  useCreatePayable,
  useDeletePayable,
  useDeleteRecurringPayables,
  usePayableCount,
  useMarkPayablePaid,
  usePayableList,
  useRecurrenceGroupStats,
  useSetRecurrenceStatus,
  useUpdatePayable,
} from '../hooks'
import { exportPayablesPDF } from '../payables-pdf'
import AccountPayableForm, { toFormValues, type PayableFormValues } from './AccountPayableForm'
import DeleteRecurringDialog from './DeleteRecurringDialog'
import MarkAsPaidDialog from './MarkAsPaidDialog'
import type {
  DeleteRecurringOption,
  FinancialStatusFilter,
  PayableInput,
  PayableRow,
} from '../types'

/*
  Porta de projeto-original/src/pages/AccountsPayable.jsx.

  O cabeçalho, o botão de exportar PDF alinhado à direita, os quatro cartões de
  totais, o seletor de mês, o campo "Busca", os quatro botões de status com a
  contagem entre parênteses, o botão "Mostrar Recorrentes", as sete colunas da
  tabela, o menu de três pontos de cada linha e os três diálogos são os do
  original, na mesma ordem.

  OS BOTÕES DE STATUS SÃO OS DA PÁGINA, e não `FinancialFilters.tsx`: aquele
  componente não é importado por nenhuma página do original — é código pronto e
  desligado, com outra paleta e outro raio de borda. O que está no ar é isto
  aqui.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete (migration 0042):

  - Leitura é larga (`accounts_payable_select_active_collaborator`): qualquer
    colaborador ativo do escritório lê a carteira. Quem esconde Pagamentos da
    barra lateral é a permissão de menu, não a RLS.
  - Escrita é `can_edit_menu('payables')` — Diretor entra pelo atalho da 0019.
    Sem ela, a tela não desenha "Nova Conta" nem o menu de cada linha; exportar o
    PDF continua disponível, porque é leitura.

  O QUE O HOOK JÁ FAZ, E POR ISSO NÃO ESTÁ AQUI:

  - Mês, status, categoria e "só recorrentes" viram WHERE em `usePayables`. O
    original peneira a carteira inteira em memória a cada troca de filtro.
  - "Em atraso" vem de `is_overdue`, calculado pela view (migration 0043). O
    original repete a expressão em seis lugares, com dois critérios diferentes
    entre o cartão e o crachá.
  - `sortPayables` é aplicado AQUI: vencimento crescente, igual a Recebíveis
    (decisão do usuário em 2026-12-10; o original punha "Folha" no fim).

  O QUE NÃO FOI PORTADO, E POR QUÊ:

  1. A "correção automática de datas" (linhas 64-115): um efeito que, ao abrir a
     tela, varria a lista atrás de data com timestamp e REESCREVIA as linhas
     encontradas, avisando por toast. As colunas são `date` desde a migration
     0041 — não existe timestamp para aparar, e um UPDATE em massa disparado por
     abrir uma tela não é algo que se porta por precaução.
  2. `base44.auth.me()` para carimbar quem pagou (linhas 53-57 e 362-364). As
     três colunas de auditoria não existem no schema nem na entidade do base44 —
     ver `useMarkPayablePaid`.
  3. A consulta de `clients` (linhas 122-125), cujo resultado nenhuma linha desta
     página lê.

  OS CARTÕES somam a lista JÁ FILTRADA, inclusive pelo status: com "Pago"
  selecionado, "Previsto" e "Em atraso" mostram zero. É o que o original faz
  (linhas 504-525).

  "PREVISTO" É NÃO PAGO E AINDA NÃO VENCIDO (`status.ts`), disjunto de "Em
  atraso" — decisão do usuário em 2026-12-10. Antes, herdado do original, era
  "não pago", vencido ou não, e a conta vencida contava nos dois. Chips e
  cartões agora somam: Todos = Em atraso + Previsto + Pago.

  O PADRÃO DE FILTRO (prototypes/filtros.html), igual ao de Recebíveis, que é a
  tela-irmã: busca em fornecedor e projeto (no banco, sem acento), período por
  vencimento com Próximos 7/30 e setas de mês (padrão "Este mês"), Filtros com
  Projeto e "Recorrentes" (o antigo botão "Mostrar Recorrentes"), chips Todos /
  Em atraso / Previsto / Pago e Exportar PDF à direita deles. As CONTAGENS dos
  chips deixaram de herdar o recorte do próprio status (antes, com "Pago"
  selecionado, "Todos" mostrava o número dos pagos): agora respeitam busca,
  período e Filtros, e não o status — decisão do protótipo. Tudo na URL.
  "Vencimento | Pagamento" no topo do Período (`?por=pagamento`) troca a data
  que o período recorta.

  A JANELA DE DETALHE (prototypes/janelas.html): a linha abre a ficha da conta,
  e a descrição é o link dela (o alvo do teclado). Cada cartão de total abre o
  recorte do que somou: o filtro inteiro da tela (período e a data dele, busca,
  Projeto, Recorrentes) cruzado com o chip de status (`cardRecorteStatus`).
*/
const STATUS_RECORTE: Record<StatusParam, RecorteStatus> = {
  all: 'all',
  atraso: 'overdue',
  previsto: 'pending',
  pago: 'paid',
}

const DATE_BASIS = [
  { value: 'vencimento', label: 'Vencimento' },
  { value: 'pagamento', label: 'Pagamento' },
] as const

const STATUS_PARAMS = ['all', 'atraso', 'previsto', 'pago'] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase, e não ganha "de M". Conta, não
   soma — os cartões de total logo abaixo já dizem o valor. */
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  all: ['conta a pagar', 'contas a pagar'],
  atraso: ['conta em atraso', 'contas em atraso'],
  previsto: ['conta prevista', 'contas previstas'],
  pago: ['conta paga', 'contas pagas'],
}

const STATUS_OF: Record<StatusParam, FinancialStatusFilter> = {
  all: 'all',
  atraso: 'overdue',
  previsto: 'pending',
  pago: 'paid',
}

const STATUS_LABEL: Record<StatusParam, string> = {
  all: 'Todos',
  atraso: 'Em atraso',
  previsto: 'Previsto',
  pago: 'Pago',
}

const FILTER_SCHEMA = z.object({
  q: z.string(),
  projeto: z.guid(),
  recorrentes: z.boolean(),
  status: z.enum(STATUS_PARAMS),
  /* `?por=pagamento`: o período recorta pela data de PAGAMENTO (o link "Ver na
     tela" do recorte "Pago" da janela de detalhe). Sem o parâmetro, vencimento. */
  por: z.enum(['pagamento']),
})

const FILTER_DEFAULTS = {
  q: '',
  projeto: '',
  recorrentes: false as boolean,
  status: 'all' as string,
  por: '' as string,
}

const PERIOD_OPTIONS = { future: true, all: true }

/*
  As cores de categoria (AccountsPayable.jsx:709-720), indexadas pelo valor do
  banco em vez do rótulo em português.

  "Escritório" (slate) e "Outros" (gray) são as duas neutras do original e
  chegam ao mesmo token: slate-50 e gray-50 diferem em menos de um por cento de
  luminância, e manter duas escalas cinza cravadas na classe é justamente o que
  o `@theme` existe para não ter.
*/
const CATEGORY_STYLES: Record<ExpenseCategory, string> = {
  payroll:
    'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  taxes:
    'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900',
  office: 'bg-elevated text-soft border-border',
  software:
    'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-400 border-violet-200 dark:border-violet-900',
  marketing:
    'bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-400 border-pink-200 dark:border-pink-900',
  travel:
    'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900',
  contractors:
    'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900',
  materials:
    'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-900',
  equipment:
    'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-400 border-cyan-200 dark:border-cyan-900',
  other: 'bg-elevated text-soft border-border',
}


export default function AccountsPayable() {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PayableRow | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; account: PayableRow | null }>({
    open: false,
    account: null,
  })
  const [deleteRecurringDialog, setDeleteRecurringDialog] = useState<{
    open: boolean
    account: PayableRow | null
  }>({ open: false, account: null })
  const [markAsPaidDialog, setMarkAsPaidDialog] = useState<{
    open: boolean
    account: PayableRow | null
  }>({ open: false, account: null })

  const { saveOrigin } = useNavigation()
  const { canEdit } = useMenuPermissions('payables')

  useEffect(() => {
    saveOrigin()
  }, [saveOrigin])

  const today = todayLocal()
  const periodDefault = useMemo(() => presetToPeriod('este-mes', today), [today])
  const periodConfig = useMemo(() => ({ default: periodDefault, options: PERIOD_OPTIONS }), [periodDefault])
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, periodConfig)
  const period = filter.period ?? periodDefault
  const statusParam = filter.values.status as StatusParam
  const statusFilter = STATUS_OF[statusParam]

  const porPagamento = filter.values.por === 'pagamento'
  const openDetail = useOpenDetail()

  /* O recorte de cada cartão: o filtro da tela cruzado com o chip. */
  const cardRef = (card: RecorteStatus): DetailRef | null => {
    const status = cardRecorteStatus(STATUS_RECORTE[statusParam], card)
    if (!status) return null
    return {
      kind: 'recorte',
      id: recorteId(
        {
          side: 'pagar',
          status,
          period,
          dateBy: porPagamento ? 'payment' : 'due',
          scopeProjectId: filter.values.projeto,
          search: filter.values.q,
          recurringOnly: filter.values.recorrentes,
        },
        today,
      ),
    }
  }

  const listFilters = useMemo(
    () => ({
      range: rangeOf(period, today),
      search: filter.values.q.trim(),
      projectId: filter.values.projeto,
      recurringOnly: filter.values.recorrentes,
      dateBy: porPagamento ? ('payment' as const) : ('due' as const),
    }),
    [period, today, filter.values.q, filter.values.projeto, filter.values.recorrentes, porPagamento],
  )

  const payablesQuery = usePayableList(listFilters)
  const hasAnyQuery = usePayableCount()

  /*
    O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html): busca e Filtros
    estreitam; período (com a data de referência) e chip não. M é contado no
    banco com o mesmo período e o mesmo chip, sem busca e sem Filtros.
  */
  const narrowed = Boolean(listFilters.search || listFilters.projectId || listFilters.recurringOnly)
  const totalQuery = usePayableCount(
    { range: listFilters.range, dateBy: listFilters.dateBy, status: statusFilter },
    narrowed,
  )
  const projectsQuery = useProjects()

  /*
    Os dois números do diálogo de exclusão de recorrência vêm do BANCO, sobre a
    série inteira (`useRecurrenceGroupStats`) — antes eram contados em memória
    sobre o mês carregado, e o aviso sub-relatava o que a exclusão apaga. O grupo
    é `recurrence_parent_id || id`, um nível só, como no original.
  */
  const recurringTarget = deleteRecurringDialog.account
  const recurringGroupQuery = useRecurrenceGroupStats(
    recurringTarget ? (recurringTarget.recurrence_parent_id ?? recurringTarget.id) : null,
  )
  const recurringCounts = recurringGroupQuery.data ?? { futureCount: 0, paidCount: 0 }

  const payables = useMemo(() => payablesQuery.data ?? [], [payablesQuery.data])

  /* Busca, período e Filtros já vieram do banco; o chip de status recorta aqui,
     sobre a lista completa do recorte, e as contagens dos chips saem dela. */
  const chipCounts = useMemo(() => countFinancialByStatus(payables), [payables])
  const visiblePayables = useMemo(
    () => sortPayables(filterFinancialByStatus(payables, statusFilter)),
    [payables, statusFilter],
  )

  const stats = useMemo(() => summarizeFinancial(visiblePayables), [visiblePayables])

  const projectOptions = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .map((project) => ({ value: project.id, label: privateName('project', project.id, project.name) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    [projectsQuery.data],
  )
  const projectName = projectOptions.find((o) => o.value === filter.values.projeto)?.label ?? ''

  const clearPopoverFilters = () => filter.set({ projeto: '', recorrentes: false })

  const filterFields: FilterField[] = [
    {
      type: 'combo',
      key: 'projeto',
      label: 'Projeto',
      all: 'Todos projetos',
      options: projectOptions,
      value: filter.values.projeto,
      onChange: (projeto) => filter.set({ projeto }),
      emptyText: 'Nenhum projeto com esse nome',
    },
    {
      type: 'switch',
      key: 'recorrentes',
      label: 'Recorrentes',
      hint: 'Desligado, a lista mostra todas as contas.',
      hintOn: 'Mostrando só as contas recorrentes.',
      value: filter.values.recorrentes,
      onChange: (recorrentes) => filter.set({ recorrentes }),
    },
  ]

  const activeFilters: ActiveFilter[] = [
    ...(filter.values.projeto
      ? [{ key: 'projeto', label: 'Projeto', value: projectName, onRemove: () => filter.set({ projeto: '' }) }]
      : []),
    ...(filter.values.recorrentes
      ? [{ key: 'recorrentes', label: 'Recorrentes', onRemove: () => filter.set({ recorrentes: false }) }]
      : []),
    ...(porPagamento
      ? [{ key: 'por', label: 'Período', value: 'por pagamento', onRemove: () => filter.set({ por: '' }) }]
      : []),
  ]

  const createMutation = useCreatePayable()
  const updateMutation = useUpdatePayable()
  const deleteMutation = useDeletePayable()
  const deleteRecurringMutation = useDeleteRecurringPayables()
  const markAsPaidMutation = useMarkPayablePaid()
  const recurrenceStatusMutation = useSetRecurrenceStatus()

  /* Referência estável de propósito: o formulário reinicia quando `initialData`
     muda, e recriar o objeto a cada render apagaria o que está sendo digitado. */
  const formInitialData = useMemo<PayableFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSubmit = (input: PayableInput, updateAll: boolean) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input, current: editing, updateAll },
        {
          onSuccess: (result) => {
            closeForm()
            toast.success(
              result.updatedCount > 1
                ? `${result.updatedCount} pagamentos recorrentes atualizados!`
                : 'Conta atualizada com sucesso!',
            )
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    createMutation.mutate(input, {
      onSuccess: () => {
        closeForm()
        toast.success(
          input.is_recurring
            ? 'Pagamento recorrente criado! Lançamentos futuros gerados automaticamente.'
            : 'Conta criada com sucesso!',
        )
      },
      onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
    })
  }

  const handleEdit = (account: PayableRow) => {
    setEditing(account)
    setFormOpen(true)
  }

  /* Recorrente — a linha-mãe ou uma ocorrência dela — pergunta o que apagar. O
     resto vai direto para a confirmação simples (linhas 398-408). */
  const handleDelete = (account: PayableRow) => {
    if (account.is_recurring || account.recurrence_parent_id) {
      setDeleteRecurringDialog({ open: true, account })
      return
    }
    setDeleteDialog({ open: true, account })
  }

  const confirmDelete = () => {
    const target = deleteDialog.account
    if (!target) return

    deleteMutation.mutate(target.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, account: null })
        toast.success('Conta excluída com sucesso!')
      },
      onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
    })
  }

  const confirmDeleteRecurring = (option: DeleteRecurringOption) => {
    const target = deleteRecurringDialog.account
    if (!target) return

    deleteRecurringMutation.mutate(
      { account: target, option },
      {
        onSuccess: () => {
          setDeleteRecurringDialog({ open: false, account: null })
          toast.success(
            option === 'single'
              ? 'Lançamento excluído. Recorrência mantida.'
              : 'Recorrência encerrada e pagamentos futuros excluídos.',
          )
        },
        onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
      },
    )
  }

  const confirmMarkAsPaid = (paymentMethod?: PayablePaymentMethod) => {
    const target = markAsPaidDialog.account
    if (!target) return

    markAsPaidMutation.mutate(
      { account: target, paymentMethod },
      {
        onSuccess: () => {
          setMarkAsPaidDialog({ open: false, account: null })
          toast.success('Pagamento marcado como pago com sucesso!')
        },
        onError: (error) => toast.error('Erro ao marcar como pago: ' + describeDatabaseError(error)),
      },
    )
  }

  const changeRecurrence = (
    account: PayableRow,
    status: 'active' | 'paused' | 'ended',
    message: string,
  ) => {
    recurrenceStatusMutation.mutate(
      { id: account.id, status },
      {
        onSuccess: () => toast.success(message),
        onError: (error) => toast.error('Erro ao alterar recorrência: ' + describeDatabaseError(error)),
      },
    )
  }

  /* Modo privacidade: o PDF sai com dado real, com confirmação antes (decisão 7). */
  const pdfConfirm = useRealDataConfirm()
  const handleExportPDF = () => pdfConfirm.confirm(exportPDF)
  const exportPDF = () => {
    exportPayablesPDF({
      rows: visiblePayables,
      total: stats.total,
      statusFilter,
      period,
      today,
    })
    toast.success('PDF exportado com sucesso')
  }

  /* A linha que leva o `data-tour` do tour guiado. */
  const firstRowId = visiblePayables[0]?.id

  const columns: Column<PayableRow>[] = [
    {
      header: 'Descrição',
      cell: (row) => (
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              row.is_overdue
                ? 'bg-gradient-to-br from-rose-100 to-rose-200 dark:from-rose-950/40 dark:to-rose-900/40'
                : row.is_recurring
                  ? 'bg-gradient-to-br from-blue-100 to-blue-200 dark:from-blue-950/40 dark:to-blue-900/40'
                  : 'bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-950/40 dark:to-amber-900/40'
            }`}
          >
            {row.is_overdue ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            ) : row.is_recurring ? (
              <Repeat className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            ) : (
              <ArrowUpCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-medium text-foreground">
                <EntityLink to={{ kind: 'conta-pagar', id: row.id }}>
                  <Sig>{privateDescription(row.description)}</Sig>
                </EntityLink>
              </p>
              {row.is_recurring && (
                <Badge
                  variant="outline"
                  className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900 text-xs"
                >
                  <Repeat className="w-3 h-3 mr-1" />
                  Recorrente
                </Badge>
              )}
              {row.recurrence_parent_id && (
                <Badge variant="outline" className="bg-elevated text-soft border-border text-xs">
                  Gerado
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              <SigHighlight kind="supplier" id={null} text={row.supplier_name} query={filter.values.q} />
            </p>
          </div>
        </div>
      ),
    },
    {
      header: 'Categoria',
      cell: (row) => (
        <Badge variant="outline" className={CATEGORY_STYLES[row.category]}>
          <Tag className="w-3 h-3 mr-1" />
          {labelOf(EXPENSE_CATEGORY, row.category)}
        </Badge>
      ),
    },
    {
      header: 'Vencimento',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-faint" />
          <span className={row.is_overdue ? 'text-rose-600 dark:text-rose-400 font-medium' : ''}>
            {formatDateBR(row.due_date)}
          </span>
        </div>
      ),
    },
    {
      header: 'Pago Data',
      cell: (row) => {
        if (!row.payment_date || row.status !== 'paid') {
          return <span className="text-faint">-</span>
        }

        return (
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500" />
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              {formatDateBR(row.payment_date)}
            </span>
          </div>
        )
      },
    },
    {
      header: 'Valor',
      cell: (row) => (
        <span className="font-semibold text-foreground">
          <Sig>{formatCurrencyBRL(row.value)}</Sig>
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <StatusBadge status={row.is_overdue ? 'Em atraso' : labelOf(FINANCIAL_STATUS, row.status)} />
      ),
    },
    {
      header: '',
      /* Quem não pode editar vê a lista sem os botões de ação: todos os itens
         deste menu são escrita. */
      cell: (row) =>
        canEdit ? (
          /* O clique no menu não pode abrir a ficha atrás dele: a linha inteira
             é clicável, e o gatilho (e os itens, pelo portal) vivem dentro dela. */
          <div onClick={(evento) => evento.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  data-tour={row.id === firstRowId ? 'payables-menu' : undefined}
                >
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* Editar sempre primeiro */}
                <DropdownMenuItem onClick={() => handleEdit(row)}>
                  <Pencil className="w-4 h-4 mr-2" />
                  {row.recurrence_parent_id ? 'Editar este lançamento' : 'Editar'}
                </DropdownMenuItem>

                {/* Marcar como Pago - sempre mostrar se não estiver pago */}
                {row.status !== 'paid' && (
                  <DropdownMenuItem onClick={() => setMarkAsPaidDialog({ open: true, account: row })}>
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Marcar como Pago
                  </DropdownMenuItem>
                )}

                {/* Ações de recorrência */}
                {row.is_recurring && (
                  <>
                    <DropdownMenuSeparator />
                    {row.recurrence_status === 'active' && (
                      <DropdownMenuItem
                        onClick={() => changeRecurrence(row, 'paused', 'Recorrência pausada')}
                      >
                        <Pause className="w-4 h-4 mr-2" />
                        Pausar Recorrência
                      </DropdownMenuItem>
                    )}
                    {row.recurrence_status === 'paused' && (
                      <DropdownMenuItem
                        onClick={() => changeRecurrence(row, 'active', 'Recorrência reativada')}
                      >
                        <Play className="w-4 h-4 mr-2" />
                        Reativar Recorrência
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onClick={() => changeRecurrence(row, 'ended', 'Recorrência encerrada')}
                      className="text-orange-600 dark:text-orange-400"
                    >
                      <XIcon className="w-4 h-4 mr-2" />
                      Encerrar Recorrência
                    </DropdownMenuItem>
                  </>
                )}

                {/* Excluir sempre por último */}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => handleDelete(row)}
                  className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {row.is_recurring ? 'Excluir Modelo' : 'Excluir'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null,
    },
  ]

  return (
    <div>
      {pdfConfirm.dialog}
      <PageHeader
        title="Contas a Pagar"
        count={{
          loading: payablesQuery.isLoading || (narrowed && totalQuery.isLoading),
          error: payablesQuery.isError || (narrowed && totalQuery.isError),
          line: countPhrase(visiblePayables.length, narrowed ? totalQuery.data : null, STATUS_NOUN[statusParam]),
        }}
        actionTour="payables-new"
        actionLabel={canEdit ? 'Nova Conta' : undefined}
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        tools={
          <FilterBar label="Filtrar Contas a Pagar">
            <SearchInput
              value={filter.values.q}
              onChange={(q) => filter.set({ q })}
              searchIn="fornecedor, projeto"
              dataTour="payables-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy={porPagamento ? 'por pagamento' : 'por vencimento'}
              today={today}
              dataTour="payables-period"
              header={
                <DateBasisSwitch
                  label="Data do período"
                  value={porPagamento ? 'pagamento' : 'vencimento'}
                  options={DATE_BASIS}
                  onChange={(basis) => filter.set({ por: basis === 'pagamento' ? 'pagamento' : '' })}
                />
              }
            />
            <FiltersPopover
              fields={filterFields}
              title="Contas a Pagar"
              resultCount={visiblePayables.length}
              onClear={clearPopoverFilters}
              dataTour="payables-filters"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="payables-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['conta', 'contas']}
        chips={[
          { key: 'all', label: 'Todos', count: chipCounts.all },
          { key: 'atraso', label: 'Em atraso', tone: 'rose', count: chipCounts.overdue },
          { key: 'previsto', label: 'Previsto', tone: 'blue', count: chipCounts.pending },
          { key: 'pago', label: 'Pago', tone: 'emerald', count: chipCounts.paid },
        ]}
        aside={
          <Button
            variant="outline"
            onClick={handleExportPDF}
            disabled={visiblePayables.length === 0}
            aria-label="Exportar PDF"
            className="h-9 gap-2 bg-card"
            data-tour="payables-export"
          >
            {/* O ícone é o SVG solto do original (linhas 929-931), e não um Lucide
                parecido. */}
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <span className="max-sm:hidden">Exportar PDF</span>
          </Button>
        }
      />

      <ActiveFilterChips
        items={activeFilters}
        onClear={() => filter.set({ projeto: '', recorrentes: false, por: '' })}
      />

      {/* Stats */}
      <div data-tour="payables-stats" className="grid grid-cols-2 md:grid-cols-4 gap-4 max-sm:gap-3 mb-6">
        <FinancialStatCard
          label="Total"
          dica="cp-total"
          value={formatCurrencyBRL(stats.total)}
          valueClassName="text-foreground"
          to={cardRef('all')}
          hint={`Total ${formatCurrencyBRL(stats.total)}: ver as contas da lista`}
        />
        <FinancialStatCard
          label="Pago"
          dica="cp-pago"
          value={formatCurrencyBRL(stats.paid)}
          valueClassName="text-emerald-600 dark:text-emerald-400"
          to={cardRef('paid')}
          hint={`Pago ${formatCurrencyBRL(stats.paid)}: ver as contas pagas`}
        />
        <FinancialStatCard
          label="Previsto"
          dica="cp-previsto"
          value={formatCurrencyBRL(stats.pending)}
          valueClassName="text-blue-600 dark:text-blue-400"
          to={cardRef('pending')}
          hint={`Previsto ${formatCurrencyBRL(stats.pending)}: ver as contas previstas`}
        />
        <FinancialStatCard
          label="Em atraso"
          dica="cp-atraso"
          value={formatCurrencyBRL(stats.overdue)}
          valueClassName="text-rose-600 dark:text-rose-400"
          to={cardRef('overdue')}
          hint={`Em atraso ${formatCurrencyBRL(stats.overdue)}: ver as contas em atraso`}
        />
      </div>

      {/*
        Quatro estados, e DOIS vazios diferentes — como no original (linhas
        1043-1058). "Nenhuma conta a pagar" é o escritório sem nenhuma despesa
        cadastrada, e pede cadastro (`usePayableCount`); o vazio do recorte
        pede mudar o filtro, e é o do padrão de filtro (FilterEmptyState).

        O que o original NÃO tem é o de erro: lá, falha de leitura deixa a tela
        idêntica a "não há despesa nenhuma".
      */}
      {payablesQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar as contas a pagar"
          description="A lista de despesas não pôde ser lida agora."
          error={payablesQuery.error}
          onRetry={() => {
            void payablesQuery.refetch()
          }}
        />
      ) : hasAnyQuery.data === 0 && !payablesQuery.isLoading ? (
        <EmptyState
          icon={ArrowUpCircle}
          title="Nenhuma conta a pagar"
          description="Adicione despesas para controlar os pagamentos."
          actionLabel={canEdit ? 'Adicionar Conta' : undefined}
          onAction={canEdit ? () => setFormOpen(true) : undefined}
        />
      ) : !payablesQuery.isLoading && visiblePayables.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(filter.values.q),
            periodBit(period, today),
            porPagamento && period.k !== 'all' ? 'a data de pagamento' : null,
            projectName ? `projeto ${projectName}` : null,
            filter.values.recorrentes ? 'só recorrentes' : null,
            statusParam !== 'all' ? `o status ${STATUS_LABEL[statusParam]}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <DataTable
          columns={columns}
          data={visiblePayables}
          isLoading={payablesQuery.isLoading}
          emptyMessage="Nenhuma conta encontrada com os filtros aplicados"
          onRowClick={(row) => openDetail({ kind: 'conta-pagar', id: row.id })}
        />
      )}

      <AccountPayableForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={createMutation.isPending || updateMutation.isPending}
        projects={projectsQuery.data ?? []}
      />

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conta?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta conta? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {/* `text-white` explícito: o token do botão inverte no tema escuro e
                rose-600 é escuro o bastante para texto branco nos dois. */}
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {recurringTarget && (
        <DeleteRecurringDialog
          open={deleteRecurringDialog.open}
          onClose={() => setDeleteRecurringDialog({ open: false, account: null })}
          onConfirm={confirmDeleteRecurring}
          futureCount={recurringCounts.futureCount}
          paidCount={recurringCounts.paidCount}
          /* Enquanto a exclusão está no ar o botão de confirmar fica travado: o
             diálogo não fecha sozinho no clique, e o segundo clique excluía de
             novo. */
          isLoading={deleteRecurringMutation.isPending}
        />
      )}

      {/* Modal Marcar como Pago */}
      <MarkAsPaidDialog
        open={markAsPaidDialog.open}
        onClose={() => setMarkAsPaidDialog({ open: false, account: null })}
        onConfirm={confirmMarkAsPaid}
        account={markAsPaidDialog.account}
        isLoading={markAsPaidMutation.isPending}
      />
    </div>
  )
}
