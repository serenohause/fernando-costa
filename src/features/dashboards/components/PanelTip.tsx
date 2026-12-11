import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MousePointerClick } from 'lucide-react'
import { TIP_BOX } from '@/components/shared/info-tip'
import { cn } from '@/lib/utils'

/*
  O TOOLTIP DOS PAINÉIS (`.tip` de prototypes/paineis.html): um só por gráfico,
  para mouse e teclado. Segue o cursor a 14px e vira para o outro lado perto da
  borda da janela, como `placeTip` do protótipo.

  EM PORTAL NO <body>: a página anima a entrada com `transform`
  (RouteTransition), e `position: fixed` dentro de um ancestral com transform
  passa a ser relativo a ele — o balão apareceria deslocado.
*/
type TipState = { x: number; y: number; content: ReactNode } | null

export function usePanelTip() {
  const [tip, setTip] = useState<TipState>(null)

  const show = useCallback((x: number, y: number, content: ReactNode) => {
    setTip({ x, y, content })
  }, [])
  const hide = useCallback(() => setTip(null), [])

  /* Os quatro gestos do protótipo: mover, sair, focar e desfocar. */
  const bind = useCallback(
    (content: () => ReactNode) => ({
      onMouseMove: (event: React.MouseEvent) => show(event.clientX, event.clientY, content()),
      onMouseLeave: hide,
      onFocus: (event: React.FocusEvent<Element>) => {
        const r = event.currentTarget.getBoundingClientRect()
        show(r.left + r.width / 2, r.top + r.height / 2, content())
      },
      onBlur: hide,
    }),
    [show, hide],
  )

  return { tip, bind, show, hide, node: <PanelTipBox tip={tip} /> }
}

function PanelTipBox({ tip }: { tip: TipState }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !tip) return
    const r = el.getBoundingClientRect()
    let left = tip.x + 14
    let top = tip.y + 14
    if (left + r.width > window.innerWidth - 8) left = tip.x - r.width - 14
    if (left < 8) left = 8
    if (top + r.height > window.innerHeight - 8) top = tip.y - r.height - 14
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [tip])

  if (!tip) return null

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className={cn(TIP_BOX, 'pointer-events-none fixed z-[100] min-w-44 max-w-64')}
    >
      {tip.content}
    </div>,
    document.body,
  )
}

export function TipTitle({ children }: { children: ReactNode }) {
  return <p className="mb-1 font-semibold">{children}</p>
}

export function TipRow({
  label,
  value,
  swatch,
  line = false,
}: {
  label: ReactNode
  value: ReactNode
  /* Classe de fundo da chave da série (`bg-chart-accent`...). */
  swatch?: string
  /* A chave espelha a marca (prototypes/graficos.html): traço para linha,
     quadrado reto para barra e área — nunca quadradinho arredondado. */
  line?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-1.5 text-soft">
        {swatch ? <ChartKey className={swatch} line={line} /> : null}
        {label}
      </span>
      <strong className="font-semibold tabular-nums">{value}</strong>
    </div>
  )
}

/* `.key` / `.key--line` do protótipo: 10×10 reto, ou traço de 14×2. */
export function ChartKey({ className, line = false }: { className?: string; line?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 ${line ? 'h-0.5 w-3.5' : 'size-2.5'} ${className ?? ''}`}
    />
  )
}

export function TipSeparator() {
  return <div className="my-1 border-t" />
}

/* A dica de clique no pé do balão (`.tip__hint` de prototypes/janelas.html). */
export function TipHint({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 mb-0 flex items-center gap-1 text-muted-foreground">
      <MousePointerClick className="size-3 min-w-0 shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}
