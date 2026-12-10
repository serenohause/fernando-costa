import { useMemo, useState } from 'react'
import { z } from 'zod'
import { Store } from 'lucide-react'
import { toast } from 'sonner'
import ErrorState from '@/components/shared/ErrorState'
import PageHeader from '@/components/shared/PageHeader'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  SearchInput,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { useFocusParam } from '@/components/shared/useFocusParam'
import { Badge } from '@/components/ui/badge'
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
import {
  PARTNERSHIP_TIER,
  SUPPLIER_CATEGORY,
  SUPPLIER_STATUS,
  SUPPLIER_TYPOLOGY,
  labelOf,
  optionsOf,
  type PartnershipTier,
  type SupplierStatus,
  type SupplierTypology,
} from '@/lib/enums'
import { describeActiveFilters, searchBit } from '@/lib/filter-text'
import {
  describeDatabaseError,
  useCreateSupplier,
  useDeleteSupplier,
  useHasAnySuppliers,
  useSetSupplierStatus,
  useSuppliers,
  useUpdateSupplier,
} from '../hooks'
import SupplierDrawer from './SupplierDrawer'
import SupplierForm, { toFormValues, type SupplierFormValues } from './SupplierForm'
import { STATUS_PILL, TIER_BADGE } from './supplier-styles'
import type { SupplierFilters, SupplierInput, SupplierRow } from '../types'

/*
  Porta de projeto-original/src/pages/Fornecedores.jsx.

  O cabeçalho, a barra com busca e três filtros, a tabela de oito colunas com as
  duas primeiras marcas sob o nome, o crachá de nível, as pílulas de Showroom e
  Status, o drawer que abre ao clicar na linha e o diálogo de exclusão são os do
  original, na mesma ordem e com o mesmo microcopy.

  AUTORIZAÇÃO — DIVERGÊNCIA CONSCIENTE, e é a maior desta tela.

  O original calcula `canManage` no componente e ASSUME PERMISSÃO quando ela
  falta: sem colaborador correspondente, ou sem linha de permissão para o menu
  "Fornecedores", `setCanManage(true)` (Fornecedores.jsx:55-61). O banco faz o
  contrário — `can_edit_menu('suppliers')` (migration 0019, aplicada em
  suppliers/supplier_brands pela 0050) exige a linha gravada para quem não é
  Diretor. Seguir o original aqui mostraria botão de criar, editar e excluir para
  quem o banco recusa, e o clique terminaria em erro.

  Então quem manda é o BANCO: `useMenuPermissions('suppliers')`, mesma regra e
  mesma leitura que as telas já migradas (ver Projects.tsx). Leitura continua
  larga, como no original — qualquer colaborador ativo do escritório lê o
  cadastro (`suppliers_select_active_collaborator`).
*/

/*
  A LISTA DE TIPOLOGIA DO FILTRO É A DAS TIPOLOGIAS QUE EXISTEM NO CADASTRO
  (`SUPPLIER_TYPOLOGY`, src/lib/enums.ts) — a mesma do formulário de fornecedor.

  O ORIGINAL USA UMA TERCEIRA LISTA AQUI (Fornecedores.jsx:27-34), e ela está
  errada dos dois lados:

  - OFERECE quatro categorias que fornecedor cadastrado por esta tela não pode ter
    — Revestimento de Fachada, Revestimento de Piscina, Impermeabilização e Gesso
    e Drywall são só de item de orçamento, e `suppliers_category_domain_check` as
    barra na coluna.
  - ESCONDE três que existem no cadastro — Madeira, Elevadores e Bombas e Filtros
    de Piscina. Fornecedor cadastrado com uma delas fica INALCANÇÁVEL pelo filtro.

  Filtro que não alcança um cadastro é dado perdido na tela, e opção que devolve
  vazio sempre é instrução falsa — nenhum dos dois é aparência. A ordem, o texto
  do item "Todas tipologias" e a largura do controle continuam os do original.

  PONTO EM ABERTO DESDE A MIGRATION 0063, reportado ao usuário e NÃO decidido
  aqui: a exceção de `suppliers_category_domain_check` para linha importada fez
  Revestimento de Fachada deixar de ser impossível — há um fornecedor real do
  base44 com essa tipologia, e ele não é alcançável por este filtro. É o mesmo
  defeito do segundo item acima, agora vindo do outro lado. As saídas são
  acrescentar as quatro (e voltar a ter opção que devolve vazio nas outras três)
  ou deixar como está (o fornecedor continua achável pela busca por texto e por
  "Todas tipologias"). Trocar a lista de um filtro é mudança visível de tela e a
  escolha é do usuário.
*/

/*
  O PADRÃO DE FILTRO (prototypes/filtros.html): busca em nome e marcas; SEM
  período (cadastro de fornecedor não tem data que alguém recorte); Filtros com
  Tipologia, Nível de parceria e Status — os três selects que ficavam soltos na
  barra, com as mesmas listas e o mesmo texto de "todos". SEM chips de status:
  Status já é um campo dos Filtros. Tudo no BANCO e na URL.
*/
const TYPOLOGY_KEYS = Object.keys(SUPPLIER_TYPOLOGY) as [SupplierTypology, ...SupplierTypology[]]
const TIER_KEYS = Object.keys(PARTNERSHIP_TIER) as [PartnershipTier, ...PartnershipTier[]]
const STATUS_KEYS = Object.keys(SUPPLIER_STATUS) as [SupplierStatus, ...SupplierStatus[]]

const FILTER_SCHEMA = z.object({
  q: z.string(),
  tipologia: z.enum(TYPOLOGY_KEYS),
  nivel: z.enum(TIER_KEYS),
  status: z.enum(STATUS_KEYS),
})

const FILTER_DEFAULTS = { q: '', tipologia: '' as string, nivel: '' as string, status: '' as string }

export default function Suppliers() {
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS)
  const search = filter.values.q
  const filters = useMemo<SupplierFilters>(
    () => ({
      category: (filter.values.tipologia || 'all') as SupplierFilters['category'],
      tier: (filter.values.nivel || 'all') as SupplierFilters['tier'],
      status: (filter.values.status || 'all') as SupplierFilters['status'],
    }),
    [filter.values.tipologia, filter.values.nivel, filter.values.status],
  )
  const [selected, setSelected] = useState<SupplierRow | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<SupplierRow | null>(null)
  const [deleting, setDeleting] = useState<SupplierRow | null>(null)

  const { canEdit } = useMenuPermissions('suppliers')
  /* Chegada da busca global. */
  const { registerFocusRef, focusClassName } = useFocusParam()

  const suppliersQuery = useSuppliers(filters, search)
  const hasAnyQuery = useHasAnySuppliers()

  const createMutation = useCreateSupplier()
  const updateMutation = useUpdateSupplier()
  const statusMutation = useSetSupplierStatus()
  const deleteMutation = useDeleteSupplier()

  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data])
  const filteredSuppliers = suppliers

  const typologyLabel = filter.values.tipologia
    ? labelOf(SUPPLIER_TYPOLOGY, filter.values.tipologia as SupplierTypology)
    : ''
  const tierLabel = filter.values.nivel
    ? labelOf(PARTNERSHIP_TIER, filter.values.nivel as PartnershipTier)
    : ''
  const statusLabel = filter.values.status
    ? labelOf(SUPPLIER_STATUS, filter.values.status as SupplierStatus)
    : ''

  const clearPopoverFilters = () => filter.set({ tipologia: '', nivel: '', status: '' })

  const filterFields: FilterField[] = [
    {
      type: 'select',
      key: 'tipologia',
      label: 'Tipologia',
      all: 'Todas tipologias',
      options: optionsOf(SUPPLIER_TYPOLOGY),
      value: filter.values.tipologia,
      onChange: (tipologia) => filter.set({ tipologia }),
    },
    {
      type: 'select',
      key: 'nivel',
      label: 'Nível de Parceria',
      all: 'Todos níveis',
      options: optionsOf(PARTNERSHIP_TIER),
      value: filter.values.nivel,
      onChange: (nivel) => filter.set({ nivel }),
    },
    {
      type: 'select',
      key: 'status',
      label: 'Status',
      all: 'Todos',
      options: optionsOf(SUPPLIER_STATUS),
      value: filter.values.status,
      onChange: (status) => filter.set({ status }),
    },
  ]

  const activeFilters = (
    [
      filter.values.tipologia
        ? {
            key: 'tipologia',
            label: 'Tipologia',
            value: typologyLabel,
            onRemove: () => filter.set({ tipologia: '' }),
          }
        : null,
      filter.values.nivel
        ? { key: 'nivel', label: 'Nível', value: tierLabel, onRemove: () => filter.set({ nivel: '' }) }
        : null,
      filter.values.status
        ? { key: 'status', label: 'Status', value: statusLabel, onRemove: () => filter.set({ status: '' }) }
        : null,
    ] as (ActiveFilter | null)[]
  ).filter((item): item is ActiveFilter => item !== null)

  /*
    O drawer mostra a linha RECÉM-LIDA sempre que ela ainda estiver na lista, e a
    cópia guardada quando o filtro do topo a tiver tirado de lá. É o que o
    original tenta fazer ao mesclar `{ ...updated, ...vars.data }` depois de
    salvar (Fornecedores.jsx:88-89) — aqui o dado atualizado vem da própria
    consulta, que a gravação invalida.
  */
  const selectedSupplier = selected
    ? (suppliers.find((supplier) => supplier.id === selected.id) ?? selected)
    : null

  /* Referência estável: SupplierForm reinicia o formulário quando `initialData`
     muda, como no original. */
  const formInitialData = useMemo<SupplierFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSubmit = (input: SupplierInput) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input },
        {
          onSuccess: () => {
            closeForm()
            /* Reabre o drawer com os dados atualizados, como no original. */
            setDrawerOpen(true)
            toast.success('Fornecedor atualizado com sucesso')
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    createMutation.mutate(input, {
      onSuccess: () => {
        closeForm()
        toast.success('Fornecedor criado com sucesso')
      },
      onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
    })
  }

  /* Inativar / Reativar: `Ativo` vira `Inativo`, e qualquer outro status vira
     `Ativo` — inclusive "Em negociação", como no original. */
  const handleToggleStatus = (supplier: SupplierRow) => {
    statusMutation.mutate(
      { id: supplier.id, status: supplier.status === 'active' ? 'inactive' : 'active' },
      {
        onError: (error) => toast.error('Erro ao alterar status: ' + describeDatabaseError(error)),
      },
    )
  }

  const confirmDelete = () => {
    if (!deleting) return

    deleteMutation.mutate(deleting.id, {
      onSuccess: () => {
        setDeleting(null)
        setDrawerOpen(false)
        setSelected(null)
        toast.success('Fornecedor excluído')
      },
      /*
        Fornecedor com histórico de cotação NÃO é excluído — as FKs de
        `budget_item_quotes` e `budget_checklist_items` são `no action` de
        propósito (migration 0049). `describeDatabaseError` reconhece as duas pelo
        nome da constraint e devolve a frase que aponta o Inativar. O diálogo fica
        aberto: quem clicou precisa ler o motivo e decidir.
      */
      onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
    })
  }

  return (
    <div>
      <PageHeader
        title="Fornecedores"
        subtitle="Gerencie parceiros e fornecedores do escritório"
        actionLabel={canEdit ? 'Novo Fornecedor' : undefined}
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        actionTour="suppliers-new"
        tools={
          <FilterBar label="Filtrar Fornecedores">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="nome, marcas"
              dataTour="suppliers-search"
            />
            <FiltersPopover
              fields={filterFields}
              title="Fornecedores"
              resultCount={filteredSuppliers.length}
              onClear={clearPopoverFilters}
              dataTour="suppliers-filters"
            />
          </FilterBar>
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/*
        Três estados explícitos. O original só distingue dois — lista vazia e
        lista cheia — e falha de leitura nele deixa a tela igualzinha a "não há
        fornecedor nenhum".
      */}
      {suppliersQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar os fornecedores"
          description="A lista de fornecedores não pôde ser lida agora."
          error={suppliersQuery.error}
          onRetry={() => {
            void suppliersQuery.refetch()
          }}
        />
      ) : suppliersQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="h-16 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filteredSuppliers.length === 0 && (hasAnyQuery.data === false || filter.isDefault) ? (
        /*
          A caixa do original, com o mesmo ícone e a mesma geometria, para o
          escritório sem fornecedor nenhum: não há filtro para ajustar. Com
          cadastro e recorte vazio, o vazio é o do padrão de filtro.
        */
        <div className="text-center py-16 bg-card rounded-xl border border-border">
          <Store className="w-12 h-12 text-faint mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">Nenhum fornecedor encontrado</p>
          <p className="text-faint text-sm mt-1">Cadastre um novo fornecedor</p>
        </div>
      ) : filteredSuppliers.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(search),
            typologyLabel ? `a tipologia ${typologyLabel}` : null,
            tierLabel ? `o nível ${tierLabel}` : null,
            statusLabel ? `o status ${statusLabel}` : null,
          ])}
          onReset={filter.reset}
          withPeriod={false}
        />
      ) : (
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <table className="w-full">
            <thead className="bg-elevated border-b border-border">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Nome
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Tipologia
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Nível de Parceria
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Contato
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  % Comissão
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Desconto
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Showroom
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredSuppliers.map((supplier, index) => (
                <tr
                  key={supplier.id}
                  data-tour={index === 0 ? 'suppliers-row' : undefined}
                  ref={registerFocusRef(supplier.id)}
                  onClick={() => {
                    setSelected(supplier)
                    setDrawerOpen(true)
                  }}
                  className={`hover:bg-elevated cursor-pointer transition-colors ${focusClassName(supplier.id)}`}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">
                      <Highlight text={supplier.name} query={search} />
                    </p>
                    {supplier.brands.length > 0 && (
                      <p className="text-xs text-faint mt-0.5">
                        <Highlight
                          text={supplier.brands
                            .slice(0, 2)
                            .map((brand) => brand.name)
                            .join(', ')}
                          query={search}
                        />
                        {supplier.brands.length > 2 ? '...' : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-soft">
                    {labelOf(SUPPLIER_CATEGORY, supplier.category)}
                  </td>
                  <td className="px-4 py-3">
                    {/* `nivel_parceria` do original é opcional e cai num '-';
                        aqui a coluna é NOT NULL e o crachá está sempre lá. */}
                    <Badge variant="outline" className={TIER_BADGE[supplier.partnership_tier]}>
                      {labelOf(PARTNERSHIP_TIER, supplier.partnership_tier)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-soft">{supplier.contact_whatsapp || '-'}</td>
                  {/*
                    ZERO NÃO É "SEM VALOR". O original testa `percentual_comissao ?`
                    (Fornecedores.jsx), e `0` é falsy: "comissão de 0%" e "comissão
                    não combinada" viram o mesmo traço na tela, e são coisas
                    diferentes no negócio — uma é acordo fechado sem comissão, a
                    outra é conversa que não houve. O teste passa a ser sobre NULO;
                    o traço continua exatamente onde continua não havendo valor.
                  */}
                  <td className="px-4 py-3 text-sm text-soft">
                    {supplier.commission_percent == null ? '-' : `${supplier.commission_percent}%`}
                  </td>
                  <td className="px-4 py-3 text-sm text-soft">
                    {supplier.standard_discount_percent == null
                      ? '-'
                      : `${supplier.standard_discount_percent}%`}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium px-2 py-1 rounded-full ${
                        supplier.has_showroom
                          ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {supplier.has_showroom ? 'Sim' : 'Não'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {/* Sem o `|| 'Ativo'` do original: a coluna é NOT NULL com
                        default `active`, então não há linha sem status. */}
                    <span
                      data-tour={index === 0 ? 'suppliers-status' : undefined}
                      className={`text-xs font-medium px-2 py-1 rounded-full ${
                        STATUS_PILL[supplier.status]
                      }`}
                    >
                      {labelOf(SUPPLIER_STATUS, supplier.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Drawer: fecha quando o formulário está aberto */}
      <SupplierDrawer
        open={drawerOpen && !formOpen}
        onClose={() => setDrawerOpen(false)}
        supplier={selectedSupplier}
        onEdit={(supplier) => {
          setEditing(supplier)
          setDrawerOpen(false)
          setFormOpen(true)
        }}
        onToggleStatus={handleToggleStatus}
        onDelete={(supplier) => setDeleting(supplier)}
        canEdit={canEdit}
      />

      <SupplierForm
        open={formOpen}
        onClose={() => {
          closeForm()
          if (selected) setDrawerOpen(true)
        }}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={createMutation.isPending || updateMutation.isPending}
      />

      {/*
        O original fixa `zIndex: 2000` neste diálogo para que ele fique acima do
        drawer. Aqui a camada já vem resolvida: alert-dialog é 60001 e o sheet é
        40001 (src/components/ui).
      */}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fornecedor</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o fornecedor <strong>{deleting?.name}</strong>? Esta
              ação não pode ser desfeita. Fornecedor que já cotou ou foi escolhido em item de
              orçamento não pode ser excluído — nesse caso, use Inativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {/* `text-white` explícito: o token do botão inverte no tema escuro e
                red-600 é escuro o bastante para texto branco nos dois. */}
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
