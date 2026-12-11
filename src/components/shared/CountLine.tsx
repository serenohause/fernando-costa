import { Fragment, type ReactNode } from 'react'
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

/* Partes da linha separadas por " · "; parte vazia não entra. */
export function joinCount(...parts: (ReactNode | null | undefined | false)[]): ReactNode {
  const kept = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '')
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
