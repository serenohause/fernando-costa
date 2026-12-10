import { periodLong, type Period } from './period.ts'

/*
  A FRASE DO VAZIO POR FILTRO (prototypes/filtros.html, `describeActive`):
  "Nada bate com a busca “x”, o período Dezembro 2026 e o status Em atraso."

  Cada tela monta os pedaços na ordem da barra — busca, período, Filtros,
  status — e esta função junta com vírgula e "e". Pura, sem alias: o teste em
  Node importa direto.
*/
export function describeActiveFilters(bits: (string | null | false | undefined)[]): string {
  const list = bits.filter((b): b is string => Boolean(b))
  if (!list.length) return 'os filtros escolhidos'
  if (list.length === 1) return list[0]
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`
}

export function searchBit(term: string): string | null {
  const t = term.trim()
  return t ? `a busca “${t}”` : null
}

export function periodBit(p: Period, today: string): string | null {
  return p.k === 'all' ? null : `o período ${periodLong(p, today)}`
}
