import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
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
import { plural } from '@/features/financial/components/fichas/rows'
import { useCollaborators } from '@/features/team/hooks'
import { formatCurrencyWhole } from '@/lib/format'
import { todayLocal } from '@/lib/period'
import { useNegotiationRecorteRows } from '../../hooks'
import {
  negRecorteLabel,
  negRecorteScreen,
  negRecorteSubtitle,
  negRecorteTitle,
  parseNegRecorte,
  type NegRecorteDef,
} from '../../recortes'
import type { NegotiationRow } from '../../types'
import NegotiationEntityRow from './NegotiationEntityRow'

/*
  RECORTE DE NEGOCIAÇÕES — "a lista por trás de um número" (prototypes/
  janelas.html, `vRecorte`), no formato do recorte financeiro: título e
  subtítulo, o total e a quantidade, as linhas (cada uma abre a ficha da
  negociação na mesma janela) e a saída para o Pipeline.

  O id é lido por src/features/pipeline/recortes.ts. O Painel Comercial e os
  cartões do topo do Pipeline abrem daqui.
*/
function useOwnerName(def: NegRecorteDef | null): string | null {
  const { data } = useCollaborators()
  if (!def?.ownerId) return null
  return data?.find((c) => c.id === def.ownerId)?.name ?? null
}

export function useNegociacoesRecorteLabel(id: string): DetailLabel | null {
  const def = useMemo(() => parseNegRecorte(id), [id])
  const owner = useOwnerName(def)
  if (!def) return null
  return negRecorteTitle(def, todayLocal(), owner)
}

function Conteudo({ def, rows, today }: { def: NegRecorteDef; rows: NegotiationRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const owner = useOwnerName(def)
  const title = negRecorteTitle(def, today, owner)
  const total = rows.reduce((acc, row) => acc + (row.estimated_value ?? 0), 0)
  const screen = negRecorteScreen(def)
  const mixed = def.kind === 'fechadas'

  return (
    <>
      <WindowHeader title={title.title} meta={<MetaItem icon={Calendar}>{negRecorteSubtitle(def, today)}</MetaItem>} />
      <WindowBody>
        <CutSummary>
          <CutNumber label={negRecorteLabel(def)} value={formatCurrencyWhole(total)} />
          <CutNumber small label="Quantidade" value={plural(rows.length, 'negociação', 'negociações')} />
        </CutSummary>
        {rows.length === 0 ? (
          <EmptyLine icon={Inbox}>Nenhuma negociação neste recorte.</EmptyLine>
        ) : (
          <EntityList>
            {rows.map((row, i) => (
              <NegotiationEntityRow key={row.id} negotiation={row} first={i === 0} showStatus={mixed} />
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

export default function NegociacoesRecorteFicha({ id }: { id: string }) {
  const today = todayLocal()
  const def = useMemo(() => parseNegRecorte(id), [id])
  const query = useNegotiationRecorteRows(def, today)
  if (!def) return <WindowError onRetry={() => undefined} />
  return <WindowQuery query={query}>{(rows) => <Conteudo def={def} rows={rows} today={today} />}</WindowQuery>
}
