import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { ArrowLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FICHA_ATTR, InsideDetailWindow, useDetailWindowInternal } from './context'
import { ListFilterStore, type StoredListFilter } from '@/components/shared/list-filter'
import { LevelMeta, TITLE_ID } from './parts'
import { directionOf, refKey, type DetailRef } from './refs'
import type { DetailRenderer } from './types'

/*
  A JANELA DE DETALHE — uma só, montada uma vez no AppLayout
  (prototypes/janelas.html, "A JANELA").

  É o Dialog do app (Radix: foco preso, Esc fecha, `aria-modal`, rolagem da
  página travada) com a casca do protótipo: largura por tipo (recorte 40rem,
  ficha 45rem, diário 60rem), altura até min(88dvh, 54rem), tela cheia abaixo de
  40rem; a TRILHA no topo a partir do segundo nível; o X sempre no canto.

  O host desenha SÓ o nível de cima. Os de baixo existem como migalha, com o
  rótulo que o `useLabel` de cada tipo devolve (do cache, quase sempre).

  FOCO (protótipo, TECLADO):
  - abrir: foco no título (o leitor de tela anuncia a ficha);
  - empilhar: foco no título novo;
  - voltar: foco no link que tinha aberto o nível de cima, se ainda existe;
  - fechar: foco no elemento de fora que abriu a janela.

  FILTRO DAS LISTAS (prototypes/janelas-filtro-v2.html): o host guarda o
  filtro, a ordem e a rolagem de cada lista POR NÍVEL (`ListFilterStore`), fora
  da URL. Voltar a um nível devolve a lista como estava; nível que sai da pilha
  (ou a janela fechada) perde o seu. Esc em CAMADAS: com um menu ou a sheet do
  filtro aberta, fecha só ela (é outra camada do Radix); com texto na busca de
  uma lista, limpa a busca e NÃO fecha; com tudo limpo, fecha. "/" leva o foco
  à busca da primeira lista — atalho que só existe com a janela aberta, fora de
  campo e fora de um menu.
*/

function isEditable(el: Element | null): boolean {
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable || el.matches('input, textarea, select, [contenteditable]'))
  )
}

const SIZE_CLASS: Record<DetailRenderer['size'], string> = {
  recorte: 'max-w-[40rem]',
  ficha: 'max-w-[45rem]',
  diario: 'max-w-[60rem] h-[min(88dvh,54rem)]',
}

function focusTitle() {
  const el = document.getElementById(TITLE_ID)
  if (el) el.focus({ preventScroll: true })
}

function Crumb({
  level,
  index,
  current,
  renderer,
  onJump,
}: {
  level: DetailRef
  index: number
  current: boolean
  renderer: DetailRenderer
  onJump: (index: number) => void
}) {
  const label = renderer.useLabel(level.id)
  const crumb = label?.crumb ?? renderer.word
  const title = label?.title ?? renderer.word
  return (
    <li
      className={cn(
        'flex min-w-0 shrink items-center gap-0.5',
        current ? 'max-w-[60%] shrink-0 max-sm:max-w-full max-sm:shrink' : 'max-sm:hidden',
      )}
    >
      {index > 0 ? (
        <ChevronRight
          className={cn('size-3.5 shrink-0 text-faint', current && 'max-sm:hidden')}
          aria-hidden="true"
        />
      ) : null}
      <button
        type="button"
        title={`${renderer.word}: ${title}`}
        aria-current={current ? 'page' : undefined}
        onClick={current ? undefined : () => onJump(index)}
        className={cn(
          'max-w-[13rem] cursor-pointer truncate rounded-sm border-0 bg-transparent px-1.5 py-1 [font:inherit] text-inherit',
          current
            ? 'cursor-default font-medium text-foreground max-sm:max-w-full'
            : 'hover:bg-accent hover:text-foreground',
        )}
      >
        {crumb}
      </button>
    </li>
  )
}

export default function DetailWindowHost() {
  const { stack, renderers, back, backTo, close, openerRef, fromRef } = useDetailWindowInternal()

  const top = stack[stack.length - 1] ?? null
  const topRenderer = top ? renderers[top.kind] : null
  const windowStack = stack
  const level = top
  const renderer = topRenderer
  const View = renderer?.View ?? null
  const open = Boolean(level && View)

  /* A direção do último movimento: animação do nível e para onde vai o foco. */
  const previous = useRef<DetailRef[]>([])
  const direction = directionOf(previous.current, windowStack)
  useLayoutEffect(() => {
    previous.current = windowStack
  })

  const levelKey = windowStack.map(refKey).join(',')
  useEffect(() => {
    if (!open || direction === 'fresh') return
    const index = windowStack.length - 1
    const frame = requestAnimationFrame(() => {
      if (direction === 'back') {
        const mark = fromRef.current.get(index)
        for (const key of fromRef.current.keys()) if (key >= index) fromRef.current.delete(key)
        const dialog = document.querySelector('[data-detail-window]')
        const el = mark && dialog
          ? dialog.querySelectorAll<HTMLElement>(`[${FICHA_ATTR}="${CSS.escape(mark.key)}"]`)[mark.nth]
          : null
        if (el) return el.focus({ preventScroll: false })
      }
      focusTitle()
    })
    return () => cancelAnimationFrame(frame)
    // Só quando a pilha muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelKey])

  /* Pilha zerada por qualquer caminho (inclusive o "voltar" do navegador):
     esquece de onde saiu cada nível. */
  useEffect(() => {
    if (stack.length === 0) fromRef.current.clear()
  }, [stack.length, fromRef])

  /* O filtro de cada lista, por nível: `índice:ficha|lista`. */
  const filterStore = useRef(new Map<string, StoredListFilter>())
  const levelPrefixes = windowStack.map((item, index) => `${index}:${refKey(item)}`)
  useEffect(() => {
    const alive = new Set(levelPrefixes)
    for (const key of filterStore.current.keys()) {
      if (!alive.has(key.slice(0, key.indexOf('|')))) filterStore.current.delete(key)
    }
    // Só quando a pilha muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelKey])
  const topLevel = levelPrefixes[levelPrefixes.length - 1] ?? ''
  const filterScope = useMemo(() => ({ level: topLevel, store: filterStore.current }), [topLevel])

  /* "/" foca a busca da lista — só com a janela aberta e fora de um campo. */
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      const active = document.activeElement
      if (isEditable(active)) return
      if (active instanceof HTMLElement && active.closest('[role="menu"], [role="dialog"]:not([data-detail-window])')) return
      const input = document.querySelector<HTMLInputElement>('[data-detail-window] [data-list-search]')
      if (!input) return
      event.preventDefault()
      input.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const z = 50000

  return (
    <>
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            className="fixed inset-0 bg-black/80 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150"
            style={{ zIndex: z }}
          />
          <div
            className="pointer-events-none fixed inset-0 flex items-center justify-center p-4 max-sm:p-0"
            style={{ zIndex: z + 1 }}
          >
            {renderer && View && level ? (
              <DialogPrimitive.Content
                data-detail-window=""
                aria-labelledby={TITLE_ID}
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => {
                  event.preventDefault()
                  requestAnimationFrame(focusTitle)
                }}
                /*
                  ESC DENTRO DE UM CAMPO EM EDIÇÃO FECHA SÓ O CAMPO. O Radix escuta
                  o Esc no `document`, e o `stopPropagation` do React não o segura:
                  apertar Esc no "adicionar objetivo" da tarefa fecharia a janela
                  e jogaria fora o que estava sendo escrito. Campo de edição no
                  lugar leva `data-inline-edit`.
                */
                onEscapeKeyDown={(event) => {
                  const target = event.target as HTMLElement | null
                  if (target?.closest('[data-inline-edit]')) event.preventDefault()
                  /* Busca de lista com texto: o Esc limpa a busca (no próprio
                     campo) e a janela fica. */
                  if (target instanceof HTMLInputElement && target.matches('[data-list-search]') && target.value) {
                    event.preventDefault()
                  }
                }}
                onCloseAutoFocus={(event) => {
                  event.preventDefault()
                  const opener = openerRef.current
                  openerRef.current = null
                  if (opener && document.contains(opener)) opener.focus()
                }}
                className={cn(
                  'pointer-events-auto relative flex w-full flex-col overflow-hidden rounded-lg border bg-card text-foreground shadow-lg outline-none',
                  'max-h-[min(88dvh,54rem)] transition-[max-width] duration-200 ease-out',
                  'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-97 data-[state=open]:duration-[180ms] data-[state=open]:ease-out',
                  'max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none max-sm:border-0',
                  SIZE_CLASS[renderer.size],
                )}
              >
                <button
                  type="button"
                  onClick={close}
                  aria-label="Fechar"
                  title="Fechar (Esc)"
                  className="absolute top-3 right-3 z-[3] inline-flex size-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-5"
                >
                  <X aria-hidden="true" />
                </button>
                <div
                  key={levelKey}
                  className={cn(
                    'flex min-h-0 flex-1 flex-col',
                    direction === 'fwd' && 'animate-in fade-in-0 slide-in-from-right-[10px] duration-[160ms] ease-out',
                    direction === 'back' && 'animate-in fade-in-0 slide-in-from-left-[10px] duration-[160ms] ease-out',
                  )}
                >
                  {windowStack.length > 1 ? (
                    <nav
                      aria-label="Caminho nesta janela"
                      className="flex min-h-[3.25rem] shrink-0 items-center gap-2 border-b bg-elevated py-2 pr-14 pl-3 max-sm:pl-2"
                    >
                      <button
                        type="button"
                        onClick={back}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent pr-2.5 pl-2 text-[0.8125rem] font-medium text-soft transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4"
                      >
                        <ArrowLeft aria-hidden="true" />
                        Voltar
                      </button>
                      <span className="mx-0.5 my-1.5 w-px self-stretch bg-border" aria-hidden="true" />
                      <ol className="m-0 flex min-w-0 list-none items-center gap-0.5 overflow-hidden p-0 text-[0.8125rem] text-muted-foreground">
                        {windowStack.map((item, index) => (
                          <Fragment key={refKey(item)}>
                            <Crumb
                              level={item}
                              index={index}
                              current={index === windowStack.length - 1}
                              renderer={renderers[item.kind]}
                              onJump={backTo}
                            />
                          </Fragment>
                        ))}
                      </ol>
                    </nav>
                  ) : null}
                  <InsideDetailWindow.Provider value={true}>
                    <LevelMeta.Provider value={renderer}>
                      <ListFilterStore.Provider value={filterScope}>
                        <View id={level.id} />
                      </ListFilterStore.Provider>
                    </LevelMeta.Provider>
                  </InsideDetailWindow.Provider>
                </div>
              </DialogPrimitive.Content>
            ) : null}
          </div>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

    </>
  )
}
