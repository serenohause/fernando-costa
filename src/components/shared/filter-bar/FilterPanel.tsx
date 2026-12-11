import { useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/*
  O RECIPIENTE DOS DOIS PAINÉIS DO FILTRO (Período e Filtros).

  ≥ 640px: popover preso ao controle, alinhado pela direita, 6px abaixo
  (protótipo `.pop`: top: calc(100% + 0.375rem); right: 0).
  < 640px: SHEET DE BAIXO, com alça, título, fechar e fundo escurecido
  (protótipo, item 6). A sheet cobre a lista, por isso no celular o rodapé dos
  Filtros diz "Ver N resultados".

  Os dois são Radix — Popover e Dialog — pelo que eles já resolvem e o
  protótipo exige: Esc fecha, clique fora fecha, e na sheet o foco fica preso
  dentro e a página de trás não rola. Os dois vão em portal: a área da página
  rola dentro de um `overflow-y-auto`, e um painel posicionado lá dentro seria
  cortado.

  O BOTÃO QUE ABRE É DE QUEM CHAMA, e não um `Trigger` do Radix: no Período ele
  mora no meio da peça ‹ [botão] ›, e quem posiciona o popover é a peça inteira
  (`anchorRef`). Por isso o foco de volta é feito aqui: ao fechar por Esc, por
  "Pronto" ou por escolher um preset, o foco volta ao botão; ao fechar por
  clique fora, não (protótipo, `closePop(false)`).

  O `zIndex` acompanha as camadas do projeto (popover 99999 em ui/popover.tsx,
  sheet 40000 em ui/sheet.tsx).
*/

const MOBILE_QUERY = '(max-width: 39.99rem)'

function subscribe(callback: () => void) {
  const media = window.matchMedia(MOBILE_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

export function useIsMobileFilter() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
}

export type FilterPanelProps = {
  id: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /* A peça a que o popover se alinha (o botão, ou ‹ [botão] › no Período). */
  anchorRef: RefObject<HTMLElement | null>
  /* O botão que abre: recebe o foco de volta e não conta como "clique fora". */
  triggerRef: RefObject<HTMLElement | null>
  title: string
  subtitle: string
  ariaLabel: string
  className?: string
  /* Para onde vai o foco ao abrir: o preset marcado, o primeiro campo. */
  initialFocus?: RefObject<HTMLElement | null>
  /* Esc com uma lista aberta lá dentro (o select com busca) fecha só a lista. */
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  /* Camada da sheet. Dentro da janela de detalhe (50000) precisa ir acima dela. */
  sheetZ?: number
  children: (mobile: boolean) => ReactNode
}

export function FilterPanel({
  id,
  open,
  onOpenChange,
  anchorRef,
  triggerRef,
  title,
  subtitle,
  ariaLabel,
  className,
  initialFocus,
  onEscapeKeyDown,
  sheetZ = 45000,
  children,
}: FilterPanelProps) {
  const mobile = useIsMobileFilter()
  const closedByOutside = useRef(false)

  const focusFirst = (event: Event) => {
    closedByOutside.current = false
    event.preventDefault()
    requestAnimationFrame(() => initialFocus?.current?.focus())
  }

  const returnFocus = (event: Event) => {
    event.preventDefault()
    if (!closedByOutside.current) triggerRef.current?.focus()
    closedByOutside.current = false
  }

  if (mobile) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 bg-black/35" style={{ zIndex: sheetZ - 1 }} />
          <DialogPrimitive.Content
            id={id}
            aria-label={ariaLabel}
            onOpenAutoFocus={focusFirst}
            onCloseAutoFocus={returnFocus}
            onEscapeKeyDown={onEscapeKeyDown}
            className={cn(
              'fixed inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl border border-b-0 border-border bg-popover pb-[env(safe-area-inset-bottom)] text-foreground shadow-lg outline-hidden',
              'animate-in slide-in-from-bottom duration-200 ease-out',
              className,
            )}
            style={{ zIndex: sheetZ }}
          >
            <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-10 rounded-full bg-border" />
            <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-1">
              <div>
                <DialogPrimitive.Title className="m-0 text-base font-semibold">{title}</DialogPrimitive.Title>
                <DialogPrimitive.Description className="m-0 text-[0.8125rem] text-muted-foreground">
                  {subtitle}
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close
                aria-label="Fechar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground hover:bg-accent [&_svg]:h-5 [&_svg]:w-5"
              >
                <X />
              </DialogPrimitive.Close>
            </div>
            {children(true)}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    )
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Anchor virtualRef={anchorRef as RefObject<HTMLElement>} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          id={id}
          role="dialog"
          align="end"
          sideOffset={6}
          avoidCollisions={false}
          aria-label={ariaLabel}
          onOpenAutoFocus={focusFirst}
          onCloseAutoFocus={returnFocus}
          onEscapeKeyDown={onEscapeKeyDown}
          onInteractOutside={(event) => {
            const target = event.target as Node | null
            /* O próprio botão de abrir: quem fecha é o clique dele. */
            if (target && anchorRef.current?.contains(target)) {
              event.preventDefault()
              return
            }
            closedByOutside.current = true
          }}
          className={cn(
            'rounded-[calc(var(--radius)+2px)] border border-border bg-popover text-foreground shadow-lg outline-hidden',
            'animate-in fade-in-0 slide-in-from-top-1 duration-[120ms] ease-out',
            className,
          )}
          style={{ zIndex: 99999 }}
        >
          {children(false)}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/* A legenda do painel no desktop ("PERÍODO POR VENCIMENTO", "FILTROS"). Na
   sheet ela some: o título da sheet já diz o mesmo. */
export function PanelCaption({ children, mobile }: { children: ReactNode; mobile: boolean }) {
  if (mobile) return null
  return (
    <p className="m-0 px-3 pt-2.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  )
}
