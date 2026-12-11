import { isMasked } from '@/lib/privacy'
import { foldText } from '@/lib/search-pattern'

/*
  O trecho que bateu com a busca, marcado na linha (o `hl()` do protótipo):
  fundo amber-50 com contorno amber-200, amber-950/40 e amber-900 no escuro, a
  cor do texto herdada.

  A comparação é sem acento e sem caixa, a mesma da busca no banco. Marca a
  primeira ocorrência, como o protótipo. Se o texto bateu pela OUTRA coluna (a
  busca é em título OU projeto), nada é marcado neste.
*/
export function Highlight({ text, query }: { text: string | null | undefined; query: string }) {
  const value = text ?? ''
  const q = foldText(query.trim())
  /* Modo privacidade: máscara não ganha realce (o realce revelaria o nome). */
  if (!q || !value || isMasked(value)) return <>{value}</>
  const index = foldText(value).indexOf(q)
  if (index < 0) return <>{value}</>
  return (
    <>
      {value.slice(0, index)}
      <mark className="rounded-[2px] bg-amber-50 text-inherit ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
        {value.slice(index, index + q.length)}
      </mark>
      {value.slice(index + q.length)}
    </>
  )
}
