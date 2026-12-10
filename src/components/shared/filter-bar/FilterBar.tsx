import type { ReactNode } from 'react'

/*
  A LINHA DE FILTRO NO PAGEHEADER (protótipo, anatomia):
  Título/subtítulo ........ [Busca][‹ Período ›][Filtros n] [+ Ação]

  No celular (< 640px) a busca ocupa a linha inteira e Período | Filtros ficam
  lado a lado, metade cada; a ação primária sobe para cima de tudo (PageHeader).
*/
export function FilterBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="search"
      aria-label={label}
      className="flex items-center gap-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      {children}
    </div>
  )
}
