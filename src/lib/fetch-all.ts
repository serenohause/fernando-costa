/*
  LER A LISTA INTEIRA DO RECORTE, EM PÁGINAS.

  As listas do padrão de filtro derivam as contagens dos chips e os cartões de
  total da MESMA lista que a tabela desenha (prototypes/filtros.html: a
  contagem respeita busca, período e Filtros). Isso só é verdade se a lista vier
  completa — com o teto antigo de 500 linhas, "Todo o período" cortava em
  silêncio, e o chip "Todos" diria 500 com 800 no banco.

  O PostgREST devolve no máximo `max-rows` por resposta (1000 no Supabase), então
  a leitura anda em páginas até uma voltar incompleta. A consulta precisa de uma
  ORDEM ESTÁVEL (com `id` no desempate), senão uma linha pode cair entre duas
  páginas.

  O teto de páginas é só proteção contra laço: 50 páginas são 50 mil linhas, uma
  ordem de grandeza acima de qualquer carteira de escritório.
*/
const PAGE = 1000
const MAX_PAGES = 50

export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE, i * PAGE + PAGE - 1)
    if (error) throw error
    const chunk = data ?? []
    rows.push(...chunk)
    if (chunk.length < PAGE) break
  }
  return rows
}

/* Duas leituras do mesmo recorte (busca no campo da linha OU no nome do
   embed), juntas sem repetir. */
export function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const list of lists) {
    for (const row of list) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      out.push(row)
    }
  }
  return out
}
