import { FileText } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead, SortNote } from '@/components/shared/detail-window'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { CONTRACT_STATUS, CONTRACT_TYPE, labelOf, type ContractStatus, type ContractType } from '@/lib/enums'
import { formatCurrencyWhole } from '@/lib/format'
import { describeInstallmentTimes, splitInstallments } from '@/features/financial/installments'

/*
  O contrato como LINHA de outra ficha (protótipo, `contractRow`): "Contrato
  0664" · tipo · "8× R$ 4.500,00" (ou "parcelas não geradas"), valor e status à
  direita. A linha inteira abre a ficha do contrato. `highlight` marca o trecho
  achado pela busca da lista (janelas-filtro.html).
*/
export type ContractRowData = {
  id: string
  contract_number: string
  contract_type: string
  installment_count: number | null
  total_value: number
  status: string
  installments_generated: boolean
}

export function contractPlanText(contract: ContractRowData): string {
  const n = contract.installment_count
  if (!contract.installments_generated) return 'parcelas não geradas'
  if (!n) return 'parcelas geradas'
  /* A conta do banco (`splitInstallments`), não `total / n`: o resto em
     centavos vai na 1ª parcela. */
  return describeInstallmentTimes(splitInstallments(contract.total_value, n))
}

export default function ContractEntityRow({
  contract,
  card = true,
  first = false,
  highlight = '',
  note = null,
}: {
  contract: ContractRowData
  card?: boolean
  first?: boolean
  highlight?: string
  /* A nota da ordenação da lista ("assinado em 12/11/2026"). */
  note?: string | null
}) {
  return (
    <EntityRow
      to={{ kind: 'contrato', id: contract.id }}
      label={`Abrir contrato ${contract.contract_number}`}
      card={card}
      first={first}
      hasBadge
      lead={
        <IconLead
          icon={FileText}
          title={
            <>
              Contrato <Highlight text={contract.contract_number} query={highlight} />
            </>
          }
          meta={
            <>
              <Highlight text={labelOf(CONTRACT_TYPE, contract.contract_type as ContractType)} query={highlight} />
              {` · ${contractPlanText(contract)}`}
              <SortNote note={note} />
            </>
          }
        />
      }
      side={
        <>
          {formatCurrencyWhole(contract.total_value)}
          <StatusBadge status={labelOf(CONTRACT_STATUS, contract.status as ContractStatus)} />
        </>
      }
    />
  )
}
