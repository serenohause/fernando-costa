import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredSection,
  FooterButton,
  MetaItem,
  WindowBody,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
  type ListFilterConfig,
} from '@/components/shared/detail-window'
import { useClient } from '@/features/crm/hooks'
import { useProjectSummary } from '@/features/projects/hooks'
import { EXPENSE_CATEGORY, labelOf } from '@/lib/enums'
import { formatCurrencyWhole } from '@/lib/format'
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

  FILTRO DA LISTA (prototypes/janelas-filtro.html): com mais de 5 linhas, a
  lista ganha a faixa com a busca e, nas de status misturado (`todas`,
  `pagar-todas`), os chips Todas · Em atraso · Previstas · Pagas — as chaves
  são as do `status` das telas, e o rodapé leva busca e chip para a URL. O
  resumo do topo não muda com o filtro.

  O "Fluxo de caixa" do protótipo (recorte com abas Recebido/Pago) não está
  aqui: não faz parte desta entrega.
*/
function useRecorteTitle(def: RecorteDef | null) {
  const projectQuery = useProjectSummary(def?.projectId ?? null)
  const clientQuery = useClient(def?.clientId ?? null)
  if (!def) return null
  if (def.projectId && !projectQuery.data) return null
  if (def.clientId && !clientQuery.data) return null
  return recorteTitle(def, projectQuery.data?.name, clientQuery.data?.name)
}

/* O nome do projeto do filtro (`.p-<id>`), para o subtítulo. */
function useScopeProjectName(def: RecorteDef): string | null {
  return useProjectSummary(def.scopeProjectId).data?.name ?? null
}

export function useRecorteLabel(id: string): DetailLabel | null {
  return useRecorteTitle(parseRecorte(id))
}

type Row = ReceivableRow | PayableRow

function filterConfig(def: RecorteDef): ListFilterConfig<Row> {
  const paid = def.side === 'receber' ? 'recebido' : 'pago'
  return {
    text:
      def.side === 'receber'
        ? (row) => {
            const r = row as ReceivableRow
            return [r.client?.name, r.description, r.contract?.contract_number]
          }
        : (row) => {
            const r = row as PayableRow
            return [r.supplier_name, r.description, labelOf(EXPENSE_CATEGORY, r.category)]
          },
    money: (row) => Number(row.value),
    chips:
      def.status === 'all'
        ? [
            { key: 'all', label: 'Todas', test: () => true },
            { key: 'atraso', label: 'Em atraso', tone: 'rose', test: (row) => row.is_overdue === true },
            {
              key: 'previsto',
              label: 'Previstas',
              tone: 'blue',
              test: (row) => row.status !== 'paid' && row.is_overdue !== true,
            },
            { key: paid, label: 'Pagas', tone: 'emerald', test: (row) => row.status === 'paid' },
          ]
        : undefined,
  }
}

function Conteudo({ def, rows, today }: { def: RecorteDef; rows: ReceivableRow[] | PayableRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const title = useRecorteTitle(def)
  const scopeProjectName = useScopeProjectName(def)
  const label = recorteLabel(def)
  const [one, many] = recorteNoun(def)
  const total = (rows as { value: number }[]).reduce((acc, row) => acc + Number(row.value), 0)
  const screen = recorteScreen(def, today)
  const filter = useListFilter<Row>('lista', rows, filterConfig(def))

  return (
    <>
      <WindowHeader
        title={title?.title ?? label}
        meta={<MetaItem icon={Calendar}>{recorteSubtitle(def, today, scopeProjectName)}</MetaItem>}
      />
      <WindowBody>
        <CutSummary>
          <CutNumber
            label={def.status === 'overdue' ? <CritInline>{label}</CritInline> : label}
            value={formatCurrencyWhole(total)}
          />
          <CutNumber small label="Quantidade" value={plural(rows.length, one, many)} />
        </CutSummary>
        {rows.length === 0 ? (
          <EmptyLine icon={Inbox}>
            Nenhuma {one} neste recorte.
          </EmptyLine>
        ) : (
          <FilteredSection
            filter={filter}
            label={def.side === 'receber' ? 'Parcelas' : 'Contas'}
            searchIn={def.side === 'receber' ? 'cliente, descrição, contrato' : 'fornecedor, descrição, categoria'}
            noun={[one, many]}
          >
            {(shown, highlight) => (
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
                      />
                    ))}
              </EntityList>
            )}
          </FilteredSection>
        )}
      </WindowBody>
      {screen ? (
        <WindowFooter>
          <FooterButton onClick={() => goTo(filter.screenHref(screen.href, { withStatus: def.status === 'all' }))}>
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
