import {
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { ArrowUpDown, ChevronDown, ListFilter as ListFilterIcon } from 'lucide-react'
import { ActiveFilterChips } from '@/components/shared/filter-bar/ActiveFilterChips'
import { STATUS_DOT } from '@/components/shared/filter-bar/StatusChips'
import { FilterPanel } from '@/components/shared/filter-bar/FilterPanel'
import { SearchInput } from '@/components/shared/filter-bar/SearchInput'
import { formatCurrencyWhole } from '@/lib/format'
import { isPrivate } from '@/lib/privacy'
import { MENU_SEARCH_FROM, plural, splitFacets, type Facet, type ViewFacet } from '@/lib/list-filter'
import { foldText } from '@/lib/search-pattern'
import { cn } from '@/lib/utils'
import {
  CheckItem,
  FilterMenu,
  LinkishButton,
  MenuCaption,
  MenuFoot,
  MenuGroup,
  MenuList,
  MenuNone,
  MenuSearch,
  MenuSeparator,
  RadioItem,
  type MenuFocus,
} from './FilterMenu'
import type { ListFilter } from './use-list-filter'

/*
  A BARRA DE FILTRO DE UMA LISTA — prototypes/janelas-filtro-v2.html, PROPOSTA A
  (`.fx`). Uma linha: a busca, até três botões-menu por dimensão ("Etapa ▾",
  com o crachá de quantos marcados) e "Mais" com o resto. Embaixo, a LINHA DE
  LEITURA: a contagem ("12 negociações · por valor, maior primeiro" / "5 de 12
  · R$ 560.000") e os chips removíveis, quebrando linha, com "Limpar filtros"
  (só os menus) — e à direita o "⇅ Valor ▾" de ordenar.

  NO CELULAR (< 640px) a barra é [Buscar…] [Filtros (n)], e "Filtros" abre a
  sheet de baixo do FilterPanel com "Ordenar por" e cada dimensão como lista de
  marcar (linhas de 44px); rodapé "Limpar filtros" + "Ver N resultados".
  Aplicação imediata, sem "Aplicar".

  VISÃO (`view: true`, ex.: "Situação" das parcelas do cliente): o primeiro
  botão, com a opção escolhida no lugar do nome da dimensão ("● Recebidas ▾",
  como o "⇅ Valor ▾" do ordenar), menu de escolha única que fecha ao escolher.
  Fica à vista SEMPRE — também abaixo do limiar, quando a barra é só ele e a
  linha de leitura (sem busca e sem ordenar), e também no celular, fora da
  sheet: ela troca a lista, não filtra. No celular a primeira linha não cabe
  busca + visão + "Filtros" em 390px; a visão vai para a direita da linha de
  leitura, o lugar do "⇅ Ordenar" (que no celular mora na sheet), sem borda
  como ele.

  Só a barra: quem chama dá o recipiente (padding, borda ao rolar, grudar no
  topo) pelo `className`. A peça não sabe da janela — a lista de página usa a
  mesma.
*/

const MBTN =
  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-card pr-2 pl-3 text-[0.8125rem] font-medium whitespace-nowrap text-soft transition-colors duration-150 hover:bg-accent hover:text-foreground [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-faint'

function CountBadge({ n, small = true }: { n: number; small?: boolean }) {
  if (!n) return null
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-primary px-[0.3125rem] font-semibold text-primary-foreground tabular-nums',
        small ? 'h-[1.125rem] min-w-[1.125rem] text-[0.625rem]' : 'h-5 min-w-5 text-[0.6875rem]',
      )}
    >
      {n}
    </span>
  )
}

function marked(n: number): string {
  return n ? `, ${n} ${n === 1 ? 'marcado' : 'marcados'}` : ''
}

export function ListFilterBar<T>({
  filter,
  label,
  searchIn,
  subtitle,
  className,
  stuck,
}: {
  filter: ListFilter<T>
  /* "Negociações" — "Filtrar negociações", "Buscar em negociações" */
  label: string
  /* "negociação, cliente, responsável" */
  searchIn: string
  /* O subtítulo da sheet (o título da janela). */
  subtitle: string
  className?: string
  /* A barra grudou no topo / a lista rolou: ganha a borda de baixo. */
  stuck?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const triggers = useRef(new Map<string, HTMLButtonElement | null>())
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const sheetButtonRef = useRef<HTMLButtonElement>(null)
  const sheetFirstRef = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<{ key: string; focus: MenuFocus } | null>(null)
  const [mq, setMq] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const menuId = useId()
  const sheetId = useId()

  const { facets, sorts, sort, state, views } = filter
  const { visible, more } = splitFacets(facets)
  const hasSort = filter.enabled && sorts.length > 1
  const hasSheet = facets.length > 0 || hasSort
  const keys = [
    ...views.map((v) => v.dim.key),
    ...visible.map((f) => f.dim.key),
    ...(more.length ? ['__more'] : []),
    ...(hasSort ? ['__sort'] : []),
  ]
  const nounLabel = (n: number) => plural(n, filter.config.noun[0], filter.config.noun[1])

  const focusSearch = () =>
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLInputElement>('[data-list-search]')?.focus())

  const openMenu = (key: string, focus: MenuFocus) => {
    /* A visão tem dois botões (barra e, no celular, linha de leitura): o que
       está à vista. */
    const main = triggers.current.get(key) ?? null
    anchorRef.current = main?.offsetParent ? main : (triggers.current.get(`${key}~m`) ?? main)
    setMq('')
    setMenu({ key, focus })
  }

  const triggerProps = (key: string, refKey = key) => ({
    ref: (el: HTMLButtonElement | null) => {
      triggers.current.set(refKey, el)
    },
    type: 'button' as const,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': menu?.key === key,
    'aria-controls': menu?.key === key ? menuId : undefined,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (menu?.key === key) setMenu(null)
      else openMenu(key, event.detail === 0 ? 'first' : 'none')
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      openMenu(key, event.key === 'ArrowDown' ? 'first' : 'last')
    },
  })

  const focusFirstItem = () =>
    requestAnimationFrame(() => document.getElementById(menuId)?.querySelector<HTMLElement>('[data-mi]')?.focus())

  const options = (facet: Facet<T>, sheet: boolean, firstRef?: RefObject<HTMLButtonElement | null>) =>
    facet.options.map((option, i) => (
      <CheckItem
        key={option.value}
        focusRef={i === 0 ? firstRef : undefined}
        label={option.label}
        tone={option.tone}
        count={option.count}
        countLabel={nounLabel(option.count)}
        checked={option.on}
        dimmed={option.count === 0}
        sheet={sheet}
        onToggle={() => filter.toggle(facet.dim.key, option.value)}
      />
    ))

  const toggleItem = (facet: Facet<T>, sheet: boolean) =>
    facet.toggle ? (
      <CheckItem
        label={facet.toggle.label}
        count={facet.toggle.count}
        countLabel={nounLabel(facet.toggle.count)}
        checked={facet.toggle.on}
        sheet={sheet}
        onToggle={() => filter.toggleSwitch(facet.dim.key)}
      />
    ) : null

  function menuBody(key: string): { label: string; wide: boolean; align: 'start' | 'end'; body: ReactNode } | null {
    if (key === '__sort') {
      return {
        label: 'Ordenar por',
        wide: true,
        align: 'end',
        body: (
          <>
            <MenuCaption>Ordenar por</MenuCaption>
            <MenuList>
              {sorts.map((option) => (
                <RadioItem
                  key={option.key}
                  label={option.label}
                  dir={option.dir}
                  checked={sort?.key === option.key}
                  onPick={() => {
                    filter.setSort(option.key)
                    setMenu(null)
                  }}
                />
              ))}
            </MenuList>
          </>
        ),
      }
    }
    if (key === '__more') {
      const any = more.some((facet) => facet.active)
      return {
        label: 'Mais filtros',
        wide: true,
        align: 'start',
        body: (
          <>
            <MenuList>
              {more.map((facet) => (
                <div key={facet.dim.key}>
                  <MenuGroup>{facet.dim.label}</MenuGroup>
                  {options(facet, false)}
                  {toggleItem(facet, false)}
                </div>
              ))}
            </MenuList>
            <MenuFoot>
              <LinkishButton
                disabled={!any}
                onClick={() => {
                  filter.clearDims(more.map((facet) => facet.dim.key))
                  focusFirstItem()
                }}
              >
                Limpar
              </LinkishButton>
            </MenuFoot>
          </>
        ),
      }
    }
    const view = views.find((v) => v.dim.key === key)
    if (view) {
      return {
        label: view.dim.label,
        wide: false,
        align: 'start',
        body: (
          <>
            <MenuCaption>{view.dim.label}</MenuCaption>
            <MenuList>
              {view.options.map((option) => (
                <RadioItem
                  key={option.value}
                  label={option.label}
                  tone={option.tone}
                  count={option.count}
                  countLabel={nounLabel(option.count)}
                  checked={option.on}
                  onPick={() => {
                    filter.setView(view.dim.key, option.value)
                    setMenu(null)
                  }}
                />
              ))}
            </MenuList>
          </>
        ),
      }
    }
    const facet = facets.find((f) => f.dim.key === key)
    if (!facet) return null
    const { dim } = facet
    const searchable = facet.options.length >= MENU_SEARCH_FROM
    const term = foldText(mq.trim())
    const shown = term ? facet.options.filter((o) => foldText(o.label).includes(term)) : facet.options
    return {
      label: dim.label,
      wide: false,
      align: 'start',
      body: (
        <>
          {searchable ? (
            <MenuSearch value={mq} onChange={setMq} label={`Filtrar ${dim.many}`} />
          ) : (
            <MenuCaption>{dim.label}</MenuCaption>
          )}
          <MenuList>
            {facet.options.length && !shown.length ? (
              <MenuNone>
                Nenhum {dim.none ?? 'item'} com “{mq}”
              </MenuNone>
            ) : (
              options({ ...facet, options: shown }, false)
            )}
            {facet.toggle ? (
              <>
                {facet.options.length ? <MenuSeparator /> : null}
                {toggleItem(facet, false)}
              </>
            ) : null}
          </MenuList>
          <MenuFoot>
            <LinkishButton
              disabled={!facet.active}
              onClick={() => {
                filter.clearDims([dim.key])
                focusFirstItem()
              }}
            >
              Limpar {dim.label.toLowerCase()}
            </LinkishButton>
          </MenuFoot>
        </>
      ),
    }
  }

  const open = menu ? menuBody(menu.key) : null
  const totalActive = filter.activeCount
  const read = filter.read

  return (
    <div
      ref={rootRef}
      role="search"
      aria-label={`Filtrar ${label.toLowerCase()}`}
      data-stuck={stuck || undefined}
      className={className}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {filter.enabled ? (
          <SearchInput
            value={state.q}
            onChange={filter.setQ}
            searchIn={searchIn}
            ariaLabel={`Buscar em ${label.toLowerCase()}`}
            immediate
            clearOnEscape
            className="mr-1 w-auto min-w-[8.5rem] flex-[1_1_10rem] max-sm:mr-0"
          />
        ) : null}
        {views.map((view) => (
          <button
            key={view.dim.key}
            {...triggerProps(view.dim.key)}
            aria-label={`${view.dim.label}: ${view.current.label}`}
            className={cn(MBTN, 'text-foreground max-sm:hidden', menu?.key === view.dim.key && 'border-ring')}
          >
            <ViewLabel option={view.current} />
          </button>
        ))}
        {visible.length || more.length ? (
          <div role="group" aria-label="Filtros" className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 max-sm:hidden">
            {visible.map((facet) => (
              <button
                key={facet.dim.key}
                {...triggerProps(facet.dim.key)}
                aria-label={`${facet.dim.label}${marked(facet.active)}`}
                className={cn(
                  MBTN,
                  facet.active && 'text-foreground',
                  menu?.key === facet.dim.key && 'border-ring text-foreground',
                )}
              >
                {facet.dim.label}
                <CountBadge n={facet.active} />
                <ChevronDown aria-hidden="true" />
              </button>
            ))}
            {more.length ? (
              <button
                {...triggerProps('__more')}
                aria-label={`Mais filtros${marked(more.reduce((acc, f) => acc + f.active, 0))}`}
                className={cn(
                  MBTN,
                  more.some((f) => f.active) && 'text-foreground',
                  menu?.key === '__more' && 'border-ring text-foreground',
                )}
              >
                <ListFilterIcon aria-hidden="true" />
                Mais
                <CountBadge n={more.reduce((acc, f) => acc + f.active, 0)} />
                <ChevronDown aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
        {hasSheet ? (
          <button
            ref={sheetButtonRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            aria-controls={sheetOpen ? sheetId : undefined}
            aria-label={`Filtros e ordenação${totalActive ? `, ${totalActive} ${totalActive === 1 ? 'ativo' : 'ativos'}` : ''}`}
            onClick={() => {
              setMenu(null)
              setSheetOpen(true)
            }}
            className={cn(MBTN, 'h-10 px-3 text-sm sm:hidden', totalActive && 'text-foreground')}
          >
            <ListFilterIcon aria-hidden="true" />
            Filtros
            <CountBadge n={totalActive} />
          </button>
        ) : null}
      </div>

      <div className={cn('mt-2 flex items-start gap-2', !filter.enabled && 'max-sm:mt-0')}>
        <ActiveFilterChips
          className="mt-0 mb-0 min-h-7 min-w-0 flex-1"
          lead={
            read.clean ? (
              <span aria-live="polite" className="mr-1 text-xs text-muted-foreground tabular-nums">
                {read.text}
              </span>
            ) : (
              <span aria-live="polite" className="mr-1 text-[0.8125rem] font-medium text-foreground tabular-nums">
                {read.text}
                {/* Modo privacidade: a soma em dinheiro da leitura some. */}
                {read.sum !== null && !isPrivate() ? (
                  <span className="font-normal text-muted-foreground"> · {formatCurrencyWhole(read.sum)}</span>
                ) : null}
              </span>
            )
          }
          items={filter.chips.map((chip) => ({
            key: chip.key,
            label: chip.label,
            value: chip.value,
            onRemove: () => filter.clearDims([chip.dim], chip.kind),
          }))}
          onClear={() => {
            filter.clearMenus()
            focusSearch()
          }}
          onAfterRemove={focusSearch}
        />
        {views.length ? (
          <div className="-my-1 -mr-2 ml-auto flex shrink-0 sm:hidden">
            {views.map((view) => (
              <button
                key={view.dim.key}
                {...triggerProps(view.dim.key, `${view.dim.key}~m`)}
                aria-label={`${view.dim.label}: ${view.current.label}`}
                className={cn(
                  MBTN,
                  'border-transparent pl-2 text-foreground',
                  menu?.key === view.dim.key && 'border-ring',
                )}
              >
                <ViewLabel option={view.current} />
              </button>
            ))}
          </div>
        ) : null}
        {hasSort && sort ? (
          <div className="-my-1 -mr-2 ml-auto shrink-0 max-sm:hidden">
            <button
              {...triggerProps('__sort')}
              aria-label={`Ordenar: ${sort.label}, ${sort.dir}`}
              title="Ordenar"
              className={cn(
                MBTN,
                'border-transparent pl-2',
                menu?.key === '__sort' && 'border-ring text-foreground',
              )}
            >
              <ArrowUpDown aria-hidden="true" className="size-[0.9375rem]!" />
              {sort.label}
              <ChevronDown aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {menu && open ? (
        <FilterMenu
          key={menu.key}
          id={menuId}
          anchorRef={anchorRef}
          align={open.align}
          wide={open.wide}
          label={open.label}
          focus={menu.focus}
          onClose={() => setMenu(null)}
          onNeighbor={(step) => {
            const i = keys.indexOf(menu.key)
            openMenu(keys[(i + step + keys.length) % keys.length], 'first')
          }}
        >
          {open.body}
        </FilterMenu>
      ) : null}

      {hasSheet ? (
        <FilterPanel
          id={sheetId}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          anchorRef={sheetButtonRef}
          triggerRef={sheetButtonRef}
          title="Filtros"
          subtitle={subtitle}
          ariaLabel="Filtros"
          initialFocus={sheetFirstRef}
          sheetZ={60000}
          className="w-80 max-sm:w-auto"
        >
          {() => (
            <>
              <div className="px-3 pb-3">
                {hasSort ? (
                  <SheetSection title="Ordenar por" role="radiogroup">
                    {sorts.map((option, i) => (
                      <RadioItem
                        key={option.key}
                        sheet
                        focusRef={i === 0 ? sheetFirstRef : undefined}
                        label={option.label}
                        dir={option.dir}
                        checked={sort?.key === option.key}
                        onPick={() => filter.setSort(option.key)}
                      />
                    ))}
                  </SheetSection>
                ) : null}
                {facets.map((facet, i) => (
                  <SheetSection key={facet.dim.key} title={facet.dim.label} role="group">
                    {options(facet, true, !hasSort && i === 0 ? sheetFirstRef : undefined)}
                    {toggleItem(facet, true)}
                  </SheetSection>
                ))}
              </div>
              <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-border bg-popover px-4 py-3">
                <LinkishButton
                  disabled={!totalActive}
                  onClick={() => {
                    filter.clearMenus()
                    requestAnimationFrame(() => sheetFirstRef.current?.focus())
                  }}
                >
                  Limpar filtros
                </LinkishButton>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium whitespace-nowrap text-primary-foreground shadow-lg shadow-slate-900/20 hover:bg-primary/90"
                >
                  Ver {plural(filter.shown.length, 'resultado', 'resultados')}
                </button>
              </div>
            </>
          )}
        </FilterPanel>
      ) : null}
    </div>
  )
}

function ViewLabel({ option }: { option: ViewFacet<unknown>['current'] }) {
  return (
    <>
      {option.tone ? (
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[option.tone])} />
      ) : null}
      {option.label}
      <ChevronDown aria-hidden="true" />
    </>
  )
}

function SheetSection({ title, role, children }: { title: string; role: 'group' | 'radiogroup'; children: ReactNode }) {
  const id = useId()
  return (
    <div role={role} aria-labelledby={id} className="[&+&]:border-t [&+&]:border-border">
      <h3
        id={id}
        className="m-0 px-1 pt-3.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-soft"
      >
        {title}
      </h3>
      {children}
    </div>
  )
}
