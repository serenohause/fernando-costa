import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { FilterEmptyState } from '@/components/shared/filter-bar/FilterEmptyState'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { SearchInput } from '@/components/shared/filter-bar/SearchInput'
import { StatusChips } from '@/components/shared/filter-bar/StatusChips'
import { formatCurrencyWhole } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  applyListFilter,
  chipCounts,
  defaultFilterState,
  describeListFilter,
  filterEnabled,
  filteredCountText,
  hrefWithListFilter,
  isDefaultFilter,
  sumOf,
  type ListFilterConfig,
  type ListFilterState,
} from './list-filter-core'
import { Section } from './parts'

/*
  A FAIXA DE FILTRO DA LISTA (prototypes/janelas-filtro.html, `.lf`).

  Cabeçalho de Section da janela com a busca à direita e, se a lista tem
  status, os chips numa linha embaixo:

    RÓTULO  contagem ....................... [ Buscar…  ]
    [Todas 14] [• Não iniciadas 6] [• Em andamento 8]

  Busca, chips e vazio são as peças de components/shared/filter-bar, na escala
  da janela. Só aparece com MAIS DE 5 itens no total; abaixo disso a lista é a
  Section de sempre, com a contagem ao lado do rótulo.

  O ESTADO É LOCAL, POR NÍVEL DA PILHA, e não vai para `?ficha=`: o host guarda
  um mapa por nível (`ListFilterScope`). Abrir uma linha e voltar devolve a
  lista filtrada como estava; fechar a janela descarta. O que sai da janela é
  o `screenHref`: o rodapé "Ver na tela de …" leva a busca (e o chip, quando a
  tela o entende) na URL da tela.

  FIXA AO ROLAR só no desktop (lg+): gruda no topo do corpo da janela e ganha a
  borda de baixo quando gruda. No celular rola junto com a lista.
*/

type Store = Map<string, ListFilterState>

export const ListFilterScope = createContext<{ level: string; store: Store } | null>(null)

export type ListFilter<T> = {
  enabled: boolean
  state: ListFilterState
  setQ: (q: string) => void
  setChip: (chip: string) => void
  reset: () => void
  isDefault: boolean
  items: T[]
  shown: T[]
  total: number
  counts: Record<string, number>
  config: ListFilterConfig<T>
  /* "Ver na tela de …" com a busca (e o chip, se `withStatus`). */
  screenHref: (href: string, opts?: { withStatus?: boolean }) => string
}

export function useListFilter<T>(id: string, items: T[], config: ListFilterConfig<T>): ListFilter<T> {
  const scope = useContext(ListFilterScope)
  const storeKey = scope ? `${scope.level}|${id}` : null
  const [state, setLocal] = useState<ListFilterState>(
    () => (storeKey ? scope?.store.get(storeKey) : undefined) ?? defaultFilterState(config),
  )

  const write = useCallback(
    (next: (prev: ListFilterState) => ListFilterState) => {
      setLocal((prev) => {
        const value = next(prev)
        if (storeKey) scope?.store.set(storeKey, value)
        return value
      })
    },
    [scope, storeKey],
  )

  const setQ = useCallback((q: string) => write((prev) => ({ ...prev, q })), [write])
  const setChip = useCallback((chip: string) => write((prev) => ({ ...prev, chip })), [write])
  const firstChip = config.chips?.[0]?.key ?? null
  const reset = useCallback(() => write(() => ({ q: '', chip: firstChip })), [write, firstChip])

  const enabled = filterEnabled(items.length)
  const active = enabled ? state : defaultFilterState(config)
  const shown = enabled ? applyListFilter(items, active, config) : items
  const counts = enabled ? chipCounts(items, active, config) : {}
  const isDefault = isDefaultFilter(active, config)

  const screenHref = (href: string, opts?: { withStatus?: boolean }) =>
    hrefWithListFilter(href, {
      q: active.q,
      status: opts?.withStatus && active.chip !== firstChip ? active.chip : null,
    })

  return {
    enabled,
    state: active,
    setQ,
    setChip,
    reset,
    isDefault,
    items,
    shown,
    total: items.length,
    counts,
    config,
    screenHref,
  }
}

/* O ancestral que rola (o corpo da janela). */
function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return node
    node = node.parentElement
  }
  return null
}

/* Borda de baixo só quando a faixa está grudada no topo. */
function useStuck(sectionRef: React.RefObject<HTMLElement | null>, active: boolean) {
  const [stuck, setStuck] = useState(false)
  useLayoutEffect(() => {
    if (!active) return
    const section = sectionRef.current
    const scroller = scrollParentOf(section)
    if (!section || !scroller) return
    const check = () => {
      const top = scroller.getBoundingClientRect().top
      setStuck(scroller.scrollTop > 0 && section.getBoundingClientRect().top < top - 1)
    }
    check()
    scroller.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      scroller.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [sectionRef, active])
  return stuck
}

export function FilteredSection<T>({
  filter,
  label,
  searchIn,
  noun,
  aside,
  lead,
  fallback,
  children,
}: {
  filter: ListFilter<T>
  /* "Parcelas", "Tarefas do fluxo" */
  label: string
  /* "cliente, descrição, contrato" */
  searchIn: string
  noun: [string, string]
  /* A contagem sem filtro (padrão: o total). */
  aside?: ReactNode
  /* O que fica entre o cabeçalho e a lista (a barra de recebido do contrato). */
  lead?: ReactNode
  /* Carregando / erro / vazio da própria lista: a Section de sempre. */
  fallback?: ReactNode
  children: (shown: T[], highlight: string) => ReactNode
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const faixa = filter.enabled && (fallback === undefined || fallback === null || fallback === false)
  const stuck = useStuck(sectionRef, faixa)

  if (!faixa) {
    const hasFallback = fallback !== undefined && fallback !== null && fallback !== false
    return (
      <Section title={label} aside={hasFallback ? aside : (aside ?? filter.total)}>
        {lead}
        {hasFallback ? fallback : children(filter.items, '')}
      </Section>
    )
  }

  const { state, config, shown, total } = filter
  const money = config.money
  const countText = filter.isDefault
    ? (aside ?? total)
    : filteredCountText(shown.length, total, money ? formatCurrencyWhole(sumOf(shown, money)) : null)
  const plainCount = typeof countText === 'string' || typeof countText === 'number'

  const focusSearch = () =>
    requestAnimationFrame(() => sectionRef.current?.querySelector<HTMLInputElement>('[data-list-search]')?.focus())

  return (
    <section ref={sectionRef}>
      <div
        role="search"
        aria-label={`Filtrar ${label.toLowerCase()}`}
        data-stuck={stuck || undefined}
        className={cn(
          'z-[2] -mx-6 -mt-2 mb-2 border-b border-transparent bg-card px-6 pt-2 pb-2.5 transition-[border-color] duration-150',
          'lg:sticky lg:top-[-1.25rem] lg:data-[stuck]:border-b-border',
          'max-sm:-mx-4 max-sm:px-4',
        )}
      >
        <div className="flex min-h-9 items-center gap-3 max-sm:flex-wrap max-sm:gap-y-2">
          <div className="m-0 flex min-w-0 flex-1 items-baseline gap-2 max-sm:basis-full">
            <h3 className="m-0 text-xs font-medium whitespace-nowrap uppercase tracking-wider text-muted-foreground">
              {label}
            </h3>
            <span
              aria-live="polite"
              className={cn(
                'min-w-0 text-xs tabular-nums',
                /* O `aside` da seção (crachá + texto, na ficha do contrato)
                   quebra linha como na Section; a contagem simples, não. */
                plainCount ? 'truncate whitespace-nowrap' : 'flex flex-wrap items-center gap-x-2 gap-y-1',
                filter.isDefault ? 'text-muted-foreground' : 'font-medium text-foreground',
              )}
            >
              {countText}
            </span>
          </div>
          <SearchInput
            value={state.q}
            onChange={filter.setQ}
            searchIn={searchIn}
            ariaLabel={`Buscar em ${label.toLowerCase()}`}
            immediate
            clearOnEscape
            className="shrink-0 max-sm:basis-full"
          />
        </div>
        {config.chips?.length ? (
          <StatusChips
            size="window"
            chips={config.chips.map((chip) => ({
              key: chip.key,
              label: chip.label,
              tone: chip.tone,
              count: filter.counts[chip.key] ?? 0,
            }))}
            value={state.chip ?? config.chips[0].key}
            onChange={filter.setChip}
            noun={noun}
          />
        ) : null}
      </div>
      {lead}
      {shown.length ? (
        children(shown, state.q)
      ) : (
        <FilterEmptyState
          variant="window"
          withPeriod={false}
          description={describeListFilter(state, config)}
          onReset={() => {
            filter.reset()
            focusSearch()
          }}
        />
      )}
    </section>
  )
}

/*
  A linha de apoio da linha ("Anteprojeto · 46% · Rafael Antunes") com o
  trecho achado marcado em CADA pedaço, como o `hl()` do protótipo. `{ plain }`
  entra sem marca (números, datas).
*/
export function joinHighlighted(
  parts: (string | null | undefined | false | { plain: ReactNode })[],
  highlight: string,
): ReactNode {
  const kept = parts.filter(
    (part): part is string | { plain: ReactNode } => part !== null && part !== undefined && part !== false && part !== '',
  )
  return kept.map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? ' · ' : null}
      {typeof part === 'string' ? <Highlight text={part} query={highlight} /> : part.plain}
    </Fragment>
  ))
}
