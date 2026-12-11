import { createContext, useCallback, useContext, useState } from 'react'
import {
  activeCount,
  applyListFilter,
  chipsOf,
  clearDims,
  clearMenus,
  defaultFilterState,
  describeListFilter,
  facetsOf,
  filterEnabled,
  hasViews,
  hrefWithFilter,
  isCleanFilter,
  readLineOf,
  resetFilter,
  scopeOf,
  setView,
  sortNote,
  sortOf,
  sortsOf,
  toggleSwitch,
  toggleValue,
  type Facet,
  type FilterChip,
  type FilterSort,
  type ListFilterConfig,
  type ListFilterState,
  type ReadLine,
  type ScreenMap,
  type ViewFacet,
  viewsOf,
} from '@/lib/list-filter'

/*
  O ESTADO DO FILTRO DE UMA LISTA (prototypes/janelas-filtro-v2.html).

  Local, fora da URL. Dentro da janela de detalhe o host fornece um ARMAZÉM POR
  NÍVEL (`ListFilterStore`): abrir uma linha e voltar devolve a lista com o
  mesmo filtro, a mesma ordem e a mesma rolagem; fechar a janela descarta. Fora
  da janela (uma lista de página) não há armazém, e o estado vive no componente.

  Abaixo do limiar a lista sai inteira e sem filtro — menos a VISÃO
  (`view: true`, ver lib/list-filter.ts), que vale sempre: ela escolhe qual
  lista se olha, e a ordem padrão da visão vem junto.
*/

export type StoredListFilter = { state: ListFilterState; scroll?: number }
export type ListFilterStoreValue = { level: string; store: Map<string, StoredListFilter> }

export const ListFilterStore = createContext<ListFilterStoreValue | null>(null)

export type ListFilter<T> = {
  enabled: boolean
  config: ListFilterConfig<T>
  state: ListFilterState
  items: T[]
  shown: T[]
  /* Os itens da visão escolhida, sem busca nem menus (a lista inteira, se não
     há visão). */
  scope: T[]
  total: number
  facets: Facet<T>[]
  /* As visões (escolha única, sempre à vista). */
  views: ViewFacet<T>[]
  chips: FilterChip[]
  sort: FilterSort<T> | null
  sorts: FilterSort<T>[]
  read: ReadLine
  clean: boolean
  activeCount: number
  /* A frase do vazio ("a busca “x” e etapa Fechamento"). */
  description: string
  noteOf: (item: T) => string | null
  setQ: (q: string) => void
  toggle: (dim: string, value: string) => void
  toggleSwitch: (dim: string) => void
  clearDims: (dims: string[], kind?: 'all' | 'sel' | 'tog') => void
  clearMenus: () => void
  reset: () => void
  setSort: (key: string) => void
  setView: (dim: string, value: string) => void
  screenHref: (href: string, map?: ScreenMap) => string
  /* A rolagem guardada do nível (Voltar). */
  savedScroll: number | undefined
  saveScroll: (top: number) => void
}

export function useListFilter<T>(id: string, items: T[], config: ListFilterConfig<T>): ListFilter<T> {
  const scope = useContext(ListFilterStore)
  const storeKey = scope ? `${scope.level}|${id}` : null
  const [state, setLocal] = useState<ListFilterState>(
    () => (storeKey ? scope?.store.get(storeKey)?.state : undefined) ?? defaultFilterState(config),
  )

  const write = useCallback(
    (next: (prev: ListFilterState) => ListFilterState) => {
      setLocal((prev) => {
        const value = next(prev)
        if (storeKey && scope) scope.store.set(storeKey, { ...scope.store.get(storeKey), state: value })
        return value
      })
    },
    [scope, storeKey],
  )

  const setQ = useCallback((q: string) => write((prev) => ({ ...prev, q })), [write])

  const enabled = filterEnabled(items.length)
  const viewed = hasViews(config)
  const active = enabled ? state : { ...defaultFilterState(config), sort: state.sort, view: state.view }
  const shown = enabled || viewed ? applyListFilter(items, active, config) : items
  const sort = sortOf(active, config)

  return {
    enabled,
    config,
    state: active,
    items,
    shown,
    scope: viewed ? scopeOf(items, active, config) : items,
    total: items.length,
    facets: enabled ? facetsOf(items, active, config) : [],
    views: viewed ? viewsOf(items, active, config) : [],
    chips: enabled ? chipsOf(items, active, config) : [],
    sort,
    sorts: sortsOf(active, config),
    read: readLineOf(items, shown, active, config),
    clean: isCleanFilter(active, config),
    activeCount: activeCount(active, config),
    description: describeListFilter(items, active, config),
    noteOf: (item: T) => (enabled ? sortNote(item, active, config) : null),
    setQ,
    toggle: (dim, value) => write((prev) => toggleValue(prev, dim, value)),
    toggleSwitch: (dim) => write((prev) => toggleSwitch(prev, dim)),
    clearDims: (dims, kind) => write((prev) => clearDims(prev, dims, kind)),
    clearMenus: () => write(clearMenus),
    reset: () => write(resetFilter),
    setSort: (key) => write((prev) => ({ ...prev, sort: key })),
    setView: (dim, value) => write((prev) => setView(prev, config, dim, value)),
    screenHref: (href, map) => hrefWithFilter(href, active, map),
    savedScroll: storeKey ? scope?.store.get(storeKey)?.scroll : undefined,
    saveScroll: (top) => {
      if (!storeKey || !scope) return
      scope.store.set(storeKey, { state: scope.store.get(storeKey)?.state ?? state, scroll: top })
    },
  }
}
