import type { ReactNode } from 'react'
import StatusBadge from '@/components/shared/StatusBadge'
import { DateLead, EntityLink, EntityRow, LateText, SortNote } from '@/components/shared/detail-window'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { Sig } from '@/components/shared/Sigilo'
import { isPrivate, privateDescription, privateName } from '@/lib/privacy'
import { EXPENSE_CATEGORY, FINANCIAL_STATUS, PAYMENT_METHOD, labelOf } from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR, formatDayMonth, weekdayShortBR } from '@/lib/format'
import { daysBetween } from '../../recortes'
import type { PayableRow, ReceivableRow } from '../../types'

/*
  Parcela e conta a pagar como LINHA de ficha ou de recorte (protótipo,
  `recRow` / `payRow`): data · quem · o quê · valor. `highlight` marca o
  trecho achado pela busca da lista (janelas-filtro.html).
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
  highlight = '',
  note = null,
}: {
  row: ReceivableRow
  today: string
  dateBy?: 'payment' | 'due'
  showClient?: boolean
  showStatus?: boolean
  first?: boolean
  highlight?: string
  /* A nota da ordenação da lista ("venceu 05/11"). */
  note?: string | null
}) {
  const date = (dateBy === 'payment' ? row.payment_date : row.due_date) ?? row.due_date
  const late = row.is_overdue ? (
    <LateText>venceu há {plural(lateDays(row.due_date, today), 'dia', 'dias')}</LateText>
  ) : null
  const methodText = row.payment_method ? labelOf(PAYMENT_METHOD, row.payment_method) : null
  const method = methodText ? <Highlight text={methodText} query={highlight} /> : null
  const installment =
    row.installment_number && row.installment_total
      ? `Parcela ${row.installment_number}/${row.installment_total}`
      : row.description
  const meta = showClient
    ? joinMeta([row.description ? <Highlight text={row.description} query={highlight} /> : null, method, late])
    : joinMeta([
        row.status === 'paid' && row.payment_date ? `Pago em ${formatDateBR(row.payment_date)}` : late || `Vence em ${formatDateBR(row.due_date)}`,
        method,
      ])
  const title = showClient ? (
    row.client ? (
      <EntityLink to={{ kind: 'cliente', id: row.client.id }}>
        <Highlight text={row.client.name} query={highlight} />
      </EntityLink>
    ) : (
      <span className="text-faint">Sem cliente</span>
    )
  ) : (
    <Highlight text={installment} query={highlight} />
  )

  return (
    <EntityRow
      to={{ kind: 'parcela', id: row.id }}
      label={`Abrir ${row.description}${row.client ? ` de ${privateName('client', row.client.id, row.client.name)}` : ''}`}
      first={first}
      hasBadge={showStatus}
      hasDate
      lead={
        <DateLead
          day={formatDayMonth(date)}
          weekday={weekdayShortBR(date)}
          title={title}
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
          <Sig>{formatCurrencyWhole(row.value)}</Sig>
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
  highlight = '',
  note = null,
}: {
  row: PayableRow
  dateBy?: 'payment' | 'due'
  showStatus?: boolean
  first?: boolean
  highlight?: string
  note?: string | null
}) {
  const date = (dateBy === 'payment' ? row.payment_date : row.due_date) ?? row.due_date
  return (
    <EntityRow
      to={{ kind: 'conta-pagar', id: row.id }}
      label={`Abrir conta ${privateDescription(row.description)}`}
      first={first}
      hasBadge={showStatus}
      hasDate
      lead={
        <DateLead
          day={formatDayMonth(date)}
          weekday={weekdayShortBR(date)}
          title={
            isPrivate() ? (
              <Sig>{privateName('supplier', null, row.supplier_name)}</Sig>
            ) : (
              <Highlight text={row.supplier_name} query={highlight} />
            )
          }
          meta={
            <>
              {isPrivate() ? (
                <Sig>{privateDescription(row.description)}</Sig>
              ) : (
                <Highlight text={row.description} query={highlight} />
              )}
              {' · '}
              <Highlight text={labelOf(EXPENSE_CATEGORY, row.category)} query={highlight} />
              <SortNote note={note} />
            </>
          }
        />
      }
      side={
        <>
          <Sig>{formatCurrencyWhole(row.value)}</Sig>
          {showStatus ? <StatusBadge status={receivableStatusLabel(row)} /> : null}
        </>
      }
    />
  )
}
