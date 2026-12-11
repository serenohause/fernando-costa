import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  ChevronRight,
  CircleArrowDown,
  CircleCheck,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import ErrorState from '@/components/shared/ErrorState'
import { EntityLink, RowHit, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useMenuPermissions } from '@/features/auth/hooks'
import FinancialStatCard from '@/features/financial/components/FinancialStatCard'
import { useClientReceivables } from '@/features/financial/hooks'
import { daysBetween } from '@/features/financial/recortes'
import { compareReceivables, isFinancialForecast, isFinancialOverdue, isFinancialPaid } from '@/features/financial/status'
import type { ReceivableRow } from '@/features/financial/types'
import { PAYMENT_METHOD, labelOf } from '@/lib/enums'
import { formatCurrencyBRL, formatDateBR } from '@/lib/format'
import { createPageUrl } from '@/lib/page-url'
import { todayLocal } from '@/lib/period'
import { cn } from '@/lib/utils'

/*
  PAGAMENTOS DO CLIENTE — prototypes/cliente.html (aprovado), seção nova no fim
  do detalhe do cliente: o que ele já pagou e o que ainda vai pagar.

  AJUSTES APROVADOS SOBRE O PROTÓTIPO (2026-12-11):
  - Só DOIS cartões, "A vencer" e "Em atraso". O "Recebido" saiu: repete o
    "Valor Total Faturado" do Histórico, logo acima.
  - A lista não tem busca por enquanto (ver `ViewChips`).

  REGRA DOS NÚMEROS: as linhas são as do recorte `cli.` (useClientReceivables),
  e os status são os de financial/status.ts — o cartão "A vencer" abre
  `cli.previsto.<cliente>`, "Em atraso" abre `cli.atraso.<cliente>`, e o teste
  tests/janelas-recortes.mjs (casos D) garante que cartão e janela somam o mesmo.
*/

type View = 'receber' | 'atraso' | 'recebidas'

/* No máximo 8 linhas na página; passou disso, "Ver as N …" abre o recorte. */
const LIMIT = 8

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const VIEW_RECORTE: Record<View, string> = { receber: 'receber', atraso: 'atraso', recebidas: 'recebido' }
const VIEW_NOUN: Record<View, string> = { receber: 'a receber', atraso: 'em atraso', recebidas: 'recebidas' }

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const sum = (rows: ReceivableRow[]) => rows.reduce((total, row) => total + Number(row.value ?? 0), 0)
const shortDate = (iso: string) => formatDateBR(iso).slice(0, 5)
const paidKey = (row: ReceivableRow) => row.payment_date ?? row.due_date

function Header({ clientName, showLink }: { clientName: string; showLink: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div>
        <h3 id="cliente-pagamentos" className="text-lg font-semibold text-foreground">
          Pagamentos
        </h3>
        <p className="mt-0.5 text-sm text-muted-foreground">O que este cliente já pagou e o que ainda vai pagar.</p>
      </div>
      {showLink ? (
        <Link
          to={`${createPageUrl('AccountsReceivable')}?q=${encodeURIComponent(clientName)}`}
          className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-[0.8125rem] font-medium text-soft hover:text-foreground hover:underline hover:underline-offset-[3px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          Abrir em Contas a Receber
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  )
}

/* O vazio de dentro do cartão (FilterEmptyState em escala de janela). */
function Empty({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-4 pt-8 pb-6 text-center', className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-soft">
        <Icon className="size-[1.375rem]" aria-hidden="true" />
      </div>
      <h5 className="text-base font-semibold text-foreground">{title}</h5>
      <p className="mt-1.5 mb-4 max-w-md text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  )
}

/*
  SELETOR PROVISÓRIO DA VISÃO — os chips do protótipo (A receber · Em atraso ·
  Recebidas), com estado local e sem busca. A faixa de filtro v2 das janelas
  (src/components/shared/detail-window/ListFilter.tsx, refeita em paralelo)
  entra NO LUGAR deste componente quando estiver pronta; até lá ele fica isolado
  aqui para não conflitar com ela.
*/
function ViewChips({
  view,
  counts,
  onChange,
}: {
  view: View
  counts: Record<View, number>
  onChange: (view: View) => void
}) {
  const chips: { key: View; label: string; dot?: string }[] = [
    { key: 'receber', label: 'A receber' },
    { key: 'atraso', label: 'Em atraso', dot: 'bg-rose-600 dark:bg-rose-400' },
    { key: 'recebidas', label: 'Recebidas', dot: 'bg-emerald-600 dark:bg-emerald-400' },
  ]
  return (
    <div
      role="group"
      aria-label="Quais parcelas"
      className="-mx-5 mt-2.5 flex flex-nowrap gap-1.5 overflow-x-auto px-5 py-[2px] [scrollbar-width:none] max-sm:-mx-4 max-sm:mt-2 max-sm:px-4 max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] [&::-webkit-scrollbar]:hidden"
    >
      {chips.map((chip) => {
        const pressed = view === chip.key
        const n = counts[chip.key]
        return (
          <button
            key={chip.key}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(chip.key)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-[0.6875rem] py-[0.3125rem] text-[0.8125rem] font-medium whitespace-nowrap transition-colors',
              pressed
                ? 'border-primary bg-primary text-primary-foreground'
                : cn(
                    'border-border bg-card hover:bg-elevated hover:text-foreground',
                    n === 0 ? 'text-muted-foreground' : 'text-soft',
                  ),
            )}
          >
            {chip.dot ? (
              <span
                aria-hidden="true"
                className={cn('size-2 rounded-full ring-2', chip.dot, pressed ? 'ring-primary' : 'ring-card')}
              />
            ) : null}
            {chip.label}
            <span
              className={cn(
                'min-w-5 rounded-full px-1.5 text-center text-xs leading-[1.125rem] font-semibold tabular-nums',
                pressed ? 'bg-primary-foreground/16 text-primary-foreground' : 'bg-muted text-soft',
              )}
            >
              {n}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* Ladrilho de data — o elemento de assinatura: vencimento em "A receber",
   pagamento em "Recebidas"; só a parcela atrasada fica em crit. */
function DateTile({ iso, crit, today }: { iso: string; crit: boolean; today: string }) {
  const year = iso.slice(0, 4)
  const month = MONTHS[Number(iso.slice(5, 7)) - 1]
  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-12 rounded-md border py-1 text-center leading-[1.1] tabular-nums max-md:[grid-area:date]',
        crit ? 'border-status-crit-border bg-status-crit-surface text-status-crit-ink' : 'border-border bg-elevated',
      )}
    >
      <b className="block text-base font-bold">{iso.slice(8, 10)}</b>
      <span className={cn('block text-[0.6875rem] lowercase', crit ? 'text-status-crit-ink' : 'text-muted-foreground')}>
        {month}
        {year !== today.slice(0, 4) ? ` ${year.slice(2)}` : ''}
      </span>
    </div>
  )
}

function PaymentRow({ row, today, first }: { row: ReceivableRow; today: string; first: boolean }) {
  const paid = isFinancialPaid(row)
  const overdue = !paid && isFinancialOverdue(row)
  const method = row.payment_method ? labelOf(PAYMENT_METHOD, row.payment_method) : null
  const value = formatCurrencyBRL(row.value)

  let state: ReactNode
  if (paid) {
    const late = row.payment_date ? daysBetween(row.due_date, row.payment_date) : null
    state = (
      <>
        <span>
          {late === null ? (
            'sem data de pagamento'
          ) : late > 0 ? (
            <span className="text-soft">
              {late} {plural(late, 'dia', 'dias')} após o vencimento
            </span>
          ) : (
            'em dia'
          )}
        </span>
        <small className="text-xs">{[method, `venceu ${formatDateBR(row.due_date)}`].filter(Boolean).join(' · ')}</small>
      </>
    )
  } else if (overdue) {
    const n = daysBetween(row.due_date, today)
    state = (
      <>
        <span className="inline-flex items-center gap-1 self-start rounded-full border border-status-crit-border bg-status-crit-surface px-2 py-px text-xs font-medium whitespace-nowrap text-status-crit-ink max-md:mr-0.5">
          <TriangleAlert className="size-[0.8125rem]" aria-hidden="true" />
          Em atraso
        </span>
        <small className="text-xs">{[`há ${n} ${plural(n, 'dia', 'dias')}`, method].filter(Boolean).join(' · ')}</small>
      </>
    )
  } else {
    const n = daysBetween(today, row.due_date)
    state = (
      <>
        <span>{n <= 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`}</span>
        {method ? <small className="text-xs max-md:before:content-['·_']">{method}</small> : null}
      </>
    )
  }

  const when = paid
    ? row.payment_date
      ? `paga em ${formatDateBR(row.payment_date)}`
      : 'paga'
    : `vence em ${formatDateBR(row.due_date)}`

  return (
    <li>
      <div
        className={cn(
          'group relative grid grid-cols-[auto_minmax(0,1fr)_12rem_8.5rem_auto] items-center gap-3.5 rounded-md border border-transparent px-2 py-2.5 transition-colors',
          !first && 'rounded-t-none border-t-border',
          'hover:rounded-md hover:border-faint hover:bg-elevated',
          'max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-start max-md:gap-x-3 max-md:gap-y-1 max-md:[grid-template-areas:"date_title_val"_"date_meta_meta"_"date_state_state"]',
        )}
      >
        <RowHit
          to={{ kind: 'parcela', id: row.id }}
          label={`Abrir parcela ${row.description}, ${value}, ${when}${overdue ? ', em atraso' : ''}`}
        />
        <DateTile iso={paid ? paidKey(row) : row.due_date} crit={overdue} today={today} />
        <div className="min-w-0 max-md:contents">
          <span className="block truncate text-sm font-medium text-foreground max-md:whitespace-normal max-md:[grid-area:title]">
            {row.description}
          </span>
          <span className="flex min-w-0 gap-[0.3125rem] text-xs whitespace-nowrap text-muted-foreground max-md:flex-wrap max-md:whitespace-normal max-md:[grid-area:meta]">
            <span className="min-w-0 truncate pb-[2px] max-md:overflow-visible">
              {row.project ? (
                <EntityLink to={{ kind: 'projeto', id: row.project.id }}>{row.project.name}</EntityLink>
              ) : (
                'Sem projeto'
              )}
            </span>
            <span className="shrink-0 max-md:whitespace-nowrap">
              <span aria-hidden="true">· </span>
              {row.contract ? (
                <EntityLink to={{ kind: 'contrato', id: row.contract.id }}>
                  Contrato {row.contract.contract_number}
                </EntityLink>
              ) : (
                'sem contrato'
              )}
            </span>
          </span>
        </div>
        <div
          className={cn(
            'flex min-w-0 flex-col gap-px text-[0.8125rem] text-muted-foreground max-md:text-xs max-md:[grid-area:state]',
            !paid && 'max-md:flex-row max-md:flex-wrap max-md:items-center max-md:gap-x-1.5 max-md:gap-y-1',
          )}
        >
          {state}
        </div>
        <div className="text-right text-sm font-semibold whitespace-nowrap text-foreground tabular-nums max-md:[grid-area:val]">
          {value}
        </div>
        <ChevronRight className="size-4 text-faint group-hover:text-foreground max-md:hidden" aria-hidden="true" />
      </div>
    </li>
  )
}

function GroupLabel({ crit, children }: { crit?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-center gap-1.5 px-2 pt-3 pb-1.5 text-[0.6875rem] font-semibold tracking-wider uppercase tabular-nums first:pt-1',
        crit ? 'text-status-crit-ink' : 'text-muted-foreground',
      )}
    >
      {crit ? <TriangleAlert className="size-[0.8125rem]" aria-hidden="true" /> : null}
      {children}
    </div>
  )
}

function RowList({ rows, today }: { rows: ReceivableRow[]; today: string }) {
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row, i) => (
        <PaymentRow key={row.id} row={row} today={today} first={i === 0} />
      ))}
    </ul>
  )
}

function PaymentList({ clientId, rows, today }: { clientId: string; rows: ReceivableRow[]; today: string }) {
  const [view, setView] = useState<View>('receber')
  const openDetail = useOpenDetail()

  const lists: Record<View, ReceivableRow[]> = {
    receber: rows.filter((row) => !isFinancialPaid(row)).sort(compareReceivables),
    atraso: rows.filter(isFinancialOverdue).sort(compareReceivables),
    recebidas: rows
      .filter(isFinancialPaid)
      .sort((a, b) => paidKey(b).localeCompare(paidKey(a)) || b.id.localeCompare(a.id)),
  }
  const list = lists[view]
  const shown = list.slice(0, LIMIT)
  const order = view === 'recebidas' ? 'por pagamento' : 'por vencimento'

  let body: ReactNode
  if (list.length === 0) {
    if (view === 'recebidas') {
      body = (
        <Empty icon={CircleArrowDown} title="Nada recebido deste cliente ainda">
          A primeira parcela paga aparece aqui, com a data do pagamento.
        </Empty>
      )
    } else {
      const n = lists.recebidas.length
      body = (
        <Empty
          icon={CircleCheck}
          title={view === 'atraso' ? 'Nenhuma parcela em atraso' : 'Nada a receber deste cliente'}
          action={
            n > 0 ? (
              <Button
                variant="outline"
                size="sm"
                className="bg-card text-[0.8125rem]"
                onClick={() => setView('recebidas')}
              >
                Ver as recebidas
              </Button>
            ) : null
          }
        >
          {view === 'atraso'
            ? 'Tudo o que venceu foi pago.'
            : `${n === 1 ? 'A única parcela' : `As ${n} parcelas`} deste cliente já ${n === 1 ? 'foi recebida' : 'foram recebidas'}.`}
        </Empty>
      )
    }
  } else if (view === 'receber') {
    const late = shown.filter(isFinancialOverdue)
    const upcoming = shown.filter((row) => !isFinancialOverdue(row))
    const lateAll = list.filter(isFinancialOverdue)
    const upcomingAll = list.filter((row) => !isFinancialOverdue(row))
    body = (
      <>
        {late.length > 0 ? (
          <>
            <GroupLabel crit>
              Em atraso · {lateAll.length} · {formatCurrencyBRL(sum(lateAll))}
            </GroupLabel>
            <RowList rows={late} today={today} />
          </>
        ) : null}
        {upcoming.length > 0 ? (
          <>
            <GroupLabel>
              A vencer · {upcomingAll.length} · {formatCurrencyBRL(sum(upcomingAll))}
            </GroupLabel>
            <RowList rows={upcoming} today={today} />
          </>
        ) : null}
      </>
    )
  } else {
    body = <RowList rows={shown} today={today} />
  }

  const more: DetailRef = { kind: 'recorte', id: `cli.${VIEW_RECORTE[view]}.${clientId}` }

  return (
    <Card>
      <div className="border-b border-border px-5 pt-4 pb-3 max-sm:px-4 max-sm:pt-3.5">
        <div className="flex min-h-9 items-center gap-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h4 className="text-xs font-medium tracking-wider whitespace-nowrap text-muted-foreground uppercase">
              Parcelas
            </h4>
            <span className="truncate text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {list.length} · {formatCurrencyBRL(sum(list))} · {order}
            </span>
          </div>
        </div>
        <ViewChips
          view={view}
          counts={{ receber: lists.receber.length, atraso: lists.atraso.length, recebidas: lists.recebidas.length }}
          onChange={setView}
        />
      </div>
      <div className="px-3 pt-2 pb-3 max-sm:px-2 max-sm:pt-1.5">
        {body}
        {list.length > LIMIT ? (
          <div className="flex justify-center px-4 pt-3 pb-1">
            <Button
              variant="outline"
              size="sm"
              className="w-full max-w-[22rem] bg-card text-[0.8125rem]"
              onClick={() => openDetail(more)}
            >
              Ver as {list.length} {VIEW_NOUN[view]}
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  )
}

export default function ClientPayments({ client }: { client: { id: string; name: string } }) {
  const { canView } = useMenuPermissions('receivables')
  /* Sem acesso ao financeiro, a seção some inteira (o mesmo gate do link do
     "Valor Total Faturado"). A consulta nem sai: a RLS recusaria. */
  const query = useClientReceivables(canView ? client.id : null)
  const today = todayLocal()

  if (!canView) return null

  if (query.isLoading) {
    return (
      <section aria-labelledby="cliente-pagamentos">
        <Header clientName={client.name} showLink={false} />
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-[5.25rem]" />
          ))}
        </div>
        <Card className="p-6 max-sm:p-5" aria-busy="true">
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        </Card>
      </section>
    )
  }

  if (query.isError) {
    return (
      <section aria-labelledby="cliente-pagamentos">
        <Header clientName={client.name} showLink={false} />
        <ErrorState
          title="Não foi possível carregar os pagamentos"
          description="As parcelas deste cliente não foram lidas. Os totais e a lista estariam errados, então não são mostrados."
          error={query.error}
          onRetry={() => {
            void query.refetch()
          }}
        />
      </section>
    )
  }

  const rows = query.data ?? []

  if (rows.length === 0) {
    return (
      <section aria-labelledby="cliente-pagamentos">
        <Header clientName={client.name} showLink={false} />
        <Card>
          <Empty icon={Wallet} title="Nenhuma parcela deste cliente" className="py-10">
            Parcelas nascem quando um contrato dele é aprovado, ou são lançadas à mão em Contas a Receber.
          </Empty>
        </Card>
      </section>
    )
  }

  const upcoming = rows.filter(isFinancialForecast)
  const late = rows.filter(isFinancialOverdue)
  const next = [...upcoming].sort(compareReceivables)[0]
  const firstLate = [...late].sort(compareReceivables)[0]
  const upcomingSum = sum(upcoming)
  const lateSum = sum(late)
  const valueClass = 'leading-7 tabular-nums whitespace-nowrap truncate'

  return (
    <section aria-labelledby="cliente-pagamentos">
      <Header clientName={client.name} showLink />
      {/* Dois cartões (o "Recebido" do protótipo saiu: repete o "Valor Total
          Faturado"). Mesma grade do protótipo: dois lado a lado no celular,
          colunas de um terço a partir de 640px. */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <FinancialStatCard
          label="A vencer"
          value={formatCurrencyBRL(upcomingSum)}
          valueClassName={cn('text-blue-600 dark:text-blue-400', valueClass)}
          to={upcomingSum ? { kind: 'recorte', id: `cli.previsto.${client.id}` } : null}
          hint={`A vencer ${formatCurrencyBRL(upcomingSum)}: ver as ${upcoming.length} ${plural(upcoming.length, 'parcela', 'parcelas')}`}
          sub={upcomingSum ? (next ? `próxima em ${formatDateBR(next.due_date)}` : undefined) : 'nenhuma parcela'}
        />
        <FinancialStatCard
          label="Em atraso"
          value={formatCurrencyBRL(lateSum)}
          valueClassName={cn('text-rose-600 dark:text-rose-400', valueClass)}
          to={lateSum ? { kind: 'recorte', id: `cli.atraso.${client.id}` } : null}
          hint={`Em atraso ${formatCurrencyBRL(lateSum)}: ver as ${late.length} ${plural(late.length, 'parcela', 'parcelas')}`}
          sub={
            lateSum
              ? `${late.length} ${plural(late.length, 'parcela', 'parcelas')} · desde ${shortDate(firstLate.due_date)}`
              : 'nenhuma parcela'
          }
        />
      </div>
      <PaymentList clientId={client.id} rows={rows} today={today} />
    </section>
  )
}
