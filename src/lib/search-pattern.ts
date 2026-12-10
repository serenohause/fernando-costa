/*
  BUSCA SEM ACENTO NO BANCO, SEM COLUNA NOVA.

  O padrão de filtro (prototypes/filtros.html) pede busca "sem acento", e a
  busca das listas passou a rodar no banco. `ilike` distingue acento: "joao" não
  acha "João" — e foi exatamente essa a queixa que levou à migration 0105 no
  CRM. Lá a saída foi uma coluna gerada com `unaccent`; aqui não há coluna dessas
  em recebível, despesa, atividade nem projeto, e criar uma é migration.

  A saída sem schema: o termo vira uma EXPRESSÃO REGULAR em que cada letra
  aceita as suas variantes acentuadas, nas duas caixas, e a consulta usa
  `imatch` (o `~*` do Postgres). "joao" vira `j[oóòôõöOÓÒÔÕÖ][aáàâãäAÁÀÂÃÄ]...`
  e acha "João", "JOÃO" e "joao". As duas caixas vão escritas na classe porque
  o `~*` só dobra caixa de letra acentuada quando o locale do banco sabe fazê-lo.

  Caractere com significado em regex vira `.` (qualquer um), em vez de escape
  com barra: barra invertida dentro de um valor entre aspas do PostgREST é
  outro nível de escape, e um erro ali vira consulta quebrada. Trocar "(" por
  "qualquer caractere" alarga a busca num caso raríssimo e nunca a quebra.

  Arquivo puro, sem alias: o teste em Node importa direto.
*/

const VARIANTS: Record<string, string> = {
  a: 'aáàâãäAÁÀÂÃÄ',
  e: 'eéèêëEÉÈÊË',
  i: 'iíìîïIÍÌÎÏ',
  o: 'oóòôõöOÓÒÔÕÖ',
  u: 'uúùûüUÚÙÛÜ',
  c: 'cçCÇ',
  n: 'nñNÑ',
}

const REGEX_SPECIAL = new Set('.*+?^$|()[]{}\\"\'')

export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/* O termo como a lista o usa: sem espaço nas pontas, com espaços internos
   colapsados. Vazio = sem busca. */
export function normalizeSearchTerm(term: string): string {
  return term.trim().replace(/\s+/g, ' ')
}

export function accentInsensitivePattern(term: string): string {
  let out = ''
  for (const ch of foldText(normalizeSearchTerm(term))) {
    const variants = VARIANTS[ch]
    if (variants) out += `[${variants}]`
    else if (REGEX_SPECIAL.has(ch) || ch === ',') out += '.'
    else out += ch
  }
  return out
}
