import { useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, Search } from 'lucide-react'
import { STATUS_DOT } from '@/components/shared/filter-bar/StatusChips'
import { foldText } from '@/lib/search-pattern'
import type { FilterTone } from '@/lib/list-filter'
import { cn } from '@/lib/utils'

/*
  O MENU DE UMA DIMENSÃO (prototypes/janelas-filtro-v2.html, `.menu`).

  Popover do Radix em portal, como o FilterPanel: dentro da janela de detalhe
  (um Dialog modal) só uma camada do Radix recebe foco e Esc sem fechar a
  janela por baixo. Preso ao botão, 6px abaixo, à esquerda (o de ordenar, à
  direita); a altura vai até o fim da tela (mínimo 10rem, máximo 21rem). Não
  vira para cima: encurta.

  TECLADO (protótipo, COMPORTAMENTO): ↑↓ andam em volta, Home/End, Espaço/Enter
  marcam SEM fechar (o ordenar fecha), letra pula para o item que começa com
  ela — ou cai no campo "Filtrar …", se o menu tem —, ←/→ trocam para o menu
  vizinho, Tab fecha, Esc fecha. Fechar por teclado devolve o foco ao botão;
  por clique fora, não.
*/

export type MenuFocus = 'first' | 'last' | 'none'

const REM = 16
const SIZE = { normal: 16.5, wide: 18.5 }

export function FilterMenu({
  id,
  anchorRef,
  align,
  wide = false,
  label,
  focus,
  onClose,
  onNeighbor,
  children,
}: {
  id: string
  anchorRef: RefObject<HTMLElement | null>
  align: 'start' | 'end'
  wide?: boolean
  label: string
  focus: MenuFocus
  onClose: () => void
  onNeighbor: (step: 1 | -1) => void
  children: ReactNode
}) {
  const contentRef = useRef<HTMLDivElement>(null)
  /* Fechar por Esc, Tab ou escolha devolve o foco ao botão; clique fora e
     troca de menu (←/→), não. */
  const returnFocus = useRef(true)

  const rect = anchorRef.current?.getBoundingClientRect()
  const width = (wide ? SIZE.wide : SIZE.normal) * REM
  const top = rect ? rect.bottom + 6 : 0
  const maxHeight = Math.max(160, Math.min(336, window.innerHeight - top - 12))
  let alignOffset = 0
  if (rect && align === 'start') {
    const overflow = rect.left + width + 8 - window.innerWidth
    if (overflow > 0) alignOffset = -overflow
  }

  const items = () => [...(contentRef.current?.querySelectorAll<HTMLElement>('[data-mi]') ?? [])]
  const searchInput = () => contentRef.current?.querySelector<HTMLInputElement>('[data-msearch]') ?? null

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = items()
    const active = document.activeElement as HTMLElement | null
    const i = active ? list.indexOf(active) : -1
    const search = searchInput()
    const inSearch = Boolean(search && active === search)
    const move = (n: number) => {
      event.preventDefault()
      if (!list.length) return
      list[(n + list.length) % list.length]?.focus({ preventScroll: false })
    }
    if (event.key === 'ArrowDown') return move(inSearch ? 0 : i + 1)
    if (event.key === 'ArrowUp') {
      if (i === 0 && search) {
        event.preventDefault()
        return search.focus()
      }
      return move(inSearch || i < 0 ? list.length - 1 : i - 1)
    }
    if ((event.key === 'Home' || event.key === 'End') && !inSearch) return move(event.key === 'Home' ? 0 : list.length - 1)
    if (event.key === 'Tab') {
      event.preventDefault()
      returnFocus.current = true
      return onClose()
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !inSearch) {
      event.preventDefault()
      returnFocus.current = false
      return onNeighbor(event.key === 'ArrowRight' ? 1 : -1)
    }
    if (event.key === 'Enter' && inSearch) {
      event.preventDefault()
      return list[0]?.click()
    }
    if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey && !inSearch) {
      /* O "/" do host (foco na busca da lista) não vale aqui dentro. */
      event.stopPropagation()
      if (search) return search.focus()
      const key = foldText(event.key)
      const order = [...list.slice(i + 1), ...list.slice(0, i + 1)]
      const hit = order.find((el) => foldText(el.dataset.label ?? '').startsWith(key))
      if (hit) {
        event.preventDefault()
        hit.focus()
      }
    }
  }

  return (
    <PopoverPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <PopoverPrimitive.Anchor virtualRef={anchorRef as RefObject<HTMLElement>} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={contentRef}
          id={id}
          role="menu"
          aria-label={label}
          align={align}
          alignOffset={alignOffset}
          sideOffset={6}
          avoidCollisions={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            returnFocus.current = true
            if (focus === 'none') return
            requestAnimationFrame(() => {
              const list = items()
              const target = focus === 'last' ? list[list.length - 1] : (searchInput() ?? list[0])
              target?.focus({ preventScroll: true })
            })
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (returnFocus.current) anchorRef.current?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={() => {
            returnFocus.current = true
          }}
          onInteractOutside={(event) => {
            const target = event.target as Node | null
            /* O próprio botão: quem fecha é o clique dele. */
            if (target && anchorRef.current?.contains(target)) {
              event.preventDefault()
              return
            }
            returnFocus.current = false
          }}
          onKeyDown={onKeyDown}
          className={cn(
            'flex flex-col rounded-[calc(var(--radius)+2px)] border border-border bg-popover text-foreground shadow-lg outline-hidden',
            'animate-in fade-in-0 slide-in-from-top-1 duration-[120ms] ease-out',
            wide ? 'w-[18.5rem]' : 'w-[16.5rem]',
          )}
          style={{ zIndex: 99999, maxHeight }}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/* ── Peças de dentro do menu (e da sheet) ──────────────────────────────── */

export function MenuCaption({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 px-3 pt-2.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  )
}

export function MenuGroup({ children }: { children: ReactNode }) {
  return (
    <p
      role="presentation"
      className="m-0 px-2 pt-2 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground"
    >
      {children}
    </p>
  )
}

export function MenuList({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto p-1">{children}</div>
}

export function MenuSeparator() {
  return <div role="separator" className="-mx-1 my-1 h-px bg-border" />
}

export function MenuNone({ children }: { children: ReactNode }) {
  return <p className="m-0 px-2 py-3 text-center text-[0.8125rem] text-muted-foreground">{children}</p>
}

export function MenuFoot({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border py-1.5 pr-2 pl-1.5">{children}</div>
  )
}

/* O "Limpar …" sublinhado (`.linkish`). */
export function LinkishButton({
  disabled = false,
  onClick,
  children,
}: {
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="cursor-pointer rounded-sm border-0 bg-transparent px-1.5 py-1 text-[0.8125rem] font-medium text-soft underline decoration-faint underline-offset-[3px] hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
    >
      {children}
    </button>
  )
}

export function MenuSearch({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (value: string) => void
  /* "Filtrar projetos…" */
  label: string
}) {
  return (
    <div className="relative px-2 py-1">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-[1.125rem] size-3.5 -translate-y-1/2 text-faint"
      />
      <input
        type="text"
        data-msearch=""
        autoComplete="off"
        placeholder={`${label}…`}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-md border border-input bg-card pr-2 pl-[1.875rem] text-[0.8125rem] text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:shadow-[0_0_0_1px_hsl(var(--ring))] focus-visible:outline-hidden"
      />
    </div>
  )
}

const ITEM =
  'flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent text-left text-foreground outline-none hover:bg-accent focus-visible:bg-accent focus-visible:shadow-[inset_0_0_0_1px_hsl(var(--ring))]'

function itemSize(sheet: boolean) {
  return sheet ? 'min-h-11 p-1 text-[0.9375rem]' : 'min-h-8 px-2 py-1 text-[0.8125rem]'
}

/* Caixa de marcar + (ponto) + rótulo + contagem. No menu é `menuitemcheckbox`
   fora da ordem do Tab; na sheet, `checkbox` comum. */
export function CheckItem({
  label,
  tone,
  count,
  countLabel,
  checked,
  dimmed = false,
  sheet = false,
  focusRef,
  onToggle,
}: {
  label: string
  tone?: FilterTone
  count: number
  countLabel: string
  checked: boolean
  dimmed?: boolean
  sheet?: boolean
  focusRef?: RefObject<HTMLButtonElement | null>
  onToggle: () => void
}) {
  return (
    <button
      ref={focusRef}
      type="button"
      data-mi=""
      data-label={label}
      role={sheet ? 'checkbox' : 'menuitemcheckbox'}
      aria-checked={checked}
      tabIndex={sheet ? undefined : -1}
      onClick={onToggle}
      className={cn(ITEM, itemSize(sheet))}
    >
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-[4px] border',
          sheet ? 'size-[1.125rem]' : 'size-4',
          checked ? 'border-primary bg-primary text-primary-foreground' : 'border-faint bg-card text-transparent',
        )}
      >
        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
      </span>
      {tone ? <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[tone])} /> : null}
      <span className={cn('min-w-0 flex-1 truncate', dimmed && 'text-muted-foreground')}>{label}</span>
      <span
        aria-label={countLabel}
        className={cn(
          'min-w-5 shrink-0 text-right text-muted-foreground tabular-nums',
          sheet ? 'text-[0.8125rem]' : 'text-xs',
        )}
      >
        {count}
      </span>
    </button>
  )
}

/* Escolha única (ordenar, visão): só o ✓, sem caixa; a direção escrita embaixo
   (ordenar) ou o ponto e a contagem (visão), como no CheckItem. */
export function RadioItem({
  label,
  dir,
  tone,
  count,
  countLabel,
  checked,
  sheet = false,
  focusRef,
  onPick,
}: {
  label: string
  dir?: string
  tone?: FilterTone
  count?: number
  countLabel?: string
  checked: boolean
  sheet?: boolean
  focusRef?: RefObject<HTMLButtonElement | null>
  onPick: () => void
}) {
  return (
    <button
      ref={focusRef}
      type="button"
      data-mi=""
      data-label={label}
      role={sheet ? 'radio' : 'menuitemradio'}
      aria-checked={checked}
      tabIndex={sheet ? undefined : -1}
      onClick={onPick}
      className={cn(ITEM, itemSize(sheet))}
    >
      <Check
        aria-hidden="true"
        className={cn('size-4 shrink-0', checked ? 'text-foreground' : 'text-transparent')}
      />
      {tone ? <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[tone])} /> : null}
      <span className={cn('min-w-0 flex-1 truncate', count === 0 && 'text-muted-foreground')}>
        {label}
        {dir ? <small className="block text-xs leading-normal text-muted-foreground">{dir}</small> : null}
      </span>
      {count !== undefined ? (
        <span
          aria-label={countLabel}
          className={cn(
            'min-w-5 shrink-0 text-right text-muted-foreground tabular-nums',
            sheet ? 'text-[0.8125rem]' : 'text-xs',
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  )
}
