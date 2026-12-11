import { TrendingUp } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead } from '@/components/shared/detail-window'
import { FUNNEL_STAGE, NEGOTIATION_STATUS, labelOf } from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import type { NegotiationRow } from '../../types'

/*
  A negociação como LINHA de recorte (o molde de `contractRow` do protótipo):
  nome · cliente · etapa (ou a data de fechamento) · responsável, valor e o
  crachá à direita. A linha inteira abre a ficha da negociação.
*/
export default function NegotiationEntityRow({
  negotiation,
  first = false,
  showStatus = false,
}: {
  negotiation: NegotiationRow
  first?: boolean
  showStatus?: boolean
}) {
  const closed = negotiation.status !== 'active'
  const meta = [
    negotiation.client?.name ?? 'Sem cliente',
    closed
      ? negotiation.closed_at
        ? `${labelOf(NEGOTIATION_STATUS, negotiation.status)} em ${formatDateBR(negotiation.closed_at)}`
        : labelOf(NEGOTIATION_STATUS, negotiation.status)
      : labelOf(FUNNEL_STAGE, negotiation.funnel_stage),
    negotiation.owner?.name ?? null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <EntityRow
      to={{ kind: 'negociacao', id: negotiation.id }}
      label={`Abrir negociação ${negotiation.name}`}
      first={first}
      hasBadge={showStatus}
      lead={<IconLead icon={TrendingUp} title={negotiation.name} meta={meta} />}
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
