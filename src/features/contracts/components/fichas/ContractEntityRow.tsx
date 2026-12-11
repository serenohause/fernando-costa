import { FileText } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead } from '@/components/shared/detail-window'
import { CONTRACT_STATUS, CONTRACT_TYPE, labelOf, type ContractStatus, type ContractType } from '@/lib/enums'
import { formatCurrencyWhole } from '@/lib/format'

/*
  O contrato como LINHA de outra ficha (protótipo, `contractRow`): "Contrato
  0664" · tipo · "8× R$ 4.500" (ou "parcelas não geradas"), valor e status à
  direita. A linha inteira abre a ficha do contrato.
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
  return `${n}× ${formatCurrencyWhole(contract.total_value / n)}`
}

export default function ContractEntityRow({
  contract,
  card = true,
  first = false,
}: {
  contract: ContractRowData
  card?: boolean
  first?: boolean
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
          title={`Contrato ${contract.contract_number}`}
          meta={`${labelOf(CONTRACT_TYPE, contract.contract_type as ContractType)} · ${contractPlanText(contract)}`}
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
