import { describeActiveFilters, searchBit } from './filter-text.ts'
import { foldText, normalizeSearchTerm } from './search-pattern.ts'

/*
  O FILTRO DE UMA LISTA JÁ CARREGADA — v2 (prototypes/janelas-filtro-v2.html,
  PROPOSTA A). Lógica pura, sem React e sem Supabase: o teste em Node importa
  direto (tests/janelas-filtro.mjs), e a mesma peça serve a janela de detalhe e
  qualquer lista de página que já tenha as linhas em mãos.

  - LIMIAR: a barra só aparece com MAIS DE 5 itens no TOTAL da lista (não no que
    sobrou, senão ela some no meio da digitação).
  - BUSCA: sem acento e sem caixa, em qualquer um dos textos da linha.
  - DIMENSÕES ("Etapa", "Responsável"): multi-seleção — OU dentro da dimensão,
    E entre dimensões. A contagem de cada opção respeita a busca e as OUTRAS
    dimensões, não a própria. Opção que não existe na lista inteira não
    aparece; dimensão com menos de duas opções não vira menu (não separa nada).
  - INTERRUPTOR dentro de uma dimensão ("Só com prazo vencido", no Status):
    E com o resto.
  - ORDENAR: escolha única; não esconde linha. Ordenar por algo que a linha não
    mostra devolve a NOTA da linha ("parada há 12 dias").
  - LINHA DE LEITURA: limpa, "12 negociações · por valor, maior primeiro";
    filtrada, "5 de 12" e, em lista de dinheiro, a soma do que sobrou.
  - VISÃO (`view: true`, a "Situação" das parcelas do cliente): escolha ÚNICA,
    sempre com um valor (a primeira opção é o padrão). Não é filtro, é QUAL
    lista se olha: aparece mesmo abaixo do limiar, não conta como filtro ativo,
    não vira chip e "Limpar filtros" não mexe nela. O "M" de "N de M" é o total
    da visão. A opção pode restringir as ordens (`sorts`, a primeira é a
    padrão): trocar de visão volta à ordem padrão dela.
*/

export const MIN_FILTER_ITEMS = 5
/* Botões de dimensão à vista; o resto vai para "Mais". */
export const MAX_VISIBLE_DIMS = 3
/* Menu com tantas opções ou mais ganha o campo "Filtrar …" no topo. */
export const MENU_SEARCH_FROM = 8

export type FilterTone = 'rose' | 'blue' | 'emerald' | 'amber' | 'neutral'
export type FilterOption = {
  value: string
  label: string
  tone?: FilterTone
  /* Só em dimensão `view`: as ordens que valem nesta visão (a primeira é a
     padrão). Sem isso, todas. */
  sorts?: string[]
}
/* O que a linha devolve para uma dimensão: o valor, ou valor + rótulo (id e
   nome de uma pessoa). Nulo: a linha não tem (fica fora de qualquer opção). */
export type FilterValue = string | { value: string; label: string }

export type FilterToggle<T> = {
  key: string
  /* "Só com prazo vencido" (no menu) */
  label: string
  /* "Prazo vencido" (no chip e na frase do vazio) */
  chip: string
  test: (item: T) => boolean
}

export type FilterDim<T> = {
  key: string
  /* "Etapa" — o botão, o cabeçalho do menu, o chip ("Etapa: …") */
  label: string
  /* "etapas" — "3 etapas" no chip e "Filtrar etapas…" no campo do menu */
  many: string
  get: (item: T) => FilterValue | FilterValue[] | null | undefined
  /* Ordem e rótulo fixos; sem eles, os valores presentes em ordem alfabética
     (`order: 'seen'`: na ordem em que aparecem, a do fluxo). */
  options?: FilterOption[]
  order?: 'alpha' | 'seen'
  toggle?: FilterToggle<T>
  /* "Nenhum projeto com “x”" no campo do menu (padrão "item"). */
  none?: string
  /* Escolha única que define QUAL lista se olha (ver VISÃO no topo). Exige
     `options`, todas aparecem (mesmo com zero) e a primeira é o padrão. */
  view?: boolean
}

export type FilterSort<T> = {
  key: string
  /* "Valor" */
  label: string
  /* "maior primeiro" */
  dir: string
  cmp: (a: T, b: T) => number
  /* O que a linha passa a mostrar quando a ordem é esta e ela não aparece na
     linha ("parada há 12 dias"). */
  note?: (item: T) => string | null
}

export type ListFilterConfig<T> = {
  text: (item: T) => (string | null | undefined)[]
  dims?: FilterDim<T>[]
  /* A primeira é o padrão. */
  sorts?: FilterSort<T>[]
  money?: (item: T) => number
  /* ['negociação', 'negociações'] */
  noun: [string, string]
}

export type ListFilterState = {
  q: string
  sel: Record<string, string[]>
  tog: Record<string, boolean>
  sort: string | null
  /* A opção escolhida de cada dimensão `view` (só existe se a lista tem uma). */
  view?: Record<string, string>
}

export function filterEnabled(total: number): boolean {
  return total > MIN_FILTER_ITEMS
}

type SortsAndDims<T> = Pick<ListFilterConfig<T>, 'sorts' | 'dims'>

function viewDimsOf<T>(config: Pick<ListFilterConfig<T>, 'dims'>): FilterDim<T>[] {
  return (config.dims ?? []).filter((dim) => dim.view && dim.options?.length)
}

export function hasViews<T>(config: Pick<ListFilterConfig<T>, 'dims'>): boolean {
  return viewDimsOf(config).length > 0
}

/* A opção escolhida da visão (a primeira, se nada foi escolhido). */
export function viewValue<T>(state: ListFilterState, dim: FilterDim<T>): string {
  const chosen = state.view?.[dim.key]
  const options = dim.options ?? []
  return options.some((o) => o.value === chosen) ? chosen! : (options[0]?.value ?? '')
}

/* As ordens que valem nas visões escolhidas, na ordem da visão. */
export function sortsOf<T>(state: ListFilterState, config: SortsAndDims<T>): FilterSort<T>[] {
  let sorts = config.sorts ?? []
  for (const dim of viewDimsOf(config)) {
    const only = dim.options?.find((o) => o.value === viewValue(state, dim))?.sorts
    if (only) sorts = only.map((key) => sorts.find((s) => s.key === key)).filter((s): s is FilterSort<T> => Boolean(s))
  }
  return sorts
}

export function defaultFilterState<T>(config: SortsAndDims<T>): ListFilterState {
  const views = viewDimsOf(config)
  const state: ListFilterState = { q: '', sel: {}, tog: {}, sort: null }
  if (views.length) state.view = Object.fromEntries(views.map((dim) => [dim.key, dim.options![0].value]))
  state.sort = sortsOf(state, config)[0]?.key ?? null
  return state
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/* Comparações das ordens: texto em pt-BR; data `AAAA-MM-DD` com o vazio por
   último. */
export function cmpText(a: string | null | undefined, b: string | null | undefined): number {
  return String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true })
}

export function cmpDate(a: string | null | undefined, b: string | null | undefined): number {
  return (a || '9999').localeCompare(b || '9999')
}

export function matchesSearch(texts: (string | null | undefined)[], q: string): boolean {
  const key = foldText(normalizeSearchTerm(q))
  if (!key) return true
  return texts.some((text) => Boolean(text) && foldText(String(text)).includes(key))
}

/* ── Valores e opções ──────────────────────────────────────────────────── */

function valuesOf<T>(dim: FilterDim<T>, item: T): { value: string; label: string }[] {
  const raw = dim.get(item)
  if (raw === null || raw === undefined) return []
  const list = Array.isArray(raw) ? raw : [raw]
  return list
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map((v) => (typeof v === 'string' ? { value: v, label: v } : v))
}

function hasAny<T>(dim: FilterDim<T>, item: T, selected: string[]): boolean {
  return valuesOf(dim, item).some((v) => selected.includes(v.value))
}

/* As opções que existem na lista INTEIRA, na ordem do menu. */
export function optionsOf<T>(items: T[], dim: FilterDim<T>): FilterOption[] {
  const seen = new Map<string, string>()
  for (const item of items) for (const v of valuesOf(dim, item)) if (!seen.has(v.value)) seen.set(v.value, v.label)
  if (dim.options) {
    const fixed = dim.options.filter((o) => seen.has(o.value))
    const extra = [...seen].filter(([value]) => !dim.options!.some((o) => o.value === value))
    return [...fixed, ...extra.map(([value, label]) => ({ value, label }))]
  }
  const out = [...seen].map(([value, label]) => ({ value, label }))
  if (dim.order === 'seen') return out
  return out.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}

export function labelIn<T>(items: T[], dim: FilterDim<T>, value: string): string {
  return optionsOf(items, dim).find((o) => o.value === value)?.label ?? value
}

/* ── Filtrar e ordenar ─────────────────────────────────────────────────── */

type Skip = { sel?: string; tog?: string }

export function passes<T>(item: T, state: ListFilterState, config: ListFilterConfig<T>, skip: Skip = {}): boolean {
  if (!matchesSearch(config.text(item), state.q)) return false
  for (const dim of config.dims ?? []) {
    if (dim.view) {
      if (dim.key !== skip.sel && dim.options?.length && !hasAny(dim, item, [viewValue(state, dim)])) return false
      continue
    }
    const selected = state.sel[dim.key]
    if (dim.key !== skip.sel && selected?.length && !hasAny(dim, item, selected)) return false
    if (dim.toggle && state.tog[dim.key] && dim.key !== skip.tog && !dim.toggle.test(item)) return false
  }
  return true
}

export function sortOf<T>(state: ListFilterState, config: SortsAndDims<T>): FilterSort<T> | null {
  const sorts = sortsOf(state, config)
  return sorts.find((s) => s.key === state.sort) ?? sorts[0] ?? null
}

/* O que sobra, já na ordem escolhida (sort estável: empate fica como veio). */
export function applyListFilter<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): T[] {
  const kept = items.filter((item) => passes(item, state, config))
  const sort = sortOf(state, config)
  return sort ? [...kept].sort(sort.cmp) : kept
}

/* A nota da linha para a ordem escolhida — nula quando a linha já mostra. */
export function sortNote<T>(item: T, state: ListFilterState, config: SortsAndDims<T>): string | null {
  return sortOf(state, config)?.note?.(item) ?? null
}

/* ── Facetas: o que cada menu mostra ───────────────────────────────────── */

export type FacetOption = FilterOption & { count: number; on: boolean }

export type Facet<T> = {
  dim: FilterDim<T>
  options: FacetOption[]
  /* Interruptor da dimensão, só quando separa alguma coisa na lista inteira. */
  toggle: { label: string; chip: string; count: number; on: boolean } | null
  /* Marcados (opções + interruptor): o crachá do botão. */
  active: number
}

export function facetsOf<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): Facet<T>[] {
  const out: Facet<T>[] = []
  for (const dim of config.dims ?? []) {
    if (dim.view) continue
    const all = optionsOf(items, dim)
    const options = all.length >= 2 ? all : []
    const others = items.filter((item) => passes(item, state, config, { sel: dim.key }))
    const selected = state.sel[dim.key] ?? []
    let toggle: Facet<T>['toggle'] = null
    if (dim.toggle) {
      const hits = items.filter(dim.toggle.test).length
      if (hits > 0 && hits < items.length) {
        const pool = items.filter((item) => passes(item, state, config, { tog: dim.key }))
        toggle = {
          label: dim.toggle.label,
          chip: dim.toggle.chip,
          count: pool.filter(dim.toggle.test).length,
          on: Boolean(state.tog[dim.key]),
        }
      }
    }
    if (!options.length && !toggle) continue
    out.push({
      dim,
      options: options.map((o) => ({
        ...o,
        count: others.filter((item) => valuesOf(dim, item).some((v) => v.value === o.value)).length,
        on: selected.includes(o.value),
      })),
      toggle,
      active: (options.length ? selected.length : 0) + (toggle?.on ? 1 : 0),
    })
  }
  return out
}

/* As visões: todas as opções, mesmo com zero; a contagem respeita a busca e os
   menus (como os chips de visão do protótipo do cliente). */
export type ViewFacet<T> = {
  dim: FilterDim<T>
  options: FacetOption[]
  current: FacetOption
}

export function viewsOf<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): ViewFacet<T>[] {
  return viewDimsOf(config).map((dim) => {
    const others = items.filter((item) => passes(item, state, config, { sel: dim.key }))
    const value = viewValue(state, dim)
    const options = dim.options!.map((o) => ({
      ...o,
      count: others.filter((item) => valuesOf(dim, item).some((v) => v.value === o.value)).length,
      on: o.value === value,
    }))
    return { dim, options, current: options.find((o) => o.on) ?? options[0] }
  })
}

/* Os itens da visão escolhida (a lista inteira, se não há visão). */
export function scopeOf<T>(items: T[], state: ListFilterState, config: Pick<ListFilterConfig<T>, 'dims'>): T[] {
  const views = viewDimsOf(config)
  if (!views.length) return items
  return items.filter((item) => views.every((dim) => hasAny(dim, item, [viewValue(state, dim)])))
}

/* Os botões à vista e os que vão para "Mais". */
export function splitFacets<T>(facets: Facet<T>[]): { visible: Facet<T>[]; more: Facet<T>[] } {
  if (facets.length <= MAX_VISIBLE_DIMS) return { visible: facets, more: [] }
  return { visible: facets.slice(0, MAX_VISIBLE_DIMS), more: facets.slice(MAX_VISIBLE_DIMS) }
}

export function activeCount<T>(state: ListFilterState, config: Pick<ListFilterConfig<T>, 'dims'>): number {
  return (config.dims ?? []).reduce(
    (acc, dim) =>
      dim.view ? acc : acc + (state.sel[dim.key]?.length ?? 0) + (dim.toggle && state.tog[dim.key] ? 1 : 0),
    0,
  )
}

/* Sem busca e sem nenhum menu marcado (a ordenação não conta: não esconde). */
export function isCleanFilter<T>(state: ListFilterState, config: Pick<ListFilterConfig<T>, 'dims'>): boolean {
  return !normalizeSearchTerm(state.q) && activeCount(state, config) === 0
}

/* ── Chips, leitura e vazio ────────────────────────────────────────────── */

export type FilterChip = {
  key: string
  dim: string
  kind: 'sel' | 'tog'
  label: string
  value?: string
}

/* "Etapa: Proposta enviada, Em negociação" · "Responsável: 3 pessoas" ·
   "Prazo vencido". Até dois nomes; de três em diante, a contagem. */
export function chipsOf<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): FilterChip[] {
  const out: FilterChip[] = []
  for (const dim of config.dims ?? []) {
    if (dim.view) continue
    const selected = state.sel[dim.key] ?? []
    if (selected.length) {
      const names = selected.map((v) => labelIn(items, dim, v))
      out.push({
        key: dim.key,
        dim: dim.key,
        kind: 'sel',
        label: dim.label,
        value: names.length <= 2 ? names.join(', ') : `${names.length} ${dim.many}`,
      })
    }
    if (dim.toggle && state.tog[dim.key]) {
      out.push({ key: `${dim.key}~tog`, dim: dim.key, kind: 'tog', label: dim.toggle.chip })
    }
  }
  return out
}

/* A frase do vazio: "a busca “x” e etapa Fechamento ou Qualificado". */
export function describeListFilter<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): string {
  const bits: (string | null)[] = [searchBit(state.q)]
  for (const dim of config.dims ?? []) {
    if (dim.view) continue
    const selected = state.sel[dim.key] ?? []
    if (selected.length) {
      bits.push(`${dim.label.toLowerCase()} ${selected.map((v) => labelIn(items, dim, v)).join(' ou ')}`)
    }
    if (dim.toggle && state.tog[dim.key]) bits.push(dim.toggle.chip.toLowerCase())
  }
  return describeActiveFilters(bits)
}

export function sumOf<T>(items: T[], money: (item: T) => number): number {
  return items.reduce((acc, item) => acc + (Number(money(item)) || 0), 0)
}

/*
  A LINHA DE LEITURA, sem a formatação de dinheiro (quem desenha formata):
  limpa, "12 negociações · por valor, maior primeiro" (só o total quando a
  lista não ordena); filtrada, "5 de 12 negociações" + a soma, se a lista é de
  dinheiro. O substantivo concorda com o total (prototypes/contagens.html).
*/
export type ReadLine =
  | { clean: true; text: string }
  | { clean: false; text: string; sum: number | null }

export function readLineOf<T>(
  items: T[],
  shown: T[],
  state: ListFilterState,
  config: ListFilterConfig<T>,
): ReadLine {
  const scope = scopeOf(items, state, config).length
  if (isCleanFilter(state, config)) {
    const total = plural(scope, config.noun[0], config.noun[1])
    const sort = sortOf(state, config)
    return { clean: true, text: sort ? `${total} · por ${sort.label.toLowerCase()}, ${sort.dir}` : total }
  }
  return {
    clean: false,
    text: `${shown.length} de ${scope} ${scope === 1 ? config.noun[0] : config.noun[1]}`,
    sum: config.money ? sumOf(shown, config.money) : null,
  }
}

/* ── Mudanças de estado ────────────────────────────────────────────────── */

export function toggleValue(state: ListFilterState, dim: string, value: string): ListFilterState {
  const current = state.sel[dim] ?? []
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
  const sel = { ...state.sel }
  if (next.length) sel[dim] = next
  else delete sel[dim]
  return { ...state, sel }
}

export function toggleSwitch(state: ListFilterState, dim: string): ListFilterState {
  const tog = { ...state.tog }
  if (tog[dim]) delete tog[dim]
  else tog[dim] = true
  return { ...state, tog }
}

/* Trocar de visão: a ordem volta à padrão da visão nova. Busca e menus ficam. */
export function setView<T>(state: ListFilterState, config: SortsAndDims<T>, dim: string, value: string): ListFilterState {
  const next = { ...state, view: { ...state.view, [dim]: value } }
  return { ...next, sort: sortsOf(next, config)[0]?.key ?? null }
}

/* "Limpar etapa" (o menu inteiro, interruptor junto) · o × do chip. */
export function clearDims(state: ListFilterState, dims: string[], kind: 'all' | 'sel' | 'tog' = 'all'): ListFilterState {
  const sel = { ...state.sel }
  const tog = { ...state.tog }
  for (const dim of dims) {
    if (kind !== 'tog') delete sel[dim]
    if (kind !== 'sel') delete tog[dim]
  }
  return { ...state, sel, tog }
}

/* "Limpar filtros" da linha de leitura: só os menus. */
export function clearMenus(state: ListFilterState): ListFilterState {
  return { ...state, sel: {}, tog: {} }
}

/* "Limpar filtros" do vazio: menus e busca. A ordenação fica. */
export function resetFilter(state: ListFilterState): ListFilterState {
  return { ...state, q: '', sel: {}, tog: {} }
}

/* ── "Ver na tela de …" ────────────────────────────────────────────────── */

/*
  O RODAPÉ LEVA O FILTRO, nos parâmetros que a tela de destino entende. A busca
  vira `q` (e substitui a que o recorte já levava: a de dentro é a mais nova).
  Uma dimensão só vai quando a tela tem o parâmetro E há UM valor marcado (a
  URL da tela é de valor único) — dois marcados não cabem, e ficam. Um
  parâmetro que o recorte já levava não é sobrescrito: ele é o recorte.

  `params[dim]`: o nome do parâmetro (o valor vai como está: id, chave do
  enum) ou uma função que traduz os marcados (e o interruptor) em parâmetros.
*/
export type ScreenParam = string | ((values: string[], toggle: boolean) => Record<string, string> | null)
export type ScreenMap = { q?: boolean; params?: Record<string, ScreenParam> }

export function hrefWithFilter(href: string, state: ListFilterState, map: ScreenMap = {}): string {
  const [path, query = ''] = href.split('?')
  const search = new URLSearchParams(query)
  const had = new Set(search.keys())
  const q = normalizeSearchTerm(state.q)
  if (q && map.q !== false) search.set('q', q)
  for (const [dim, param] of Object.entries(map.params ?? {})) {
    const values = state.sel[dim] ?? []
    const toggle = Boolean(state.tog[dim])
    const out =
      typeof param === 'string' ? (values.length === 1 && !toggle ? { [param]: values[0] } : null) : param(values, toggle)
    for (const [key, value] of Object.entries(out ?? {})) if (!had.has(key)) search.set(key, value)
  }
  const out = search.toString()
  return out ? `${path}?${out}` : path
}

/* Um único valor marcado, traduzido por uma tabela (status do enum → status
   da tela). */
export function singleMapped(param: string, table: Record<string, string>): ScreenParam {
  return (values, toggle) => {
    if (values.length !== 1 || toggle) return null
    const mapped = table[values[0]]
    return mapped ? { [param]: mapped } : null
  }
}
