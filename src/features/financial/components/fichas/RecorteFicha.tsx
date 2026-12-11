import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FooterButton,
  MetaItem,
  WindowBody,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useProjectSummary } from '@/features/projects/hooks'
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

  O id (`recebido.2026-12`, `proj.atraso.<projeto>`…) é lido por
  src/features/financial/recortes.ts, que também dá o título, o subtítulo
  ("Dezembro 2026 · por data de recebimento") e o link de saída com o filtro
  equivalente. Na lista de TODAS as parcelas (`todas.*`, status misturado) a
  linha ganha o crachá de status. Corpo: o total e a quantidade, e as linhas — cada uma abre a
  ficha da parcela ou da conta na mesma janela.

  O "Fluxo de caixa" do protótipo (recorte com abas Recebido/Pago) não está
  aqui: não faz parte desta entrega.
*/
function useRecorteTitle(def: RecorteDef | null) {
  const projectQuery = useProjectSummary(def?.projectId ?? null)
  if (!def) return null
  if (def.projectId && !projectQuery.data) return null
  return recorteTitle(def, projectQuery.data?.name)
}

/* O nome do projeto do filtro (`.p-<id>`), para o subtítulo. */
function useScopeProjectName(def: RecorteDef): string | null {
  return useProjectSummary(def.scopeProjectId).data?.name ?? null
}

export function useRecorteLabel(id: string): DetailLabel | null {
  return useRecorteTitle(parseRecorte(id))
}

function Conteudo({ def, rows, today }: { def: RecorteDef; rows: ReceivableRow[] | PayableRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const title = useRecorteTitle(def)
  const scopeProjectName = useScopeProjectName(def)
  const label = recorteLabel(def)
  const [one, many] = recorteNoun(def)
  const total = (rows as { value: number }[]).reduce((acc, row) => acc + Number(row.value), 0)
  const screen = recorteScreen(def, today)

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
          <EntityList>
            {def.side === 'receber'
              ? (rows as ReceivableRow[]).map((row, i) => (
                  <ReceivableEntityRow
                    key={row.id}
                    row={row}
                    today={today}
                    dateBy={def.dateBy}
                    showStatus={def.status === 'all'}
                    first={i === 0}
                  />
                ))
              : (rows as PayableRow[]).map((row, i) => (
                  <PayableEntityRow
                    key={row.id}
                    row={row}
                    dateBy={def.dateBy}
                    showStatus={def.status === 'all'}
                    first={i === 0}
                  />
                ))}
          </EntityList>
        )}
      </WindowBody>
      <WindowFooter>
        <FooterButton onClick={() => goTo(screen.href)}>
          {screen.label}
          <ArrowUpRight aria-hidden="true" />
        </FooterButton>
      </WindowFooter>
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
