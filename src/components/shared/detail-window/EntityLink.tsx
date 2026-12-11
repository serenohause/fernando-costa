import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FICHA_ATTR, useOpenDetail } from './context'
import { refKey, type DetailRef } from './refs'

/*
  O LINK DE ENTIDADE (protótipo, elemento de assinatura secundário): nome de
  cliente, projeto ou contrato com sublinhado PONTILHADO em repouso e sólido no
  hover, igual em toda tela. Abre a ficha da entidade — numa janela nova se
  quem clica está fora dela, empilhando se está dentro.

  É o `CardLink` de hoje com o pontilhado a mais, e herda dele a dupla
  click+mousedown com `stopPropagation`: dentro de linha clicável ou de cartão
  arrastável, o clique no nome não pode virar clique da linha nem começo de
  arraste.

  Cor nenhuma: o app não tem link azul (autocrítica do protótipo).
*/
export function EntityLink({
  to,
  children,
  className,
  enabled = true,
}: {
  to: DetailRef
  children: ReactNode
  className?: string
  /* Falso devolve o texto sem link — mesma ideia do `CardLink`. */
  enabled?: boolean
}) {
  const openDetail = useOpenDetail()
  if (!enabled) return <span className={className}>{children}</span>
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        openDetail(to)
      }}
      className={cn(
        'm-0 inline cursor-pointer rounded-[2px] border-0 bg-transparent p-0 text-left [font:inherit] text-inherit',
        'underline decoration-faint decoration-dotted decoration-1 underline-offset-[3px] transition-colors',
        'hover:text-foreground hover:decoration-foreground hover:decoration-solid',
        className,
      )}
    >
      {children}
    </button>
  )
}

/*
  A AFFORDANCE DE NÚMERO CLICÁVEL (KPI do protótipo, `button.kpi`): o cartão
  inteiro vira botão, ganha chevron no canto, fundo e borda no hover, e abre o
  recorte com Enter/Espaço (é um `<button>`). Quem usa passa as classes do
  cartão de hoje em `className` — esta peça só acrescenta o comportamento.

  Ainda sem uso nas telas: as portas da Visão Geral entram depois.
*/
export function ClickableStat({
  to,
  label,
  className,
  children,
}: {
  to: DetailRef
  /* O que o leitor de tela anuncia ("Recebido R$ 3.850: ver as parcelas…"). */
  label: string
  className?: string
  children: ReactNode
}) {
  const openDetail = useOpenDetail()
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={label}
      onClick={() => openDetail(to)}
      className={cn(
        'group relative w-full cursor-pointer text-left [font:inherit] text-inherit transition-colors hover:border-faint hover:bg-elevated',
        className,
      )}
    >
      <ChevronRight
        className="absolute top-4 right-4 size-4 text-faint group-hover:text-foreground"
        aria-hidden="true"
      />
      {children}
    </button>
  )
}
