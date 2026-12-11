import { Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Delta } from '../overview'

/*
  O delta de KPI do protótipo dos painéis: a ÚNICA coisa verde/vermelha num KPI.
  Seta + número na cor do status, e a referência ("vs nov") em texto neutro. O
  número do KPI fica sempre em --foreground.

  `none` é o caso que o protótipo não cobre (mês anterior zerado): mesmo
  tratamento neutro do "igual", com a palavra "sem base" — dizer "igual" ali
  seria mentir.
*/
export default function DeltaText({
  delta,
  reference,
  masked = false,
}: {
  delta: Delta
  reference?: string
  /* Modo privacidade: delta de um valor em dinheiro vira "••%", sem seta nem cor. */
  masked?: boolean
}) {
  const ref = reference ? <span className="whitespace-nowrap">{reference}</span> : null

  if (masked) {
    return (
      <>
        <span className="whitespace-nowrap tabular-nums text-muted-foreground">••%</span>
        {ref}
      </>
    )
  }

  if (delta.direction === 'flat' || delta.direction === 'none') {
    return (
      <>
        <span className="inline-flex items-center gap-[0.1875rem] whitespace-nowrap font-semibold tabular-nums text-muted-foreground">
          <Minus className="size-3.5 shrink-0" aria-hidden="true" />
          {delta.direction === 'flat' ? 'igual' : 'sem base'}
        </span>
        {ref}
      </>
    )
  }

  const up = delta.direction === 'up'
  const Icon = up ? TrendingUp : TrendingDown

  return (
    <>
      <span
        className={cn(
          'inline-flex items-center gap-[0.1875rem] whitespace-nowrap font-semibold tabular-nums',
          delta.good ? 'text-status-ok-ink' : 'text-status-crit-ink',
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {up ? '+' : '−'}
        {delta.text}
        <span className="sr-only"> ({delta.good ? 'melhor' : 'pior'})</span>
      </span>
      {ref}
    </>
  )
}
