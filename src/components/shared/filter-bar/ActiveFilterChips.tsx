import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/*
  CHIPS REMOVÍVEIS (protótipo, item 5): SÓ dos campos de dentro de "Filtros".
  Busca, período e status já mostram o próprio valor no controle, e repetir em
  chip seria poluição. Some quando nada está ativo.

  Na LINHA DE LEITURA do filtro de lista (prototypes/janelas-filtro-v2.html) a
  mesma fileira vem com a contagem na frente (`lead`), fica mesmo sem chip e
  quebra linha junto com ela.
*/

export type ActiveFilter = {
  key: string
  /* "Projeto" → "Projeto: Escritório Faria Lima". Sem `value`, o rótulo vale
     sozinho ("Visão: todos"). */
  label: string
  value?: string
  onRemove: () => void
}

export function ActiveFilterChips({
  items,
  onClear,
  onAfterRemove,
  lead,
  className,
}: {
  items: ActiveFilter[]
  onClear: () => void
  /* Para onde vai o foco depois de remover o último (o botão Filtros). */
  onAfterRemove?: () => void
  /* O que vem antes dos chips na mesma fileira (a contagem da lista). */
  lead?: ReactNode
  className?: string
}) {
  if (!items.length && !lead) return null

  return (
    <div className={cn('-mt-1 mb-4 flex flex-wrap items-center gap-1.5 text-[0.8125rem]', className)}>
      {lead}
      {items.map((item) => (
        <span
          key={item.key}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-muted pr-1 pl-2.5 text-[0.8125rem] whitespace-nowrap text-foreground"
        >
          {item.value !== undefined ? (
            <>
              <span className="text-muted-foreground">{item.label}:</span> {item.value}
            </>
          ) : (
            item.label
          )}
          <button
            type="button"
            aria-label={`Remover filtro ${item.label}`}
            onClick={(event) => {
              const row = event.currentTarget.closest('div')
              item.onRemove()
              requestAnimationFrame(() => {
                const next = row?.querySelector<HTMLButtonElement>('button[aria-label^="Remover filtro"]')
                if (next) next.focus()
                else onAfterRemove?.()
              })
            }}
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-soft hover:bg-border hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {items.length ? (
        <button
          type="button"
          onClick={onClear}
          className="cursor-pointer rounded-sm border-0 bg-transparent px-1.5 py-1 text-[0.8125rem] font-medium text-soft underline decoration-faint underline-offset-[3px] hover:text-foreground"
        >
          Limpar filtros
        </button>
      ) : null}
    </div>
  )
}
