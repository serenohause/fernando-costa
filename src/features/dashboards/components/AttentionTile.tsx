import type { ReactNode } from 'react'
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { FICHA_ATTR, refKey, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import { TipLabel, type InfoTipProps } from '@/components/shared/info-tip'
import { cn } from '@/lib/utils'

/*
  O LADRILHO DA FAIXA DE ATENÇÃO — o elemento de assinatura de
  prototypes/paineis.html, a mesma peça nos três painéis.

  FAIXA ÚNICA (aprovada em 2026-12-11, prototypes/paineis.html `.attn--strip`):
  os alertas moram num cartão só (`AttentionStrip`), lado a lado e separados por
  fio, sem o quadrado do ícone — com 5 alertas no Executivo os ladrilhos
  soltos ficavam espremidos. O status continua com ícone + palavra.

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
    ink: 'text-status-crit-ink',
  },
  warn: {
    Icon: TriangleAlert,
    word: 'Atenção',
    ink: 'text-status-warn-ink',
  },
  ok: {
    Icon: CircleCheck,
    word: 'Em dia',
    ink: 'text-status-ok-ink',
  },
} as const

/* O cartão da faixa: um só, com os alertas lado a lado (empilhados no
   celular), separados por fio. */
const COLS = { 3: 'md:grid-cols-3', 5: 'md:grid-cols-5' } as const

export function AttentionStrip({
  label,
  cols,
  loading,
  dataTour,
  children,
}: {
  label: string
  cols: keyof typeof COLS
  loading: boolean
  dataTour?: string
  children: ReactNode
}) {
  if (loading) return <Skeleton className="h-[5.5rem] rounded-xl" />
  return (
    <section
      aria-label={label}
      data-tour={dataTour}
      className={cn(
        'grid overflow-hidden rounded-xl border bg-card divide-y divide-border md:divide-x md:divide-y-0',
        COLS[cols],
      )}
    >
      {children}
    </section>
  )
}

export default function AttentionTile({
  status,
  label,
  value,
  sub,
  hint,
  onClick,
  to,
  dataTour,
  dica,
}: {
  status: AttentionStatus
  label: string
  value: ReactNode
  sub?: ReactNode
  hint: string
  onClick?: () => void
  to?: DetailRef
  dataTour?: string
  /* A dica "i" depois do rótulo (prototypes/dicas.html). */
  dica?: InfoTipProps['dica']
}) {
  const openDetail = useOpenDetail()
  const s = STATUS[status]
  const open = to ? () => openDetail(to) : onClick
  const content = (
    <>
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
          {dica ? <TipLabel dica={dica}>{label}</TipLabel> : label}
        </span>
        <span className="mt-0.5 flex flex-wrap items-baseline gap-2">
          <strong className="text-[1.375rem] font-bold leading-[1.2] tracking-[-0.02em] tabular-nums">{value}</strong>
          {sub ? <span className="text-[0.8125rem] text-soft tabular-nums">{sub}</span> : null}
        </span>
      </span>
    </>
  )

  /* `line-height: normal`: no protótipo o ladrilho é um <button> sem reset, e
     herda o entrelinha padrão do navegador — é a altura aprovada. */
  const base =
    '[line-height:normal] relative grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3.5 text-left text-inherit'

  if (!open) {
    return (
      <div className={base} data-tour={dataTour}>
        {content}
      </div>
    )
  }

  /* O ladrilho é um container com o ALVO ESTICADO (o `.hit` de
     prototypes/dicas.html): a dica "i" do rótulo fica por cima dele, fora do
     <button> — botão dentro de botão é HTML inválido. O nome do alvo é o que o
     <button> de antes lia do conteúdo; o `title` continua sendo o `hint`. */
  const name = [s.word, label, value, sub]
    .filter((part) => typeof part === 'string' || typeof part === 'number')
    .join(' ')
  return (
    <div
      data-tour={dataTour}
      className={cn(
        base,
        'group transition-colors duration-150 stat-hover:bg-elevated hit-focus:bg-elevated hit-focus:shadow-[inset_0_0_0_1px_var(--color-ring)]',
      )}
    >
      <button
        type="button"
        data-stat-hit=""
        title={hint}
        aria-label={name}
        onClick={open}
        {...(to ? { [FICHA_ATTR]: refKey(to) } : {})}
        className="absolute inset-0 m-0 cursor-pointer border-0 bg-transparent p-0 outline-none"
      />
      {content}
      <ChevronRight className="size-4 shrink-0 text-faint group-stat-hover:text-foreground" aria-hidden="true" />
    </div>
  )
}
