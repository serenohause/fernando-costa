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
  hrefWithFilter,
  isCleanFilter,
  readLineOf,
  resetFilter,
  sortNote,
  sortOf,
  toggleSwitch,
  toggleValue,
  type Facet,
  type FilterChip,
  type FilterSort,
  type ListFilterConfig,
  type ListFilterState,
  type ReadLine,
  type ScreenMap,
} from '@/lib/list-filter'

/*
  O ESTADO DO FILTRO DE UMA LISTA (prototypes/janelas-filtro-v2.html).

  Local, fora da URL. Dentro da janela de detalhe o host fornece um ARMAZÉM POR
  NÍVEL (`ListFilterStore`): abrir uma linha e voltar devolve a lista com o
  mesmo filtro, a mesma ordem e a mesma rolagem; fechar a janela descarta. Fora
  da janela (uma lista de página) não há armazém, e o estado vive no componente.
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
  total: number
  facets: Facet<T>[]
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
  const active = enabled ? state : { ...defaultFilterState(config), sort: state.sort }
  const shown = enabled ? applyListFilter(items, active, config) : items
  const sort = sortOf(active, config)

  return {
    enabled,
    config,
    state: active,
    items,
    shown,
    total: items.length,
    facets: enabled ? facetsOf(items, active, config) : [],
    chips: enabled ? chipsOf(items, active, config) : [],
    sort,
    sorts: config.sorts ?? [],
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
    screenHref: (href, map) => hrefWithFilter(href, active, map),
    savedScroll: storeKey ? scope?.store.get(storeKey)?.scroll : undefined,
    saveScroll: (top) => {
      if (!storeKey || !scope) return
      scope.store.set(storeKey, { state: scope.store.get(storeKey)?.state ?? state, scroll: top })
    },
  }
}
