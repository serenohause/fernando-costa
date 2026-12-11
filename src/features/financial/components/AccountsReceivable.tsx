import { privateName } from '@/lib/privacy'
import { Sig, useRealDataConfirm } from '@/components/shared/Sigilo'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import {
  AlertTriangle,
  ArrowDownCircle,
  Calendar,
  CheckCircle,
  Landmark,
  MoreVertical,
  Pencil,
  Receipt,
  Trash2,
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
  Highlight,
  FiltersPopover,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type FilterField,
} from '@/components/shared/filter-bar'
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
import { useCobrancasPorParcela } from '@/features/asaas/cobranca'
import { LinhaDaCobranca } from '@/features/asaas/components/CobrancaSituacao'
import PainelDaCobranca from '@/features/asaas/components/PainelDaCobranca'
import { useClient, useClients } from '@/features/crm/hooks'
import { useContracts } from '@/features/contracts/hooks'
import { useProjects } from '@/features/projects/hooks'
import { FINANCIAL_STATUS, labelOf } from '@/lib/enums'
import { formatCurrencyBRL } from '@/lib/format'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { presetToPeriod, rangeOf, todayLocal } from '@/lib/period'
import {
  countFinancialByStatus,
  describeDatabaseError,
  filterFinancialByStatus,
  summarizeFinancial,
  useCreateReceivable,
  useCreateReceivableInstallments,
  useDeleteReceivable,
  useReceivableCount,
  useReceivableList,
  useUpdateReceivable,
} from '../hooks'
import { exportReceivablesPDF } from '../receivable-pdf'
import { cardRecorteStatus, recorteId, type RecorteStatus } from '../recortes'
import FinancialStatCard from './FinancialStatCard'
import { useBaixaDeParcela } from './BaixaDeParcela'
import AccountReceivableForm, {
  toFormValues,
  type ReceivableFormValues,
  type ReceivableSubmit,
} from './AccountReceivableForm'
import type { FinancialStatusFilter, ReceivableInput, ReceivableRow } from '../types'

/*
  Porta de projeto-original/src/pages/AccountsReceivable.jsx.

  O cabeçalho, o botão "Exportar PDF" alinhado à direita, os quatro cartões de
  total, o seletor de mês, o campo de cliente, a fileira de botões de status, a
  tabela de seis colunas com o quadrado colorido na descrição, o menu de três
  pontos e o diálogo de exclusão são os do original, na mesma ordem e com o mesmo
  espaçamento.

  OS BOTÕES DE STATUS SÃO DESENHADOS AQUI, inline, e não pelo
  `components/FinancialFilters.tsx`: no original o componente
  `financial/FinancialFilters.jsx` existe e NENHUMA página o importa — as duas
  telas do financeiro desenham a própria fileira. O que está no ar é esta.

  DE ONDE VEM CADA NÚMERO — e é a diferença que mais importa em relação ao
  original:

  - O recorte de MÊS e o de STATUS viram WHERE (`useReceivables`), em vez de
    peneirar a carteira inteira em memória a cada troca de mês.
  - "Em atraso" é `is_overdue`, calculado pela view (migrations 0043/0046). O
    original calcula atraso em seis lugares, e dois deles discordam entre si: a
    soma do cartão compara com "agora" e a contagem do crachá compara com
    meia-noite, então cartão e botão mostram números diferentes por algumas horas
    por dia.
  - Os cartões somam a lista JÁ FILTRADA, inclusive pelo filtro de texto, como no
    original: com "Recebido" selecionado, "Total" passa a ser o total recebido e
    "Previsto" vira zero.

  O FILTRO DE CLIENTE CONTINUA EM MEMÓRIA, como no original: mínimo de dois
  caracteres, sem acento, sobre o nome do cliente e o do projeto. Ele roda ANTES
  de somar os cartões, porque é o que a tabela mostra.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete (migration 0042):

  - Leitura é larga: qualquer colaborador ativo do escritório lê a carteira. A
    permissão de menu só ESCONDE "Recebíveis" da barra lateral — ela não barra
    quem digita a URL na mão, e a carteira inteira carrega. É o comportamento do
    original, confirmado com o usuário: as entidades do base44 não têm restrição
    de leitura, e AccountsReceivable.jsx não checa permissão em lugar nenhum.
    Nenhuma trava compensatória foi prometida aqui — se um dia o escritório
    quiser financeiro só para alguns papéis, o lugar é a policy de SELECT, não
    esta tela.
  - Escrita é `can_edit` no menu `receivables` OU ser Diretor. Sem isso, some o
    botão de criar, some o menu de três pontos de cada linha, e o vazio deixa de
    oferecer cadastro. Quem autoriza de verdade continua sendo o banco: os hooks
    conferem se a linha foi mesmo afetada, porque UPDATE e DELETE barrados pela
    policy não levantam erro — só não alcançam a linha.
*/


/*
  O PADRÃO DE FILTRO (prototypes/filtros.html), no lugar do MonthYearFilter, do
  campo "Cliente" e da fileira de botões coloridos.

  - Busca em cliente e projeto, no banco e sem acento (`useReceivableList`).
  - Período por VENCIMENTO, com Próximos 7/30 e setas de mês; o padrão é "Este
    mês", que é o recorte que a tela sempre abriu.
  - Filtros: Projeto (select com busca, projetos do escritório).
  - Chips Todos / Em atraso / Previsto / Recebido. A contagem respeita busca,
    período e Projeto, e NÃO o próprio status — antes ela contava a lista já
    recortada pelo status, e "Todos" mostrava o número de "Em atraso" depois
    do clique. Os RECORTES de cada chip estão em `status.ts` e são disjuntos:
    "Previsto" é não pago E ainda não vencido (decisão do usuário em
    2026-12-10; antes, herdado do original, era "não pago", vencido ou não, e
    a parcela vencida contava em "Previsto" e em "Em atraso"). Os três chips
    somam "Todos".
  - Os cartões de total somam o que a tabela mostra, como antes.
  - Tudo isso mora na URL (`?q=…&periodo=…&projeto=…&status=…`).
  - "Vencimento | Pagamento" no topo do Período (`?por=pagamento`): qual data o
    período recorta.

  A JANELA DE DETALHE (prototypes/janelas.html): a linha abre a ficha da
  parcela — o painel da cobrança, que a linha abria antes, é o "Ver cobrança" /
  "Gerar cobrança" do rodapé da ficha, e continua no menu de três pontos. A
  descrição é o link da ficha (o alvo do teclado: a linha da tabela não entra
  no Tab); cliente e projeto abrem a ficha deles. Cada cartão de total abre o
  recorte do que ele somou — o filtro inteiro da tela (período e a data dele,
  busca, Projeto) cruzado com o chip de status (`cardRecorteStatus`).
*/
const STATUS_RECORTE: Record<StatusParam, RecorteStatus> = {
  all: 'all',
  atraso: 'overdue',
  previsto: 'pending',
  recebido: 'paid',
}

const DATE_BASIS = [
  { value: 'vencimento', label: 'Vencimento' },
  { value: 'pagamento', label: 'Pagamento' },
] as const
const STATUS_PARAMS = ['all', 'atraso', 'previsto', 'recebido'] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase, e não ganha "de M". Conta, não
   soma — os cartões de total logo abaixo já dizem o valor. */
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  all: ['conta a receber', 'contas a receber'],
  atraso: ['conta em atraso', 'contas em atraso'],
  previsto: ['conta prevista', 'contas previstas'],
  recebido: ['conta recebida', 'contas recebidas'],
}

const STATUS_OF: Record<StatusParam, FinancialStatusFilter> = {
  all: 'all',
  atraso: 'overdue',
  previsto: 'pending',
  recebido: 'paid',
}

const FILTER_SCHEMA = z.object({
  q: z.string(),
  projeto: z.guid(),
  status: z.enum(STATUS_PARAMS),
  /* `?por=pagamento`: o período recorta pela data de PAGAMENTO (o link "Ver na
     tela" do recorte "Recebido" da janela de detalhe). Sem o parâmetro,
     vencimento. */
  por: z.enum(['pagamento']),
  /* `?cliente=<id>`: o "Abrir em Contas a Receber" do detalhe do cliente. As
     parcelas DELE pela régua de `belongsToClient`, e não a busca pelo nome —
     "Ana Rocha" casava "Luana Rocha". Não tem campo em "Filtros": aparece como
     chip, que é por onde se tira. */
  cliente: z.guid(),
})

const FILTER_DEFAULTS = { q: '', projeto: '', status: 'all' as string, por: '' as string, cliente: '' }

const PERIOD_OPTIONS = { future: true, all: true }

export default function AccountsReceivable() {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ReceivableRow | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{
    open: boolean
    account: ReceivableRow | null
  }>({ open: false, account: null })
  /*
    O PAINEL DA COBRANÇA: qual parcela e se está aberto, separados de propósito.

    Só o `id` é guardado, e a linha é reencontrada na lista a cada render: a
    parcela muda embaixo do painel (a emissão invalida a lista, e o aviso do
    Asaas pode baixá-la enquanto ele está aberto), e um objeto congelado aqui
    mostraria o estado de antes. O `id` sobrevive ao fechamento para o painel
    poder sair da tela com a própria animação, como o diálogo de exclusão acima.
  */
  const [painel, setPainel] = useState<{ open: boolean; id: string | null }>({
    open: false,
    id: null,
  })
  const { canEdit } = useMenuPermissions('receivables')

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
          side: 'receber',
          status,
          period,
          dateBy: porPagamento ? 'payment' : 'due',
          scopeProjectId: filter.values.projeto,
          scopeClientId: filter.values.cliente,
          search: filter.values.q,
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
      dateBy: porPagamento ? ('payment' as const) : ('due' as const),
      clientId: filter.values.cliente || undefined,
    }),
    [period, today, filter.values.q, filter.values.projeto, porPagamento, filter.values.cliente],
  )
  const receivablesQuery = useReceivableList(listFilters)
  const hasAnyQuery = useReceivableCount()

  /*
    O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html): busca e Filtros
    estreitam; período (com a data de referência) e chip não. M é contado no
    banco com o mesmo período e o mesmo chip, sem busca e sem Filtros.
  */
  const narrowed = Boolean(listFilters.search || listFilters.projectId)
  const totalQuery = useReceivableCount(
    { range: listFilters.range, dateBy: listFilters.dateBy, status: statusFilter },
    narrowed,
  )

  /*
    AS COBRANÇAS VIVAS DO ASAAS, indexadas pela parcela, e UMA consulta para dois
    usos: a segunda linha da coluna Status (protótipo, seção 7) e a pergunta que
    "Marcar como Pago" faz antes de baixar uma parcela com cobrança aberta. O
    painel da cobrança lê a mesma chave de cache e não busca de novo. Escritório
    sem Asaas recebe mapa vazio, e nada nesta tela muda.
  */
  const cobrancasQuery = useCobrancasPorParcela()

  const clientsQuery = useClients('')
  const projectsQuery = useProjects()
  const contractsQuery = useContracts()

  const createMutation = useCreateReceivable()
  const createInstallmentsMutation = useCreateReceivableInstallments()
  const updateMutation = useUpdateReceivable()
  const deleteMutation = useDeleteReceivable()
  /* "Marcar como Pago" com a pergunta da cobrança aberta no Asaas
     (BaixaDeParcela.tsx, que a ficha da parcela também usa). */
  const baixa = useBaixaDeParcela()

  /*
    A ordem já vem do hook: vencimento crescente, desempate por criação
    (`compareReceivables`, decisão do usuário em 2026-12-10 — o original,
    `sortedReceivables` nas linhas 219-226, punha os mais recentes primeiro por
    data de criação). Busca, período e Projeto também; o que sobra para a tela
    é o chip de status, sobre a lista completa do recorte.
  */
  const baseRows = useMemo(() => receivablesQuery.data ?? [], [receivablesQuery.data])
  const chipCounts = useMemo(() => countFinancialByStatus(baseRows), [baseRows])
  const visibleRows = useMemo(
    () => filterFinancialByStatus(baseRows, statusFilter),
    [baseRows, statusFilter],
  )

  const stats = useMemo(() => summarizeFinancial(visibleRows), [visibleRows])
  const statusCounts = useMemo(() => countFinancialByStatus(visibleRows), [visibleRows])

  const projectOptions = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .map((project) => ({ value: project.id, label: privateName('project', project.id, project.name) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    [projectsQuery.data],
  )
  const projectName = projectOptions.find((o) => o.value === filter.values.projeto)?.label ?? ''
  const filterClientQuery = useClient(filter.values.cliente || null)
  const clientName = filter.values.cliente ? (filterClientQuery.data?.name ?? '…') : ''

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
  ]

  const statusLabel: Record<StatusParam, string> = {
    all: 'Todos',
    atraso: 'Em atraso',
    previsto: 'Previsto',
    recebido: 'Recebido',
  }

  /* A linha do painel vem da lista a cada render, e não de uma cópia em estado:
     ver o comentário de `painel`. */
  const parcelaDoPainel = useMemo(
    () => visibleRows.find((row) => row.id === painel.id) ?? null,
    [visibleRows, painel.id],
  )

  const formInitialData = useMemo<ReceivableFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSubmit = (submit: ReceivableSubmit) => {
    if (editing) {
      /* Editar nunca parcela: o bloco de parcelamento só aparece na criação. */
      if (submit.kind !== 'single') return

      updateMutation.mutate(
        { id: editing.id, input: submit.input },
        {
          onSuccess: () => {
            closeForm()
            toast.success('Conta atualizada com sucesso!')
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    if (submit.kind === 'single') {
      createMutation.mutate(submit.input, {
        onSuccess: () => {
          closeForm()
          toast.success('Conta criada com sucesso!')
        },
        onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
      })
      return
    }

    createInstallments(submit.inputs)
  }

  /*
    O parcelamento é uma gravação só, como o `bulkCreate` do original (linha 111)
    — e é correção do que estava aqui: eram N gravações em sequência, e falha no
    meio deixava as parcelas anteriores criadas. Ver
    `useCreateReceivableInstallments`: um `insert` com o array é um INSERT só, ou
    seja, uma transação só.

    A MENSAGEM DE ERRO CONTINUA DIZENDO O MOTIVO, em vez de anunciar sucesso
    sobre um lote que não fechou — que é o que o original faz ao engolir o erro
    do `bulkCreate` num `catch` genérico. O que ela não precisa mais dizer é
    quantas entraram: ou entram todas, ou nenhuma.
  */
  const createInstallments = (inputs: ReceivableInput[]) => {
    createInstallmentsMutation.mutate(inputs, {
      onSuccess: (created) => {
        closeForm()
        toast.success(`${created} parcelas criadas com sucesso!`)
      },
      onError: (error) => toast.error('Erro ao criar parcelas: ' + describeDatabaseError(error)),
    })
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

  const markAsPaid = baixa.marcar

  /* Modo privacidade: o PDF sai com dado real, com confirmação antes (decisão 7). */
  const pdfConfirm = useRealDataConfirm()
  const handleExportPDF = () => pdfConfirm.confirm(exportPDF)
  const exportPDF = () => {
    exportReceivablesPDF({
      rows: visibleRows,
      period,
      today,
      statusFilter,
      summary: stats,
      counts: statusCounts,
    })
    toast.success('PDF exportado com sucesso')
  }

  /* A linha que leva o `data-tour` do tour guiado. */
  const firstRowId = visibleRows[0]?.id

  const columns: Column<ReceivableRow>[] = [
    {
      header: 'Descrição',
      cell: (row) => (
        <div
          className="flex items-center gap-3"
          data-tour={row.id === firstRowId ? 'receivables-row' : undefined}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              row.is_overdue
                ? 'bg-gradient-to-br from-rose-100 to-rose-200 dark:from-rose-950/40 dark:to-rose-900/40'
                : 'bg-gradient-to-br from-emerald-100 to-emerald-200 dark:from-emerald-950/40 dark:to-emerald-900/40'
            }`}
          >
            {row.is_overdue ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            ) : (
              <ArrowDownCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            )}
          </div>
          <div>
            <p className="font-medium text-foreground">
              <EntityLink to={{ kind: 'parcela', id: row.id }}>{row.description}</EntityLink>
            </p>
            {/* Nome ATUAL do cadastro, via join: no original ele é copiado no
                momento em que a parcela nasce e envelhece sozinho. */}
            <p className="text-sm text-muted-foreground">
              {row.client ? (
                <EntityLink to={{ kind: 'cliente', id: row.client.id }}>
                  <Highlight text={row.client.name} query={filter.values.q} />
                </EntityLink>
              ) : (
                'Sem cliente'
              )}
            </p>
          </div>
        </div>
      ),
    },
    {
      header: 'Projeto',
      cell: (row) =>
        row.project ? (
          <EntityLink to={{ kind: 'projeto', id: row.project.id }}>
            <Highlight text={row.project.name} query={filter.values.q} />
          </EntityLink>
        ) : (
          <span className="text-faint">-</span>
        ),
    },
    {
      header: 'Vencimento',
      cell: (row) => {
        /* Data sem conversão de fuso, como no original: a coluna é `date` e a
           string chega YYYY-MM-DD. */
        const [year, month, day] = (row.due_date || '').split('-')
        const formatted = year && month && day ? `${day}/${month}/${year}` : row.due_date

        return (
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-faint" />
            <span className={row.is_overdue ? 'text-rose-600 dark:text-rose-400 font-medium' : ''}>
              {formatted}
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
      dica: 'rc-status',
      /*
        DUAS LINHAS, E A HIERARQUIA ENTRE ELAS É A DECISÃO (protótipo, seção 7).

        Em cima, com preenchimento, o estado da PARCELA, que é o número que o
        financeiro fecha. Embaixo, sem preenchimento, o estado da COBRANÇA, que é
        informação de apoio. Dois badges cheios empilhados brigariam, e o que o
        escritório deve ler primeiro é o recebível. Coluna nova foi descartada
        pelo mesmo motivo: a situação da cobrança é uma situação, e "em que
        situação isto está" já mora aqui.

        "Em atraso" em cima e "Cobrança vencida no Asaas" embaixo dizem a mesma
        coisa de duas fontes, de propósito: uma é o nosso `is_overdue`, a outra é
        o status que o Asaas mandou. Quando as duas discordam, isso é vencimento
        divergente entre os dois lados.

        OS TRÊS ESTADOS DA LEITURA DA COBRANÇA: só com a consulta respondida a
        segunda linha aparece. Carregando e falha de leitura não desenham linha
        nenhuma — "Sem cobrança emitida" afirmaria o que ainda não se sabe, e
        quem abrir o painel vê a falha lá, com "Tentar novamente".
      */
      cell: (row) => (
        <>
          <StatusBadge
            status={row.is_overdue ? 'Em atraso' : labelOf(FINANCIAL_STATUS, row.status)}
          />
          {cobrancasQuery.isSuccess ? (
            <LinhaDaCobranca cobranca={cobrancasQuery.data.get(row.id)} />
          ) : null}
        </>
      ),
    },
    {
      header: '',
      cell: (row) =>
        /* Quem não pode editar vê a tabela sem os botões de ação. */
        canEdit ? (
          /* O clique no menu não pode abrir o painel atrás dele: a linha inteira
             é clicável, e o gatilho vive dentro dela. */
          <div
            data-tour={row.id === firstRowId ? 'receivables-menu' : undefined}
            onClick={(evento) => evento.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* A SEGUNDA PORTA DA COBRANÇA (seção 8). Clique na linha é
                    affordance invisível, e o menu é onde toda ação de linha já
                    mora. Os dois itens abrem o mesmo painel, e não existe
                    "Cancelar cobrança": a fase 1 não cancela, e item de menu que
                    não funciona é pior do que item ausente. */}
                <DropdownMenuItem onClick={() => setPainel({ open: true, id: row.id })}>
                  {cobrancasQuery.data?.has(row.id) ? (
                    <>
                      <Receipt className="w-4 h-4 mr-2" />
                      Ver cobrança
                    </>
                  ) : (
                    <>
                      <Landmark className="w-4 h-4 mr-2" />
                      Gerar cobrança
                    </>
                  )}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {row.status !== 'paid' && (
                  <DropdownMenuItem onClick={() => markAsPaid(row)}>
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Marcar como Pago
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => {
                    setEditing(row)
                    setFormOpen(true)
                  }}
                >
                  <Pencil className="w-4 h-4 mr-2" />
                  Editar
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setDeleteDialog({ open: true, account: row })}
                  className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Remover
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null,
    },
  ]

  const hasAny = (hasAnyQuery.data ?? 0) > 0

  return (
    <div>
      {pdfConfirm.dialog}
      <PageHeader
        title="Recebíveis"
        count={{
          loading: receivablesQuery.isLoading || (narrowed && totalQuery.isLoading),
          error: receivablesQuery.isError || (narrowed && totalQuery.isError),
          line: countPhrase(visibleRows.length, narrowed ? totalQuery.data : null, STATUS_NOUN[statusParam]),
        }}
        actionTour="receivables-new"
        actionLabel={canEdit ? 'Novo Recebível' : undefined}
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        tools={
          <FilterBar label="Filtrar Recebíveis">
            <SearchInput
              value={filter.values.q}
              onChange={(q) => filter.set({ q })}
              searchIn="cliente, projeto"
              dataTour="receivables-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy={porPagamento ? 'por pagamento' : 'por vencimento'}
              today={today}
              dataTour="receivables-period"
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
              title="Recebíveis"
              resultCount={visibleRows.length}
              onClear={() => filter.set({ projeto: '' })}
              dataTour="receivables-filters"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="receivables-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['conta', 'contas']}
        chips={[
          { key: 'all', label: 'Todos', count: chipCounts.all },
          { key: 'atraso', label: 'Em atraso', tone: 'rose', count: chipCounts.overdue },
          { key: 'previsto', label: 'Previsto', tone: 'blue', count: chipCounts.pending },
          { key: 'recebido', label: 'Recebido', tone: 'emerald', count: chipCounts.paid },
        ]}
        aside={
          <Button
            variant="outline"
            onClick={handleExportPDF}
            disabled={visibleRows.length === 0}
            aria-label="Exportar PDF"
            className="h-9 gap-2 bg-card"
            data-tour="receivables-export"
          >
            {/* SVG do original, e não um ícone do Lucide: é o único lugar da tela
                onde ele desenha o ícone à mão. */}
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
        items={[
          ...(filter.values.cliente
            ? [
                {
                  key: 'cliente',
                  label: 'Cliente',
                  value: clientName,
                  onRemove: () => filter.set({ cliente: '' }),
                },
              ]
            : []),
          ...(filter.values.projeto
            ? [
                {
                  key: 'projeto',
                  label: 'Projeto',
                  value: projectName,
                  onRemove: () => filter.set({ projeto: '' }),
                },
              ]
            : []),
          ...(porPagamento
            ? [{ key: 'por', label: 'Período', value: 'por pagamento', onRemove: () => filter.set({ por: '' }) }]
            : []),
        ]}
        onClear={() => filter.set({ projeto: '', por: '', cliente: '' })}
      />

      {/* Stats */}
      <div data-tour="receivables-stats" className="grid grid-cols-2 md:grid-cols-4 gap-4 max-sm:gap-3 mb-6">
        <FinancialStatCard
          label="Total"
          dica="rc-total"
          value={formatCurrencyBRL(stats.total)}
          valueClassName="text-foreground"
          to={cardRef('all')}
          hint={`Total ${formatCurrencyBRL(stats.total)}: ver as contas da lista`}
        />
        <FinancialStatCard
          label="Recebido"
          dica="rc-recebido"
          value={formatCurrencyBRL(stats.paid)}
          valueClassName="text-emerald-600 dark:text-emerald-400"
          to={cardRef('paid')}
          hint={`Recebido ${formatCurrencyBRL(stats.paid)}: ver as contas recebidas`}
        />
        <FinancialStatCard
          label="Previsto"
          dica="rc-previsto"
          value={formatCurrencyBRL(stats.pending)}
          valueClassName="text-blue-600 dark:text-blue-400"
          to={cardRef('pending')}
          hint={`Previsto ${formatCurrencyBRL(stats.pending)}: ver as contas previstas`}
        />
        <FinancialStatCard
          label="Em atraso"
          dica="rc-atraso"
          value={formatCurrencyBRL(stats.overdue)}
          valueClassName="text-rose-600 dark:text-rose-400"
          to={cardRef('overdue')}
          hint={`Em atraso ${formatCurrencyBRL(stats.overdue)}: ver as contas em atraso`}
        />
      </div>

      {/*
        Quatro estados explícitos, e DOIS vazios diferentes.

        Escritório sem nenhuma conta pede cadastro (EmptyState, decidido por
        `useReceivableCount`); escritório com contas, mas nenhuma no recorte,
        pede outro filtro (FilterEmptyState, protótipo item 7), com a frase do
        que está valendo e "Limpar filtros", que volta tudo ao padrão.

        Falha de leitura, que no original ficava igualzinha a "não há conta
        nenhuma", ganha tela própria.
      */}
      {receivablesQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar os recebíveis"
          description="A lista de contas a receber não pôde ser lida agora."
          error={receivablesQuery.error}
          onRetry={() => {
            void receivablesQuery.refetch()
          }}
        />
      ) : !hasAny && !receivablesQuery.isLoading && !hasAnyQuery.isLoading ? (
        <EmptyState
          icon={ArrowDownCircle}
          title="Nenhuma conta a receber"
          description="Adicione contas para controlar os recebimentos."
          actionLabel={canEdit ? 'Adicionar Conta' : undefined}
          onAction={canEdit ? () => setFormOpen(true) : undefined}
        />
      ) : !receivablesQuery.isLoading && visibleRows.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(filter.values.q),
            periodBit(period, today),
            porPagamento && period.k !== 'all' ? 'a data de pagamento' : null,
            clientName ? `cliente ${clientName}` : null,
            projectName ? `projeto ${projectName}` : null,
            statusParam !== 'all' ? `o status ${statusLabel[statusParam]}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <DataTable
          columns={columns}
          data={visibleRows}
          isLoading={receivablesQuery.isLoading}
          emptyMessage="Nenhuma conta encontrada com os filtros aplicados"
          /* A LINHA INTEIRA ABRE A FICHA DA PARCELA (janela de detalhe), e o
             painel da cobrança está no rodapé dela. Continua sendo a porta
             larga o bastante para um polegar em 360px, onde o que rola de lado
             é justamente a coluna de ações. */
          onRowClick={(row) => openDetail({ kind: 'parcela', id: row.id })}
        />
      )}

      {parcelaDoPainel ? (
        <PainelDaCobranca
          key={parcelaDoPainel.id}
          parcela={parcelaDoPainel}
          aberto={painel.open}
          onFechar={() => setPainel((atual) => ({ ...atual, open: false }))}
          podeEmitir={canEdit}
        />
      ) : null}

      <AccountReceivableForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={
          createMutation.isPending ||
          createInstallmentsMutation.isPending ||
          updateMutation.isPending
        }
        clients={clientsQuery.data ?? []}
        projects={projectsQuery.data ?? []}
        contracts={contractsQuery.data ?? []}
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

      {baixa.dialogo}
    </div>
  )
}
