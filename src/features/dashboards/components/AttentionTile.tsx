import type { ReactNode } from 'react'
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert, type LucideIcon } from 'lucide-react'
import { FICHA_ATTR, refKey, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import { cn } from '@/lib/utils'

/*
  O LADRILHO DA FAIXA DE ATENÇÃO — o elemento de assinatura de
  prototypes/paineis.html, a mesma peça nos três painéis.

  Estado sempre com ícone + palavra (Crítico / Atenção / Em dia), nunca só cor.
  As cores são os tokens `--status-*` do index.css.

  SEM DESTINO, NÃO É BOTÃO: quando a pessoa não tem o menu da tela de destino
  (`onClick` ausente), o ladrilho vira bloco estático e perde o chevron — um
  chevron que não leva a lugar nenhum promete uma porta que a barra lateral
  dela não tem. Mesmo critério de ClientLink.tsx.

  `to` ABRE A JANELA DE DETALHE (o recorte por trás do número, prototypes/
  janelas.html) no lugar de navegar: a janela sempre tem destino, e o que a
  pessoa pode ler quem decide é a RLS. Marca `data-ficha` para o foco voltar ao
  ladrilho quando a janela fecha.
*/
export type AttentionStatus = 'crit' | 'warn' | 'ok'

const STATUS = {
  crit: {
    Icon: CircleAlert,
    word: 'Crítico',
    tile: 'bg-status-crit-surface border-status-crit-border text-status-crit-ink',
    ink: 'text-status-crit-ink',
  },
  warn: {
    Icon: TriangleAlert,
    word: 'Atenção',
    tile: 'bg-status-warn-surface border-status-warn-border text-status-warn-ink',
    ink: 'text-status-warn-ink',
  },
  ok: {
    Icon: CircleCheck,
    word: 'Em dia',
    tile: 'bg-status-ok-surface border-status-ok-border text-status-ok-ink',
    ink: 'text-status-ok-ink',
  },
} as const

export default function AttentionTile({
  status,
  icon: TileIcon,
  label,
  value,
  sub,
  hint,
  onClick,
  to,
  dataTour,
}: {
  status: AttentionStatus
  icon: LucideIcon
  label: string
  value: ReactNode
  sub?: ReactNode
  hint: string
  onClick?: () => void
  to?: DetailRef
  dataTour?: string
}) {
  const openDetail = useOpenDetail()
  const s = STATUS[status]
  const open = to ? () => openDetail(to) : onClick
  const content = (
    <>
      <span className={cn('flex size-9 items-center justify-center rounded-md border', s.tile)}>
        <TileIcon className="size-[1.125rem] shrink-0" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-[0.8125rem] font-medium text-soft">
          <span
            className={cn(
              'mb-px flex items-center gap-1 text-[0.6875rem] font-semibold uppercase tracking-wider',
              s.ink,
            )}
          >
            <s.Icon className="size-3 shrink-0" aria-hidden="true" />
            {s.word}
          </span>
          {label}
        </span>
        <span className="mt-0.5 flex flex-wrap items-baseline gap-2">
          <strong className="text-[1.375rem] font-bold leading-[1.2] tracking-[-0.02em] tabular-nums">
            {value}
          </strong>
          {sub ? <span className="text-[0.8125rem] text-soft tabular-nums">{sub}</span> : null}
        </span>
      </span>
    </>
  )

  /* `line-height: normal`: no protótipo o ladrilho é um <button> sem reset, e
     herda o entrelinha padrão do navegador — é a altura aprovada. */
  const base =
    '[line-height:normal] relative grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl border bg-card py-3 pr-3 pl-3.5 text-left text-inherit'

  if (!open) {
    return (
      <div className={base} data-tour={dataTour}>
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      title={hint}
      onClick={open}
      data-tour={dataTour}
      {...(to ? { [FICHA_ATTR]: refKey(to) } : {})}
      className={cn(
        base,
        'group cursor-pointer transition-[background-color,border-color] duration-150 hover:border-faint hover:bg-elevated focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none',
      )}
    >
      {content}
      <ChevronRight
        className="size-4 shrink-0 text-faint group-hover:text-foreground"
        aria-hidden="true"
      />
    </button>
  )
}
