import { RotateCcw, SearchX } from 'lucide-react'
import { cn } from '@/lib/utils'

/*
  VAZIO POR FILTRO (protótipo, item 7). Não é o vazio de "escritório sem nenhum
  registro" (EmptyState, que pede cadastro): aqui há registro, e nada bate com o
  recorte. A frase diz o que está valendo, e "Limpar filtros" volta TUDO ao
  padrão da tela — busca, período, filtros e status.

  Tela sem período (Fornecedores, Orçamento) passa `withPeriod={false}`: a dica
  não manda tentar "outro período" num lugar que não tem período.

  `variant="window"` é o mesmo vazio dentro da janela de detalhe
  (prototypes/janelas-filtro.html, `.empty--win`): sem cartão, porque já está
  num, e com o respiro menor. "Limpar filtros" ali limpa só aquela lista.
*/
export function FilterEmptyState({
  description,
  onReset,
  withPeriod = true,
  variant = 'page',
}: {
  /* "a busca “Piracicaba” e o período Dezembro 2026" */
  description: string
  onReset: () => void
  withPeriod?: boolean
  variant?: 'page' | 'window'
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center text-center',
        variant === 'window' ? 'px-4 pt-8 pb-6' : 'rounded-xl bg-card px-6 py-12 shadow-xs',
      )}
    >
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-soft">
        <SearchX className="h-[1.375rem] w-[1.375rem]" />
      </span>
      <h2 className="m-0 text-base font-semibold">Nenhum resultado para estes filtros</h2>
      <p className={cn('mt-1.5 max-w-md text-sm text-muted-foreground', variant === 'window' ? 'mb-4' : 'mb-5')}>
        Nada bate com {description}.{' '}
        {withPeriod
          ? 'Tente outro período ou remova algum filtro.'
          : 'Tente outra busca ou remova algum filtro.'}
      </p>
      <button
        type="button"
        onClick={onReset}
        className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium whitespace-nowrap text-foreground transition-colors hover:bg-accent"
      >
        <RotateCcw className="h-4 w-4" />
        Limpar filtros
      </button>
    </div>
  )
}
