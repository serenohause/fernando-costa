import { Fragment, isValidElement, type ReactNode } from 'react'
import { MASK, isPrivate } from '@/lib/privacy'
import { cn } from '@/lib/utils'

/*
  A LINHA DE CONTAGEM SOB O TÍTULO (prototypes/contagens.html, padrão A): o
  número escrito do que importa na tela, no mesmo `<p>` cinza onde antes havia a
  frase descritiva. "128 clientes"; com busca ou Filtros, "12 de 128 clientes".

  - Números em `text-soft`/500, palavras na cor do `<p>` (muted-foreground).
  - Carregando: barra-esqueleto de 9rem na altura da linha, sem pulo.
  - Erro: a linha some; o ErrorState da tela fala.
  - `aria-live="polite"` + `aria-atomic`: o leitor de tela ouve a contagem
    nova quando a busca assenta, sem roubar foco.
*/
export type CountState = {
  loading?: boolean
  error?: boolean
  line: ReactNode
}

const nf = new Intl.NumberFormat('pt-BR')

export function formatCount(n: number): string {
  return nf.format(n)
}

/* O número da linha: um degrau acima das palavras. */
export function N({ children }: { children: ReactNode }) {
  return <span className="font-medium text-soft whitespace-nowrap">{children}</span>
}

export function nounFor(n: number, [one, many]: readonly [string, string]): string {
  return n === 1 ? one : many
}

/*
  "18 negociações no funil" ou, com busca/Filtros, "5 de 18 negociações no
  funil". Com o "de M", o substantivo concorda com M.
*/
export function countPhrase(
  n: number,
  of: number | null | undefined,
  noun: readonly [string, string],
): ReactNode {
  if (of == null) {
    return (
      <>
        <N>{formatCount(n)}</N> {nounFor(n, noun)}
      </>
    )
  }
  return (
    <>
      <N>{formatCount(n)}</N> de <N>{formatCount(of)}</N> {nounFor(of, noun)}
    </>
  )
}

/* A parte traz dinheiro mascarado ("R$ ••••")? Procura no texto e nos filhos. */
function hasMaskedMoney(node: ReactNode): boolean {
  if (typeof node === 'string') return node.includes(MASK.money)
  if (Array.isArray(node)) return node.some(hasMaskedMoney)
  if (isValidElement<{ children?: ReactNode }>(node)) return hasMaskedMoney(node.props.children)
  return false
}

/*
  Partes da linha separadas por " · "; parte vazia não entra. Modo privacidade
  (prototypes/privacidade.html): a contagem fica, a soma em dinheiro some — a
  parte inteira, e não um "R$ ••••" no lugar.
*/
export function joinCount(...parts: (ReactNode | null | undefined | false)[]): ReactNode {
  const kept = parts.filter(
    (p) => p !== null && p !== undefined && p !== false && p !== '' && !(isPrivate() && hasMaskedMoney(p)),
  )
  return kept.map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? ' · ' : null}
      {part}
    </Fragment>
  ))
}

export default function CountLine({
  count,
  className = 'text-muted-foreground mt-1',
}: {
  count: CountState
  className?: string
}) {
  if (count.error) return null
  return (
    <p className={cn(className, 'tabular-nums')} aria-live="polite" aria-atomic="true">
      {count.loading ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-3.5 w-36 animate-pulse rounded-md bg-primary/10 align-[-0.0625rem]"
          />
          <span className="sr-only">Contando…</span>
        </>
      ) : (
        count.line
      )}
    </p>
  )
}
