import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { Mail, MapPin, MoreVertical, Pencil, Phone, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase } from '@/components/shared/CountLine'
import DataTable, { type Column } from '@/components/shared/DataTable'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  PeriodPicker,
  SearchInput,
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
import { CLIENT_TYPE, LEAD_SOURCE, labelOf, optionsOf, type LeadSource } from '@/lib/enums'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { rangeOf, type Period } from '@/lib/period'
import { relationshipLabel } from '../people'
import { createPageUrl } from '@/lib/page-url'
import ClientForm, { toFormValues } from './ClientForm'
import { Sig, SigHighlight, SigInitials } from '@/components/shared/Sigilo'
import { isPrivate, privateName, privateText } from '@/lib/privacy'
import {
  DuplicateClientError,
  describeDatabaseError,
  fetchClient,
  useClientCities,
  useClientCount,
  useClientList,
  useCreateClient,
  useDeleteClient,
  useUpdateClient,
} from '../hooks'
import type { Client, ClientInput, ClientListRow } from '../types'

/*
  Porta de projeto-original/src/pages/Clients.jsx.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete:

  - Leitura é larga (policy `clients_select_active_collaborator`): qualquer
    colaborador ativo do escritório lê a lista, porque ela alimenta seletor de
    cliente em contrato, projeto, atividade, orçamento e recebível. Por isso o
    original envolve a página em `<PermissionGuard menu="CRM">` e aqui NÃO há
    guarda de visualização: esconder a lista de quem o banco deixa ler seria
    inventar uma regra que nem o banco nem o original têm. Quem não deve chegar
    aqui não vê o item CRM na sidebar (`buildNavigation` olha `can_view`).
  - Escrita é `can_edit` no menu `crm` OU ser Diretor — `can_edit_menu()`,
    migration 0019, a mesma regra de `usePermissions.jsx:43`. Sem isso os botões
    de ação não aparecem, e ainda assim o banco é quem recusa.

  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu o campo de busca solto:
  busca em nome, e-mail, telefone, cidade e CPF/CNPJ (a mesma `search_plain` de
  antes, sem acento); período por data de cadastro, sem "Próximos", padrão "Todo
  o período"; Filtros com Cidade e Origem. Tudo no BANCO (`useClientList`), sem
  o teto de 500, e na URL.

  SEM CHIPS DE STATUS: o cadastro não distingue "cliente" de "lead" — não há
  coluna para isso, e o escritório pediu que todos sejam tratados como lead, com
  o selo "Com contrato" como único sinal (0102).
*/

const LEAD_SOURCE_KEYS = Object.keys(LEAD_SOURCE) as [LeadSource, ...LeadSource[]]

const FILTER_SCHEMA = z.object({
  q: z.string(),
  cidade: z.string().max(120),
  origem: z.enum(LEAD_SOURCE_KEYS),
})

const FILTER_DEFAULTS = { q: '', cidade: '', origem: '' as string }

const PERIOD_DEFAULT: Period = { k: 'all' }
const PERIOD_OPTIONS = { future: false, all: true }
const PERIOD_CONFIG = { default: PERIOD_DEFAULT, options: PERIOD_OPTIONS }

export default function Clients() {
  const [formOpen, setFormOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; client: ClientListRow | null }>({
    open: false,
    client: null,
  })
  /* Recusa por unicidade da última gravação, para o formulário mostrar de quem é o documento. */
  const [duplicate, setDuplicate] = useState<DuplicateClientError | null>(null)

  const navigate = useNavigate()
  const { saveOrigin } = useNavigation()
  const { canEdit } = useMenuPermissions('crm')

  // Salvar rota de origem
  useEffect(() => {
    saveOrigin()
  }, [saveOrigin])

  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, PERIOD_CONFIG)
  const today = filter.today
  const period = filter.period ?? PERIOD_DEFAULT
  const search = filter.values.q

  /* A única tela que mostra também as pessoas vinculadas ao cadastro (0102). */
  const clientsQuery = useClientList({
    search: search.trim(),
    range: rangeOf(period, today),
    city: filter.values.cidade,
    origin: filter.values.origem,
  })
  const clients = clientsQuery.data ?? []
  const citiesQuery = useClientCities()

  /*
    A LINHA DE CONTAGEM (prototypes/contagens.html): N são os cadastros da lista
    — as linhas das pessoas vinculadas apontam para um deles e não contam de
    novo. Busca e Filtros estreitam ("12 de 128 clientes"); o período não: M é o
    total do mesmo período, contado no banco.
  */
  const range = rangeOf(period, today)
  const narrowed = Boolean(search.trim() || filter.values.cidade || filter.values.origem)
  const totalQuery = useClientCount(range, narrowed)
  const shownClients = useMemo(() => clients.filter((row) => !row.person).length, [clients])
  const countState = {
    loading: clientsQuery.isLoading || (narrowed && totalQuery.isLoading),
    error: clientsQuery.isError || (narrowed && totalQuery.isError),
    line: countPhrase(shownClients, narrowed ? totalQuery.data : null, ['cliente', 'clientes']),
  }

  const cityOptions = useMemo(
    () => (citiesQuery.data ?? []).map((city) => ({ value: city, label: city })),
    [citiesQuery.data],
  )
  const originLabel = filter.values.origem
    ? labelOf(LEAD_SOURCE, filter.values.origem as LeadSource)
    : ''

  const clearPopoverFilters = () => filter.set({ cidade: '', origem: '' })

  const filterFields: FilterField[] = [
    {
      type: 'combo',
      key: 'cidade',
      label: 'Cidade',
      all: 'Todas as cidades',
      options: cityOptions,
      value: filter.values.cidade,
      onChange: (cidade) => filter.set({ cidade }),
      emptyText: 'Nenhuma cidade com esse nome',
    },
    {
      type: 'select',
      key: 'origem',
      label: 'Origem',
      all: 'Todas as origens',
      options: optionsOf(LEAD_SOURCE),
      value: filter.values.origem,
      onChange: (origem) => filter.set({ origem }),
    },
  ]

  const activeFilters = ([
    filter.values.cidade
      ? {
          key: 'cidade',
          label: 'Cidade',
          value: filter.values.cidade,
          onRemove: () => filter.set({ cidade: '' }),
        }
      : null,
    filter.values.origem
      ? {
          key: 'origem',
          label: 'Origem',
          value: originLabel,
          onRemove: () => filter.set({ origem: '' }),
        }
      : null,
  ] as (ActiveFilter | null)[]).filter((item): item is ActiveFilter => item !== null)

  /*
    Referência estável de propósito: ClientForm reinicia o formulário quando
    `initialData` muda, como no original. Recriar o objeto a cada render apagaria
    o que está sendo digitado assim que qualquer query se atualizasse.
  */
  const formInitialData = useMemo(
    () => (editingClient ? toFormValues(editingClient) : null),
    [editingClient],
  )

  const createMutation = useCreateClient()
  const updateMutation = useUpdateClient()
  const deleteMutation = useDeleteClient()

  const closeForm = () => {
    setFormOpen(false)
    setEditingClient(null)
    setDuplicate(null)
  }

  const handleWriteError = (error: unknown, prefix: string) => {
    if (error instanceof DuplicateClientError) setDuplicate(error)
    toast.error(prefix + describeDatabaseError(error))
  }

  const handleSubmit = (data: ClientInput) => {
    setDuplicate(null)

    if (editingClient) {
      updateMutation.mutate(
        { id: editingClient.id, input: data },
        {
          onSuccess: () => {
            closeForm()
            toast.success('Cliente atualizado com sucesso!')
          },
          onError: (error) => handleWriteError(error, 'Erro ao atualizar: '),
        },
      )
      return
    }

    createMutation.mutate(data, {
      onSuccess: () => {
        closeForm()
        toast.success('Cliente criado com sucesso!')
      },
      onError: (error) => handleWriteError(error, 'Erro ao criar: '),
    })
  }

  const openClient = (client: ClientListRow) => {
    navigate(createPageUrl('ClientDetail') + `?id=${client.id}`)
  }

  const handleCreateClick = () => {
    setEditingClient(null)
    setDuplicate(null)
    setFormOpen(true)
  }

  /*
    A listagem lê só as colunas que exibe, então a linha da tabela não tem
    endereço, documento nem observações. O formulário precisa do cadastro
    inteiro: busca no clique. Abrir o formulário com a linha reduzida gravaria
    nulo em tudo que não veio.
  */
  const handleEdit = async (client: ClientListRow) => {
    setDuplicate(null)
    try {
      setEditingClient(await fetchClient(client.id))
      setFormOpen(true)
    } catch (error) {
      toast.error('Não foi possível carregar o cadastro: ' + describeDatabaseError(error))
    }
  }

  const confirmDelete = () => {
    const alvo = deleteDialog.client
    if (!alvo) return

    deleteMutation.mutate(alvo.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, client: null })
        toast.success('Cliente excluído com sucesso!')
      },
      onError: (error) => {
        toast.error('Erro ao excluir: ' + describeDatabaseError(error))
      },
    })
  }

  /* A primeira linha (e o primeiro selo / menu da lista) leva os `data-tour`. */
  const firstRow = clients[0]
  const firstContractRow = clients.find((client) => client.hasContract)
  const firstMenuRow = clients.find((client) => !client.person)

  const columns: Column<ClientListRow>[] = [
    {
      header: 'Cliente',
      cell: (row) => (
        <div
          className="flex items-center gap-3"
          data-tour={row === firstRow ? 'crm-client' : undefined}
        >
          {/* slate-100 → slate-200 do original são exatamente `--muted` e
              `--border` do tema; no escuro o degrau se mantém. */}
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-muted to-border flex items-center justify-center">
            <SigInitials>
              <span className="font-semibold text-soft">{row.name?.charAt(0).toUpperCase()}</span>
            </SigInitials>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-medium text-foreground">
                <SigHighlight
                  kind={row.person ? 'person' : 'client'}
                  id={row.person ? row.person.id : row.id}
                  text={row.name}
                  query={search}
                />
              </p>
              {/* Contrato associado ao cadastro — o único sinal que o escritório
                  pediu na lista (0102). Vale para o titular e para quem está
                  vinculado a ele. */}
              {row.hasContract && (
                <Badge
                  variant="outline"
                  data-tour={row === firstContractRow ? 'crm-contract' : undefined}
                  className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                >
                  Com contrato
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {row.person
                ? `${relationshipLabel(row.person.relationship)} de ${privateName('client', row.id, row.person.titularName)}`
                : labelOf(CLIENT_TYPE, row.client_type)}
            </p>
          </div>
        </div>
      ),
    },
    {
      header: 'Contato',
      cell: (row) => (
        <div className="space-y-1">
          {row.email && (
            <div className="flex items-center gap-2 text-sm text-soft">
              <Mail className="w-4 h-4 text-faint" />
              {isPrivate() ? <Sig>{privateText('email', row.email)}</Sig> : <Highlight text={row.email} query={search} />}
            </div>
          )}
          {row.phone && (
            <div className="flex items-center gap-2 text-sm text-soft">
              <Phone className="w-4 h-4 text-faint" />
              {isPrivate() ? <Sig className="whitespace-nowrap">{privateText('phone', row.phone)}</Sig> : <Highlight text={row.phone} query={search} />}
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'Localização',
      cell: (row) =>
        row.address_city || row.address_state || row.address_country ? (
          <div className="flex items-center gap-2 text-sm text-soft">
            <MapPin className="w-4 h-4 text-faint" />
            {[row.address_city, row.address_state, row.address_country].filter(Boolean).join(', ')}
          </div>
        ) : (
          <span className="text-faint">-</span>
        ),
    },
    {
      header: 'Origem',
      cell: (row) =>
        row.lead_source ? (
          <Badge variant="outline" className="bg-elevated text-soft border-border">
            {labelOf(LEAD_SOURCE, row.lead_source)}
          </Badge>
        ) : (
          <span className="text-faint">-</span>
        ),
    },
    {
      header: '',
      cell: (row) =>
        /*
          Quem não pode editar vê a lista sem os botões de ação — e a linha de
          quem está VINCULADO também não os tem: editar e remover aqui são do
          cadastro do titular, e a pessoa se edita na ficha dele (0102).
        */
        canEdit && !row.person ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                data-tour={row === firstMenuRow ? 'crm-menu' : undefined}
              >
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/*
                DUAS ENTRADAS DO ORIGINAL FICAM DE FORA, cada uma esperando o
                módulo que traz a tabela que ela usa:

                - "Criar Oportunidade" (Clients.jsx:137) grava uma `Negociacao`
                  a partir do cliente → tabela `negotiations`, MÓDULO 3.
                - "Histórico do Cliente" abre components/clients/ClientHistory.jsx,
                  que lista `Project` e `AccountReceivable` → MÓDULOS 5 e 7. O
                  item não fica visível levando a um painel vazio: volta junto
                  com os dados que ele mostra.
              */}
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  handleEdit(row)
                }}
              >
                <Pencil className="w-4 h-4 mr-2" />
                Editar Perfil
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  setDeleteDialog({ open: true, client: row })
                }}
                className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null,
    },
  ]

  /*
    "Lista vazia" tem dois significados: escritório sem cliente nenhum (pede
    cadastro) e recorte sem resultado (pede mudar o filtro). Fora do padrão da
    tela, vazio é o primeiro caso.
  */
  const hasClients = clients.length > 0

  return (
    <div>
      <PageHeader
        title="CRM"
        count={countState}
        actionLabel={canEdit ? 'Novo Lead' : undefined}
        onAction={canEdit ? handleCreateClick : undefined}
        actionTour="crm-new"
        tools={
          <FilterBar label="Filtrar CRM">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="nome, e-mail, telefone, cidade, CPF/CNPJ"
              dataTour="crm-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy="por data de cadastro"
              today={today}
              dataTour="crm-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="CRM"
              resultCount={clients.length}
              onClear={clearPopoverFilters}
              dataTour="crm-filters"
            />
          </FilterBar>
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {clientsQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar os clientes"
          description="A lista de clientes não pôde ser lida agora."
          error={clientsQuery.error}
          onRetry={() => {
            void clientsQuery.refetch()
          }}
        />
      ) : !hasClients && filter.isDefault && !clientsQuery.isLoading ? (
        <EmptyState
          icon={Users}
          title="Nenhum cliente cadastrado"
          description="Comece adicionando seu primeiro cliente para gerenciar projetos e contratos."
          actionLabel={canEdit ? 'Adicionar Cliente' : undefined}
          onAction={canEdit ? handleCreateClick : undefined}
        />
      ) : !hasClients && !clientsQuery.isLoading ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(search),
            periodBit(period, today),
            filter.values.cidade ? `a cidade ${filter.values.cidade}` : null,
            originLabel ? `a origem ${originLabel}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <DataTable
          rowKey={(row) => (row.person ? `person:${row.person.id}` : row.id)}
          columns={columns}
          data={clients}
          isLoading={clientsQuery.isLoading}
          emptyMessage="Nenhum cliente encontrado"
          onRowClick={openClient}
        />
      )}

      <ClientForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        editingClientId={editingClient?.id ?? null}
        isLoading={createMutation.isPending || updateMutation.isPending}
        duplicate={duplicate}
        onOpenDuplicate={(client) => {
          closeForm()
          openClient(client)
        }}
      />

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir cliente?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir{' '}
              {privateName('client', deleteDialog.client?.id, deleteDialog.client?.name)}? Esta ação não pode ser
              desfeita.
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
    </div>
  )
}
