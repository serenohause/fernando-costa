import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  FICHA_PARAM,
  historyStepsFor,
  openRef,
  parseFicha,
  pushRef,
  refKey,
  serializeFicha,
  truncateTo,
  type DetailRef,
} from './refs'
import type { DetailRenderers, DetailWindowApi } from './types'

/*
  O ESTADO DA JANELA MORA NA URL (`?ficha=`), como o filtro.

  Link copiado abre a mesma pilha; F5 não fecha a janela; o "voltar" do
  navegador volta UM nível. Para isso cada nível aberto por clique é uma entrada
  nova no histórico (`push`), e a entrada guarda no `state` quantos níveis
  daquela pilha foram empilhados por nós (`fichaPushed`). Voltar, a migalha e
  fechar usam o histórico quando os níveis que saem são nossos — senão (link
  colado com a pilha pronta) trocam a URL no lugar (`replace`), e o "voltar" do
  navegador não reabre o que acabou de ser fechado.

  O FOCO: quem abriu a janela de fora recebe o foco de volta ao fechar; quem
  empilhou de dentro recebe o foco de volta ao voltar um nível (protótipo,
  TECLADO). Os dois ficam aqui, em ref, porque não são estado de tela.
*/

type FocusMark = { key: string; nth: number }

type Internal = DetailWindowApi & {
  renderers: DetailRenderers
  openerRef: RefObject<HTMLElement | null>
  /* De onde saiu cada nível empilhado: índice do nível de BAIXO → o link. */
  fromRef: RefObject<Map<number, FocusMark>>
}

const DetailWindowContext = createContext<Internal | null>(null)

/* Verdadeiro dentro da janela: `EntityLink` empilha em vez de abrir pilha nova. */
export const InsideDetailWindow = createContext(false)

type HistoryState = { fichaPushed?: number } | null

export const FICHA_ATTR = 'data-ficha'

/* O link que tem o foco agora, se ele aponta para uma ficha: a marca para
   devolver o foco a ele quando a pessoa voltar. */
function focusMarkOf(active: Element | null, scope: ParentNode): FocusMark | null {
  const el = active instanceof HTMLElement ? active.closest(`[${FICHA_ATTR}]`) : null
  if (!el) return null
  const key = el.getAttribute(FICHA_ATTR)!
  const same = Array.from(scope.querySelectorAll(`[${FICHA_ATTR}="${CSS.escape(key)}"]`))
  return { key, nth: Math.max(0, same.indexOf(el)) }
}

export function DetailWindowProvider({
  renderers,
  children,
}: {
  renderers: DetailRenderers
  children: ReactNode
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const openerRef = useRef<HTMLElement | null>(null)
  const fromRef = useRef(new Map<number, FocusMark>())

  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const raw = params.get(FICHA_PARAM)
  const stack = useMemo(() => parseFicha(raw), [raw])
  const pushed = (location.state as HistoryState)?.fichaPushed ?? 0

  const write = useCallback(
    (next: DetailRef[], mode: 'push' | 'replace') => {
      const search = new URLSearchParams(location.search)
      if (next.length) search.set(FICHA_PARAM, serializeFicha(next))
      else search.delete(FICHA_PARAM)
      const query = search.toString()
      navigate(
        { pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash },
        {
          replace: mode === 'replace',
          state: { fichaPushed: next.length === 0 ? 0 : mode === 'push' ? pushed + 1 : Math.min(pushed, next.length) },
        },
      )
    },
    [location.pathname, location.search, location.hash, navigate, pushed],
  )

  /* Descer para `next`, que é um prefixo da pilha atual. */
  const descend = useCallback(
    (next: DetailRef[]) => {
      const steps = historyStepsFor(pushed, stack.length - next.length)
      if (steps > 0) navigate(-steps)
      else write(next, 'replace')
    },
    [pushed, stack.length, navigate, write],
  )

  const open = useCallback(
    (ref: DetailRef) => {
      if (stack.length === 0) {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      }
      fromRef.current.clear()
      write(openRef(ref), 'push')
    },
    [stack.length, write],
  )

  const push = useCallback(
    (ref: DetailRef) => {
      if (stack.length === 0) return open(ref)
      const next = pushRef(stack, ref)
      if (next.length <= stack.length) return descend(next)
      const dialog = document.querySelector('[data-detail-window]')
      const mark = dialog ? focusMarkOf(document.activeElement, dialog) : null
      if (mark) fromRef.current.set(stack.length - 1, mark)
      write(next, 'push')
    },
    [stack, open, descend, write],
  )

  const backTo = useCallback((index: number) => descend(truncateTo(stack, index)), [stack, descend])
  const back = useCallback(() => backTo(stack.length - 2), [stack.length, backTo])
  const close = useCallback(() => descend([]), [descend])

  const goTo = useCallback(
    (href: string) => {
      openerRef.current = null
      navigate(href)
    },
    [navigate],
  )

  const value = useMemo<Internal>(
    () => ({ stack, open, push, back, backTo, close, goTo, renderers, openerRef, fromRef }),
    [stack, open, push, back, backTo, close, goTo, renderers],
  )

  return <DetailWindowContext.Provider value={value}>{children}</DetailWindowContext.Provider>
}

function useInternal(): Internal {
  const ctx = useContext(DetailWindowContext)
  if (!ctx) throw new Error('useDetailWindow fora do DetailWindowProvider (AppLayout).')
  return ctx
}

export function useDetailWindow(): DetailWindowApi {
  const { stack, open, push, back, backTo, close, goTo } = useInternal()
  return { stack, open, push, back, backTo, close, goTo }
}

/* Para o host. */
export function useDetailWindowInternal() {
  return useInternal()
}

/*
  O gesto certo para quem está desenhando: dentro da janela, empilhar; fora,
  abrir. É o que `EntityLink`, `EntityRow` e `ClickableStat` chamam.
*/
export function useOpenDetail() {
  const inside = useContext(InsideDetailWindow)
  const { open, push } = useInternal()
  return useCallback((ref: DetailRef) => (inside ? push(ref) : open(ref)), [inside, open, push])
}

export { refKey }
