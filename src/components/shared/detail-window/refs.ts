/*
  A PILHA DA JANELA DE DETALHE, E O PEDAÇO DA URL QUE A GUARDA
  (prototypes/janelas.html).

  `?ficha=recorte:recebido.2026-12,parcela:<id>` — cada nível é `tipo:id`, na
  ordem em que foi aberto, separados por vírgula. O último é o que a janela
  mostra; os de baixo são a trilha.

  Arquivo PURO, sem React e sem `@/`: o teste Node (tests/janelas-pilha.mjs)
  importa daqui, e as regras da pilha são as que mais facilmente quebram em
  silêncio — abrir uma entidade que já está na pilha tem que voltar até ela, e
  não empilhar de novo (Projeto › Contrato › Projeto não existe).
*/

export const DETAIL_KINDS = [
  'recorte',
  'parcela',
  'conta-pagar',
  'contrato',
  'projeto',
  'cliente',
  'tarefa',
  'diario',
  'negociacao',
  'atividade',
  'colaborador',
  'fornecedor',
] as const

export type DetailKind = (typeof DETAIL_KINDS)[number]

export type DetailRef = { kind: DetailKind; id: string }

export const FICHA_PARAM = 'ficha'

/* Até onde a pilha cresce. Não é regra do protótipo: é o teto que impede uma URL
   montada à mão de pedir cinquenta leituras de uma vez. */
export const MAX_DEPTH = 12

const KIND_SET = new Set<string>(DETAIL_KINDS)

/* O id não pode ter vírgula (separa níveis) nem ficar vazio. Dois-pontos pode:
   só o PRIMEIRO separa o tipo do id. */
const ID_PATTERN = /^[^,\s]{1,200}$/

export function refKey(ref: DetailRef): string {
  return `${ref.kind}:${ref.id}`
}

export function sameRef(a: DetailRef, b: DetailRef): boolean {
  return a.kind === b.kind && a.id === b.id
}

export function isDetailKind(value: string): value is DetailKind {
  return KIND_SET.has(value)
}

/* Um nível. Inválido devolve nulo, e quem chama descarta. */
export function parseRef(raw: string): DetailRef | null {
  const at = raw.indexOf(':')
  if (at <= 0) return null
  const kind = raw.slice(0, at)
  const id = raw.slice(at + 1)
  if (!isDetailKind(kind) || !ID_PATTERN.test(id)) return null
  return { kind, id }
}

/*
  A volta da URL. Nível ilegível é DESCARTADO, não derruba a pilha: um link
  colado pela metade ainda abre o que dá para abrir. Nível repetido é cortado no
  primeiro, pela mesma regra de `pushRef` — a pilha nunca tem a mesma entidade
  duas vezes.
*/
export function parseFicha(raw: string | null | undefined): DetailRef[] {
  if (!raw) return []
  const out: DetailRef[] = []
  for (const part of raw.split(',')) {
    const ref = parseRef(part.trim())
    if (!ref) continue
    const at = out.findIndex((r) => sameRef(r, ref))
    if (at >= 0) out.length = at + 1
    else out.push(ref)
    if (out.length >= MAX_DEPTH) break
  }
  return out
}

export function serializeFicha(stack: readonly DetailRef[]): string {
  return stack.map(refKey).join(',')
}

/* ── Regras da pilha ───────────────────────────────────────────────────── */

/*
  Seguir um link DE DENTRO da janela. Se a entidade já está na pilha, a pilha é
  CORTADA até ela (voltar, e não empilhar de novo); senão, ela entra no topo.
*/
export function pushRef(stack: readonly DetailRef[], ref: DetailRef): DetailRef[] {
  const at = stack.findIndex((r) => sameRef(r, ref))
  if (at >= 0) return stack.slice(0, at + 1)
  const next = [...stack, ref]
  return next.length > MAX_DEPTH ? next.slice(next.length - MAX_DEPTH) : next
}

/* Abrir de FORA da janela: pilha nova, de um nível só. */
export function openRef(ref: DetailRef): DetailRef[] {
  return [ref]
}

/* Voltar até o nível `index` (a migalha). Fora do intervalo fecha tudo. */
export function truncateTo(stack: readonly DetailRef[], index: number): DetailRef[] {
  if (index < 0) return []
  return stack.slice(0, Math.min(index + 1, stack.length))
}

/* Quantos níveis um movimento de `from` para `to` desce. Zero quando não é
   volta — empilhou, ou trocou o topo. */
export function levelsDropped(from: readonly DetailRef[], to: readonly DetailRef[]): number {
  if (to.length >= from.length) return 0
  for (let i = 0; i < to.length; i += 1) if (!sameRef(from[i], to[i])) return 0
  return from.length - to.length
}

/*
  A DIREÇÃO do movimento, para a animação e para o foco: `fwd` quando o topo
  novo foi empilhado sobre a pilha anterior, `back` quando a pilha nova é um
  prefixo da anterior, `fresh` no resto (abrir, fechar, trocar).
*/
export function directionOf(
  from: readonly DetailRef[],
  to: readonly DetailRef[],
): 'fwd' | 'back' | 'fresh' {
  if (from.length === 0 || to.length === 0) return 'fresh'
  if (levelsDropped(from, to) > 0) return 'back'
  if (to.length === from.length + 1 && from.every((r, i) => sameRef(r, to[i]))) return 'fwd'
  return 'fresh'
}

/*
  O "voltar" do HISTÓRICO, quando dá para usar. `pushed` é quantos níveis desta
  pilha nasceram de um `push` no histórico (guardado no `state` da entrada).
  Descer `n` níveis pelo histórico só é certo quando os `n` de cima foram
  empilhados por nós; senão (link colado com a pilha pronta), a troca é por
  `replace`.
*/
export function historyStepsFor(pushed: number, dropping: number): number {
  return dropping > 0 && pushed >= dropping ? dropping : 0
}
