import { privateName } from '@/lib/privacy'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredCut,
  FooterButton,
  MetaItem,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
  type FilterDim,
  type FilterSort,
  type ListFilterConfig,
  type ScreenMap,
} from '@/components/shared/detail-window'
import { DICAS, type Dica, type DicaId } from '@/components/shared/info-tip'
import { useClient } from '@/features/crm/hooks'
import { useProjectSummary } from '@/features/projects/hooks'
import { EXPENSE_CATEGORY, PAYMENT_METHOD, labelOf } from '@/lib/enums'
import { formatCurrencyWhole, formatDayMonth } from '@/lib/format'
import { cmpDate, cmpText } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useRecorteRows } from '../../hooks'
import {
  parseRecorte,
  recorteLabel,
  recorteNoun,
  recorteScreen,
  recorteSubtitle,
  recorteTitle,
  type RecorteDef,
} from '../../recortes'
import type { PayableRow, ReceivableRow } from '../../types'

/*
  A DICA "i" DO NÚMERO GRANDE (prototypes/dicas.html, `jr-*`), pela régua do
  recorte (`rowInRecorte`). O inventário escreveu o Recebido/Pago pela data do
  pagamento e o Total pelo vencimento; os cartões de Recebíveis e Contas a Pagar
  também abrem o recorte pela OUTRA data (o filtro "por vencimento/pagamento"),
  e aí a frase acompanha a data de verdade. `open` (A receber/Em aberto, só na
  porta do cliente) não está no inventário e fica sem dica.
*/
function cutDica(def: RecorteDef): Dica | DicaId | undefined {
  const byPayment = def.dateBy === 'payment'
  if (def.status === 'paid') {
    return byPayment
      ? 'jr-recebido'
      : { ...DICAS['jr-recebido'], texto: 'Soma do que foi pago, com vencimento no intervalo escrito acima.' }
  }
  if (def.status === 'pending') return 'jr-previsto'
  if (def.status === 'overdue') return 'jr-atraso'
  if (def.status === 'all') {
    return byPayment
      ? { ...DICAS['jr-todas'], texto: 'Soma do que foi pago, pela data do pagamento, no intervalo escrito acima.' }
      : 'jr-todas'
  }
  return undefined
}
import { PayableEntityRow, ReceivableEntityRow, plural } from './rows'

/*
  RECORTE — "a lista por trás de um número" (prototypes/janelas.html,
  `vRecorte`).

  O id (`recebido.2026-12`, `proj.atraso.<projeto>`, `cli.recebido.<cliente>`…) é lido por
  src/features/financial/recortes.ts, que também dá o título, o subtítulo
  ("Dezembro 2026 · por data de recebimento") e o link de saída com o filtro
  equivalente. Na lista de TODAS as parcelas (`todas.*`, status misturado) a
  linha ganha o crachá de status. Corpo: o total e a quantidade, e as linhas — cada uma abre a
  ficha da parcela ou da conta na mesma janela.

  FILTRO DA LISTA (prototypes/janelas-filtro-v2.html): com mais de 5 linhas, a
  barra com a busca e os menus. A RECEBER: Cliente · Projeto · Forma de
  pagamento, e Status só nos recortes de status misturado (`todas`; aí a Forma
  vai para "Mais"); ordena pela data do recorte (padrão), valor, vencimento e
  cliente. A PAGAR: Status (só `pagar-todas`) · Categoria · Projeto · Forma;
  ordena por vencimento, valor e fornecedor (texto livre: entra na busca, não
  vira menu). O rodapé leva a busca, o status e o projeto — o que Recebíveis e
  Contas a Pagar entendem. O resumo do topo não muda com o filtro.

  O "Fluxo de caixa" do protótipo (recorte com abas Recebido/Pago) não está
  aqui: não faz parte desta entrega.
*/
function useRecorteTitle(def: RecorteDef | null) {
  const projectQuery = useProjectSummary(def?.projectId ?? null)
  const clientQuery = useClient(def?.clientId ?? null)
  if (!def) return null
  if (def.projectId && !projectQuery.data) return null
  if (def.clientId && !clientQuery.data) return null
  return recorteTitle(
    def,
    projectQuery.data ? privateName('project', projectQuery.data.id, projectQuery.data.name) : undefined,
    clientQuery.data ? privateName('client', clientQuery.data.id, clientQuery.data.name) : undefined,
  )
}

/* O nome do projeto do filtro (`.p-<id>`), para o subtítulo. */
function useScopeProjectName(def: RecorteDef): string | null {
  const projects = def.clientScope?.projects ?? []
  const project = useProjectSummary(def.scopeProjectId ?? (projects.length === 1 ? projects[0] : null)).data
  return project ? privateName('project', project.id, project.name) : null
}

/* O nome do cliente do filtro (`.cl-<id>`), para o subtítulo. */
function useScopeClientName(def: RecorteDef): string | null {
  const client = useClient(def.scopeClientId ?? null).data
  return client ? privateName('client', client.id, client.name) : null
}

export function useRecorteLabel(id: string): DetailLabel | null {
  return useRecorteTitle(parseRecorte(id))
}

type Row = ReceivableRow | PayableRow

/* As chaves de status são as do `status` das telas: o rodapé as leva como estão. */
function statusDim<R extends Row>(def: RecorteDef): FilterDim<R>[] {
  if (def.status !== 'all') return []
  const paid = def.side === 'receber' ? 'recebido' : 'pago'
  return [
    {
      key: 'status',
      label: 'Status',
      many: 'status',
      get: (row) => (row.is_overdue ? 'atraso' : row.status === 'paid' ? paid : 'previsto'),
      options: [
        { value: 'atraso', label: 'Em atraso', tone: 'rose' },
        { value: 'previsto', label: 'Previstas', tone: 'blue' },
        { value: paid, label: 'Pagas', tone: 'emerald' },
      ],
    },
  ]
}

function projectDim<R extends Row>(): FilterDim<R> {
  return {
    key: 'projeto',
    label: 'Projeto',
    many: 'projetos',
    none: 'projeto',
    get: (row) =>
      row.project ? { value: row.project.id, label: privateName('project', row.project.id, row.project.name) } : null,
  }
}

function methodDim<R extends Row>(label: string): FilterDim<R> {
  return {
    key: 'forma',
    label,
    many: 'formas',
    get: (row) => row.payment_method,
    options: Object.entries(PAYMENT_METHOD).map(([value, text]) => ({ value, label: text })),
  }
}

const byValue: FilterSort<Row> = {
  key: 'valor',
  label: 'Valor',
  dir: 'maior primeiro',
  cmp: (a, b) => Number(b.value) - Number(a.value),
}

const venceu = (row: Row) => `venceu ${formatDayMonth(row.due_date)}`

function receivableConfig(def: RecorteDef, noun: [string, string]): ListFilterConfig<ReceivableRow> {
  const payment = def.dateBy === 'payment'
  const sorts: FilterSort<ReceivableRow>[] = [
    {
      key: 'data',
      label: payment ? 'Data de recebimento' : 'Vencimento',
      dir: payment ? 'mais antiga primeiro' : 'mais antigo primeiro',
      cmp: (a, b) =>
        payment
          ? cmpDate(a.payment_date ?? a.due_date, b.payment_date ?? b.due_date) || cmpDate(a.due_date, b.due_date)
          : cmpDate(a.due_date, b.due_date),
    },
    byValue,
  ]
  if (payment) {
    sorts.push({
      key: 'vencimento',
      label: 'Vencimento',
      dir: 'mais antigo primeiro',
      cmp: (a, b) => cmpDate(a.due_date, b.due_date) || cmpDate(a.payment_date, b.payment_date),
      note: venceu,
    })
  }
  if (!def.clientId) {
    sorts.push({
      key: 'cliente',
      label: 'Cliente',
      dir: 'A a Z',
      cmp: (a, b) => cmpText(a.client?.name, b.client?.name) || cmpDate(a.payment_date, b.payment_date),
    })
  }
  return {
    noun,
    text: (row) => [row.client?.name, row.description, row.contract?.contract_number],
    money: (row) => Number(row.value),
    dims: [
      ...statusDim<ReceivableRow>(def),
      {
        key: 'cliente',
        label: 'Cliente',
        many: 'clientes',
        get: (row) =>
          row.client ? { value: row.client.id, label: privateName('client', row.client.id, row.client.name) } : null,
      },
      projectDim<ReceivableRow>(),
      methodDim<ReceivableRow>('Forma de pagamento'),
    ],
    sorts,
  }
}

function payableConfig(def: RecorteDef, noun: [string, string]): ListFilterConfig<PayableRow> {
  return {
    noun,
    text: (row) => [row.supplier_name, row.description, labelOf(EXPENSE_CATEGORY, row.category)],
    money: (row) => Number(row.value),
    dims: [
      ...statusDim<PayableRow>(def),
      {
        key: 'categoria',
        label: 'Categoria',
        many: 'categorias',
        get: (row) => row.category,
        options: Object.entries(EXPENSE_CATEGORY).map(([value, text]) => ({ value, label: text })),
      },
      projectDim<PayableRow>(),
      methodDim<PayableRow>('Forma'),
    ],
    sorts: [
      {
        key: 'vencimento',
        label: 'Vencimento',
        dir: 'mais antigo primeiro',
        cmp: (a, b) => cmpDate(a.due_date, b.due_date),
        note: def.dateBy === 'payment' ? venceu : undefined,
      },
      byValue,
      { key: 'fornecedor', label: 'Fornecedor', dir: 'A a Z', cmp: (a, b) => cmpText(a.supplier_name, b.supplier_name) },
    ],
  }
}

/* Recebíveis e Contas a Pagar entendem `status` e `projeto`. */
const SCREEN_MAP: ScreenMap = { params: { status: 'status', projeto: 'projeto', cliente: 'cliente' } }

function Conteudo({ def, rows, today }: { def: RecorteDef; rows: ReceivableRow[] | PayableRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const title = useRecorteTitle(def)
  const scopeProjectName = useScopeProjectName(def)
  const scopeClientName = useScopeClientName(def)
  const label = recorteLabel(def)
  const [one, many] = recorteNoun(def)
  const total = (rows as { value: number }[]).reduce((acc, row) => acc + Number(row.value), 0)
  const screen = recorteScreen(def, today)
  const filter = useListFilter<Row>(
    'lista',
    rows,
    (def.side === 'receber' ? receivableConfig(def, [one, many]) : payableConfig(def, [one, many])) as ListFilterConfig<Row>,
  )
  const heading = title?.title ?? label

  return (
    <>
      <WindowHeader
        title={heading}
        meta={<MetaItem icon={Calendar}>{recorteSubtitle(def, today, scopeProjectName, scopeClientName)}</MetaItem>}
      />
      <FilteredCut
        filter={filter}
        label={def.side === 'receber' ? 'Parcelas' : 'Contas'}
        searchIn={def.side === 'receber' ? 'cliente, descrição, contrato' : 'fornecedor, descrição, categoria'}
        subtitle={heading}
        summary={
          <CutSummary>
            <CutNumber
              label={def.status === 'overdue' ? <CritInline>{label}</CritInline> : label}
              value={formatCurrencyWhole(total)}
              dica={cutDica(def)}
              dicaLabel={label}
            />
            <CutNumber small label="Quantidade" value={plural(rows.length, one, many)} />
          </CutSummary>
        }
        empty={<EmptyLine icon={Inbox}>Nenhuma {one} neste recorte.</EmptyLine>}
      >
        {(shown, highlight, noteOf) => (
          <EntityList>
            {def.side === 'receber'
              ? (shown as ReceivableRow[]).map((row, i) => (
                  <ReceivableEntityRow
                    key={row.id}
                    row={row}
                    today={today}
                    dateBy={def.dateBy}
                    showStatus={def.status === 'all'}
                    first={i === 0}
                    highlight={highlight}
                    note={noteOf(row)}
                  />
                ))
              : (shown as PayableRow[]).map((row, i) => (
                  <PayableEntityRow
                    key={row.id}
                    row={row}
                    dateBy={def.dateBy}
                    showStatus={def.status === 'all'}
                    first={i === 0}
                    highlight={highlight}
                    note={noteOf(row)}
                  />
                ))}
          </EntityList>
        )}
      </FilteredCut>
      {screen ? (
        <WindowFooter>
          <FooterButton onClick={() => goTo(filter.screenHref(screen.href, SCREEN_MAP))}>
            {screen.label}
            <ArrowUpRight aria-hidden="true" />
          </FooterButton>
        </WindowFooter>
      ) : null}
    </>
  )
}

export default function RecorteFicha({ id }: { id: string }) {
  const today = todayLocal()
  const def = parseRecorte(id)
  const query = useRecorteRows(def, today)
  if (!def) return <WindowError onRetry={() => undefined} />
  return (
    <WindowQuery query={query}>
      {(rows) => <Conteudo def={def} rows={rows as ReceivableRow[] | PayableRow[]} today={today} />}
    </WindowQuery>
  )
}
