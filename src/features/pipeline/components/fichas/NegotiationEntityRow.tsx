import { TrendingUp } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead, SortNote, joinHighlighted } from '@/components/shared/detail-window'
import { SigHighlight } from '@/components/shared/Sigilo'
import { privateName } from '@/lib/privacy'
import { FUNNEL_STAGE, NEGOTIATION_STATUS, labelOf } from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import type { NegotiationRow } from '../../types'

/*
  A negociação como LINHA de recorte (o molde de `contractRow` do protótipo):
  nome · cliente · etapa (ou a data de fechamento) · responsável, valor e o
  crachá à direita. A linha inteira abre a ficha da negociação. `highlight`
  marca o trecho achado pela busca da lista (janelas-filtro.html).
*/
export default function NegotiationEntityRow({
  negotiation,
  first = false,
  showStatus = false,
  highlight = '',
  note = null,
}: {
  negotiation: NegotiationRow
  first?: boolean
  showStatus?: boolean
  highlight?: string
  /* A nota da ordenação da lista ("parada há 12 dias"). */
  note?: string | null
}) {
  const closed = negotiation.status !== 'active'
  const meta = joinHighlighted(
    [
      negotiation.client?.name
        ? privateName('client', negotiation.client.id, negotiation.client.name)
        : { plain: 'Sem cliente' },
      {
        plain: closed
          ? negotiation.closed_at
            ? `${labelOf(NEGOTIATION_STATUS, negotiation.status)} em ${formatDateBR(negotiation.closed_at)}`
            : labelOf(NEGOTIATION_STATUS, negotiation.status)
          : labelOf(FUNNEL_STAGE, negotiation.funnel_stage),
      },
      negotiation.owner?.name ?? null,
    ],
    highlight,
  )

  return (
    <EntityRow
      to={{ kind: 'negociacao', id: negotiation.id }}
      label={`Abrir negociação ${privateName('negotiation', negotiation.id, negotiation.name)}`}
      first={first}
      hasBadge={showStatus}
      lead={
        <IconLead
          icon={TrendingUp}
          title={
            <SigHighlight kind="negotiation" id={negotiation.id} text={negotiation.name} query={highlight ?? ''} />
          }
          meta={
            <>
              {meta}
              <SortNote note={note} />
            </>
          }
        />
      }
      side={
        <>
          {negotiation.estimated_value != null ? formatCurrencyWhole(negotiation.estimated_value) : '—'}
          {showStatus ? (
            <StatusBadge
              status={labelOf(NEGOTIATION_STATUS, negotiation.status)}
              tone={negotiation.status === 'won' ? 'emerald' : negotiation.status === 'lost' ? 'rose' : 'blue'}
            />
          ) : null}
        </>
      }
    />
  )
}
