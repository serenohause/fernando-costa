import type { ReactNode } from 'react'

/*
  A LINHA DE FILTRO NO PAGEHEADER (protótipo, anatomia):
  Título/subtítulo ........ [Busca][‹ Período ›][Filtros n] [+ Ação]

  No celular (< 640px) a busca ocupa a linha inteira e Período | Filtros ficam
  lado a lado, metade cada; a ação primária sobe para cima de tudo (PageHeader).

  TELA SEM PERÍODO (Fornecedores, Orçamento): a barra é só Busca + Filtros. No
  desktop o flex já fecha o espaço; no celular, o segundo filho sendo também o
  último ocupa a linha inteira, em vez de deixar meia linha vazia ao lado.
  TELA SÓ COM PERÍODO (os painéis): o filho único também ocupa a linha.
*/
export function FilterBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="search"
      aria-label={label}
      className="flex items-center gap-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-sm:[&>:nth-child(2):last-child]:col-span-full max-sm:[&>:only-child]:col-span-full"
    >
      {children}
    </div>
  )
}
