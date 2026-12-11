import { foldText, normalizeSearchTerm } from '../../../lib/search-pattern.ts'
import { describeActiveFilters, searchBit } from '../../../lib/filter-text.ts'

/*
  O FILTRO DE UMA LISTA DENTRO DA JANELA (prototypes/janelas-filtro.html).

  Lógica pura, sem React e sem Supabase: o teste em Node importa direto
  (tests/janelas-filtro.mjs). A janela já tem a lista inteira em mãos, então o
  filtro roda em memória sobre as linhas carregadas — sem consulta nova.

  - LIMIAR: a faixa só aparece com MAIS DE 5 itens no TOTAL da lista (não no
    que sobrou depois do filtro, senão ela sumiria no meio da digitação).
  - BUSCA: sem acento e sem caixa, em qualquer um dos textos da linha.
  - CHIPS: o primeiro é o padrão ("Todas"; em atividades abertas, "Abertas").
    A contagem de cada chip respeita a busca e NÃO o próprio chip.
  - CONTAGEM: sem filtro, o total (ou o `aside` da seção); filtrado, "3 de 14"
    e, em lista de dinheiro, "2 de 9 · R$ 22.000".
*/

export const MIN_FILTER_ITEMS = 5

export type ListFilterState = { q: string; chip: string | null }

export type ListFilterChip<T> = {
  key: string
  label: string
  tone?: 'rose' | 'blue' | 'emerald' | 'amber' | 'neutral'
  test: (item: T) => boolean
}

export type ListFilterConfig<T> = {
  text: (item: T) => (string | null | undefined)[]
  chips?: ListFilterChip<T>[]
  money?: (item: T) => number
}

export function filterEnabled(total: number): boolean {
  return total > MIN_FILTER_ITEMS
}

export function defaultFilterState<T>(config: Pick<ListFilterConfig<T>, 'chips'>): ListFilterState {
  return { q: '', chip: config.chips?.[0]?.key ?? null }
}

export function matchesSearch(texts: (string | null | undefined)[], q: string): boolean {
  const key = foldText(normalizeSearchTerm(q))
  if (!key) return true
  return texts.some((text) => Boolean(text) && foldText(String(text)).includes(key))
}

function chipOf<T>(config: ListFilterConfig<T>, key: string | null): ListFilterChip<T> | undefined {
  return config.chips?.find((chip) => chip.key === key)
}

export function matchesFilter<T>(
  item: T,
  state: ListFilterState,
  config: ListFilterConfig<T>,
  ignoreChip = false,
): boolean {
  if (!matchesSearch(config.text(item), state.q)) return false
  if (!ignoreChip) {
    const chip = chipOf(config, state.chip)
    if (chip && !chip.test(item)) return false
  }
  return true
}

export function applyListFilter<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): T[] {
  return items.filter((item) => matchesFilter(item, state, config))
}

/* Contagem por chip: respeita a busca, ignora o chip escolhido. */
export function chipCounts<T>(items: T[], state: ListFilterState, config: ListFilterConfig<T>): Record<string, number> {
  const out: Record<string, number> = {}
  const searched = items.filter((item) => matchesFilter(item, state, config, true))
  for (const chip of config.chips ?? []) out[chip.key] = searched.filter(chip.test).length
  return out
}

export function isDefaultFilter<T>(state: ListFilterState, config: Pick<ListFilterConfig<T>, 'chips'>): boolean {
  const first = config.chips?.[0]?.key ?? null
  return !normalizeSearchTerm(state.q) && (!config.chips?.length || state.chip === first)
}

export function sumOf<T>(items: T[], money: (item: T) => number): number {
  return items.reduce((acc, item) => acc + (Number(money(item)) || 0), 0)
}

/* "3 de 14" · "2 de 9 · R$ 22.000". Só para o estado filtrado. */
export function filteredCountText(shown: number, total: number, sum: string | null): string {
  return `${shown} de ${total}${sum ? ` · ${sum}` : ''}`
}

/* A frase do vazio: "a busca “x” e o status Em andamento". */
export function describeListFilter<T>(state: ListFilterState, config: Pick<ListFilterConfig<T>, 'chips'>): string {
  const first = config.chips?.[0]?.key ?? null
  const chip = state.chip !== first ? config.chips?.find((c) => c.key === state.chip) : undefined
  return describeActiveFilters([searchBit(state.q), chip ? `o status ${chip.label}` : null])
}

/*
  "VER NA TELA DE …" LEVA O FILTRO: a busca vira `q` e o chip vira `status`,
  só nos parâmetros que a tela de destino entende (quem chama decide). Busca
  vazia e chip padrão não entram — o endereço fica o mesmo de antes.
*/
export function hrefWithListFilter(href: string, params: { q?: string | null; status?: string | null }): string {
  const [path, query = ''] = href.split('?')
  const search = new URLSearchParams(query)
  const q = normalizeSearchTerm(params.q ?? '')
  if (q) search.set('q', q)
  if (params.status) search.set('status', params.status)
  const out = search.toString()
  return out ? `${path}?${out}` : path
}
