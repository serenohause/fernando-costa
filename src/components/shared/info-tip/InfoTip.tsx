import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DICAS, type Dica, type DicaId } from './dicas'
import { TIP_BOX } from './tip-box'

/*
  A DICA DE INFORMAÇÃO (prototypes/dicas.html): o "i" do Lucide ao lado de um
  rótulo, que abre um balão com a regra real do número.

  - Mouse: abre 300ms parado em cima; fecha 150ms depois de sair do ícone E do
    balão (dá para levar o mouse até o balão).
  - Teclado: é <button>, entra no Tab, abre no foco do teclado sem atraso e
    fecha no blur e no Esc (o foco fica no ícone). `aria-describedby` aponta
    para o balão, então o leitor lê a frase mesmo fechado.
  - Clique/toque: alterna e FIXA. Fecha ao tocar fora, no Esc ou ao abrir outra.
  - Uma aberta por vez: o estado é um só, para o app inteiro (`openTip`).
  - Nunca vira clique de quem a contém (stopPropagation em pointerdown,
    mousedown e click). Em cartão clicável o "i" fica POR CIMA do alvo esticado
    (`relative z-[1]`), fora do <button> do cartão.
  - Balão em portal no <body>, `position: fixed` (a página anima com
    transform). Prefere acima, centrado, com seta; vira para baixo se não cabe;
    encosta a 8px da borda e a seta segue o ícone.
  - Dentro da janela de detalhe (Dialog do Radix, modal): o <body> fica sem
    ponteiro e o clique fora fecha a janela. O balão volta a aceitar ponteiro
    (`pointer-events-auto`), segura o pointerdown, fica acima da camada da
    janela e o Esc fecha só a dica (escuta na captura da `window`, antes do
    Radix, que escuta na do `document`).
*/

const OPEN_DELAY = 300
const CLOSE_GRACE = 150
const EDGE = 8
const GAP = 8

type OpenTip = { id: string; pinned: boolean } | null

let openTip: OpenTip = null
const listeners = new Set<() => void>()
function setOpenTip(next: OpenTip) {
  openTip = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const snapshot = () => openTip

type Place = { left: number; top: number; side: 'top' | 'bottom'; ax: number }

function place(button: HTMLElement, pop: HTMLElement): Place {
  const b = button.getBoundingClientRect()
  const p = pop.getBoundingClientRect()
  const cx = b.left + b.width / 2
  const side = b.top - GAP - p.height < EDGE ? 'bottom' : 'top'
  let left = Math.round(cx - p.width / 2)
  left = Math.max(EDGE, Math.min(left, window.innerWidth - EDGE - p.width))
  const top = Math.round(side === 'top' ? b.top - GAP - p.height : b.bottom + GAP)
  const ax = Math.max(10, Math.min(p.width - 10, cx - left))
  return { left, top, side, ax }
}

export type InfoTipProps = {
  /* A dica do inventário, ou uma montada na hora (texto que muda com a tela). */
  dica: DicaId | Dica
  /* O que vem depois de "Sobre:" no leitor de tela. Padrão: o rótulo da dica. */
  label?: string
  /* `sm` (13px) ao lado de texto de 12px: cabeçalho de coluna, título de seção
     de janela, rótulo uppercase. */
  size?: 'md' | 'sm'
  className?: string
}

export function InfoTip({ dica, label, size = 'md', className }: InfoTipProps) {
  const tip: Dica = typeof dica === 'string' ? DICAS[dica] : dica
  const id = useId()
  const popId = `${id}-dica`
  const current = useSyncExternalStore(subscribe, snapshot, snapshot)
  const open = current?.id === id
  const pinned = open && current.pinned

  const buttonRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)
  const [pos, setPos] = useState<Place | null>(null)
  /* O foco que o Esc devolve ao ícone é programático e, depois de tecla, o
     navegador o trata como foco de teclado: sem isto a dica reabriria. */
  const refocusing = useRef(false)

  const clearTimers = () => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
  }
  const show = useCallback(
    (pin: boolean) => {
      window.clearTimeout(openTimer.current)
      window.clearTimeout(closeTimer.current)
      setOpenTip({ id, pinned: pin || (openTip?.id === id && openTip.pinned) })
    },
    [id],
  )
  const hide = useCallback(() => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    if (openTip?.id === id) setOpenTip(null)
  }, [id])
  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current)
    if (openTip?.id === id && openTip.pinned) return
    closeTimer.current = window.setTimeout(hide, CLOSE_GRACE)
  }

  /* Fecha se o ícone sai da tela aberto (troca de rota, janela que fecha). */
  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current)
      window.clearTimeout(closeTimer.current)
      if (openTip?.id === id) setOpenTip(null)
    },
    [id],
  )

  const reposition = useCallback(() => {
    const button = buttonRef.current
    const pop = popRef.current
    if (!button || !pop) return
    setPos(place(button, pop))
  }, [])

  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    reposition()
  }, [open, reposition])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      hide()
      if (document.activeElement !== buttonRef.current) {
        refocusing.current = true
        buttonRef.current?.focus({ preventScroll: true })
        refocusing.current = false
      }
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return
      hide()
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', reposition, { passive: true, capture: true })
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open, hide, reposition])

  const stop = (event: React.SyntheticEvent) => event.stopPropagation()

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-info-tip=""
        data-open={open ? '' : undefined}
        aria-label={`Sobre: ${label ?? tip.rotulo}`}
        aria-describedby={popId}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return
          window.clearTimeout(closeTimer.current)
          if (openTip?.id === id) return
          window.clearTimeout(openTimer.current)
          openTimer.current = window.setTimeout(() => show(false), OPEN_DELAY)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'mouse') return
          window.clearTimeout(openTimer.current)
          scheduleClose()
        }}
        onFocus={(event) => {
          if (!refocusing.current && event.currentTarget.matches(':focus-visible')) show(false)
        }}
        onBlur={() => {
          if (openTip?.id === id && !openTip.pinned) hide()
        }}
        onPointerDown={stop}
        onMouseDown={stop}
        onKeyDown={(event) => {
          /* Enter/Espaço no "i" não podem chegar na linha clicável de baixo. */
          if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
        }}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          clearTimers()
          if (pinned) hide()
          else show(true)
        }}
        className={cn(
          'relative z-[1] m-0 inline-flex shrink-0 cursor-help items-center justify-center rounded-full border-0 bg-transparent p-0 align-[-0.125em] text-muted-foreground transition-colors duration-150',
          "after:absolute after:rounded-full after:content-['']",
          'hover:text-foreground data-[open]:text-foreground',
          'focus-visible:text-foreground focus-visible:shadow-[0_0_0_2px_var(--color-card),0_0_0_3px_var(--color-ring)] focus-visible:outline-none',
          size === 'sm' ? 'size-[0.8125rem] after:-inset-[5.5px]' : 'size-3.5 after:-inset-[5px]',
          className,
        )}
      >
        <Info className="size-full" aria-hidden="true" />
      </button>
      {createPortal(
        <div
          ref={popRef}
          id={popId}
          role="tooltip"
          hidden={!open}
          data-side={pos?.side}
          onPointerEnter={() => window.clearTimeout(closeTimer.current)}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') scheduleClose()
          }}
          onPointerDown={stop}
          onMouseDown={stop}
          onClick={stop}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
          className={cn(
            TIP_BOX,
            'pointer-events-auto fixed z-[60000] w-max max-w-[min(18rem,calc(100vw-1rem))] text-left leading-[1.45] font-normal tracking-normal whitespace-normal normal-case',
            'animate-in fade-in-0 duration-[120ms] ease-out motion-reduce:animate-none',
            'data-[side=bottom]:slide-in-from-top-[2px] data-[side=top]:slide-in-from-bottom-[2px]',
          )}
        >
          <p className="m-0">{tip.texto}</p>
          {tip.meta ? <p className="mt-1 mb-0 text-muted-foreground">{tip.meta}</p> : null}
          <span
            aria-hidden="true"
            style={{ left: pos?.ax ?? '50%' }}
            className={cn(
              'absolute -ml-1 size-2 rotate-45 border bg-popover',
              pos?.side === 'bottom' ? '-top-[5px] border-r-0 border-b-0' : '-bottom-[5px] border-t-0 border-l-0',
            )}
          />
        </div>,
        document.body,
      )}
    </>
  )
}

/*
  O "i" GRUDADO NA ÚLTIMA PALAVRA (`.dica-label` + `.dica-glue` do protótipo):
  o rótulo quebra normal, mas a última palavra e o ícone nunca se separam — o
  "i" não fica sozinho numa linha. O ícone ganha .375rem à esquerda.
*/
export function TipLabel({
  children,
  className,
  ...tip
}: Omit<InfoTipProps, 'className'> & { children: string; className?: string }) {
  const text = children.replace(/\s+$/, '')
  const cut = text.lastIndexOf(' ')
  return (
    <span className={cn('min-w-0', className)}>
      {text.slice(0, cut + 1)}
      <span className="whitespace-nowrap">
        {text.slice(cut + 1)}
        <InfoTip {...tip} label={tip.label ?? text} className="ml-1.5" />
      </span>
    </span>
  )
}
