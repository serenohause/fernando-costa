import type { ReactNode } from 'react'
import StatusBadge from '@/components/shared/StatusBadge'
import { DateLead, EntityLink, EntityRow, LateText } from '@/components/shared/detail-window'
import { EXPENSE_CATEGORY, FINANCIAL_STATUS, PAYMENT_METHOD, labelOf } from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR, formatDayMonth, weekdayShortBR } from '@/lib/format'
import { daysBetween } from '../../recortes'
import type { PayableRow, ReceivableRow } from '../../types'

/*
  Parcela e conta a pagar como LINHA de ficha ou de recorte (protótipo,
  `recRow` / `payRow`): data · quem · o quê · valor.
*/

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/* "Pago" / "Em atraso" / "Previsto" / "Negociado" — o crachá da lista. */
export function receivableStatusLabel(row: { status: string; is_overdue: boolean }): string {
  return row.is_overdue ? 'Em atraso' : labelOf(FINANCIAL_STATUS, row.status as keyof typeof FINANCIAL_STATUS)
}

export function lateDays(due: string, today: string): number {
  return daysBetween(due, today)
}

function joinMeta(parts: ReactNode[]): ReactNode {
  const kept = parts.filter((part) => part !== null && part !== undefined && part !== '' && part !== false)
  return kept.map((part, i) => (
    <span key={i}>
      {i > 0 ? ' · ' : null}
      {part}
    </span>
  ))
}

export function ReceivableEntityRow({
  row,
  today,
  dateBy = 'payment',
  showClient = true,
  showStatus = false,
  first = false,
}: {
  row: ReceivableRow
  today: string
  dateBy?: 'payment' | 'due'
  showClient?: boolean
  showStatus?: boolean
  first?: boolean
}) {
  const date = (dateBy === 'payment' ? row.payment_date : row.due_date) ?? row.due_date
  const late = row.is_overdue ? (
    <LateText>venceu há {plural(lateDays(row.due_date, today), 'dia', 'dias')}</LateText>
  ) : null
  const method = row.payment_method ? labelOf(PAYMENT_METHOD, row.payment_method) : null
  const installment =
    row.installment_number && row.installment_total
      ? `Parcela ${row.installment_number}/${row.installment_total}`
      : row.description
  const meta = showClient
    ? joinMeta([row.description, method, late])
    : joinMeta([
        row.status === 'paid' && row.payment_date ? `Pago em ${formatDateBR(row.payment_date)}` : late || `Vence em ${formatDateBR(row.due_date)}`,
        method,
      ])
  const title = showClient ? (
    row.client ? (
      <EntityLink to={{ kind: 'cliente', id: row.client.id }}>{row.client.name}</EntityLink>
    ) : (
      <span className="text-faint">Sem cliente</span>
    )
  ) : (
    installment
  )

  return (
    <EntityRow
      to={{ kind: 'parcela', id: row.id }}
      label={`Abrir ${row.description}${row.client ? ` de ${row.client.name}` : ''}`}
      first={first}
      hasBadge={showStatus}
      hasDate
      lead={<DateLead day={formatDayMonth(date)} weekday={weekdayShortBR(date)} title={title} meta={meta} />}
      side={
        <>
          {formatCurrencyWhole(row.value)}
          {showStatus ? <StatusBadge status={receivableStatusLabel(row)} /> : null}
        </>
      }
    />
  )
}

export function PayableEntityRow({
  row,
  dateBy = 'payment',
  showStatus = false,
  first = false,
}: {
  row: PayableRow
  dateBy?: 'payment' | 'due'
  showStatus?: boolean
  first?: boolean
}) {
  const date = (dateBy === 'payment' ? row.payment_date : row.due_date) ?? row.due_date
  return (
    <EntityRow
      to={{ kind: 'conta-pagar', id: row.id }}
      label={`Abrir conta ${row.description}`}
      first={first}
      hasBadge={showStatus}
      hasDate
      lead={
        <DateLead
          day={formatDayMonth(date)}
          weekday={weekdayShortBR(date)}
          title={row.supplier_name}
          meta={`${row.description} · ${labelOf(EXPENSE_CATEGORY, row.category)}`}
        />
      }
      side={
        <>
          {formatCurrencyWhole(row.value)}
          {showStatus ? <StatusBadge status={receivableStatusLabel(row)} /> : null}
        </>
      }
    />
  )
}
