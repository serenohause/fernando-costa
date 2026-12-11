import { isValidElement, type MouseEvent, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { Sig } from '@/components/shared/Sigilo'
import { isPrivate, privateName, type NameKind } from '@/lib/privacy'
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
/*
  MODO PRIVACIDADE (prototypes/privacidade.html): o link de entidade sabe o
  tipo e o id do que aponta, então mascara o nome aqui, num lugar só — cliente,
  projeto, negociação e fornecedor viram "Cliente K7F". O texto pode vir puro
  ou num <Highlight> (busca): com o modo ligado sai a máscara, sem realce.
*/
const MASKED_KIND: Partial<Record<DetailRef['kind'], NameKind>> = {
  cliente: 'client',
  projeto: 'project',
  negociacao: 'negotiation',
  fornecedor: 'supplier',
}

function maskChildren(to: DetailRef, children: ReactNode): ReactNode {
  const kind = MASKED_KIND[to.kind]
  if (!kind || !isPrivate()) return children
  const text =
    typeof children === 'string'
      ? children
      : isValidElement<{ text?: string | null }>(children) && children.type === Highlight
        ? children.props.text
        : null
  if (text == null) return children
  return <Sig>{privateName(kind, to.id || null, text)}</Sig>
}

export function EntityLink({
  to,
  children,
  className,
  enabled = true,
  dataTour,
}: {
  to: DetailRef
  children: ReactNode
  className?: string
  /* Falso devolve o texto sem link — mesma ideia do `CardLink`. */
  enabled?: boolean
  /* `data-tour` para o tour guiado da tela. */
  dataTour?: string
}) {
  const openDetail = useOpenDetail()
  children = maskChildren(to, children)
  if (!enabled)
    return (
      <span className={className} data-tour={dataTour}>
        {children}
      </span>
    )
  return (
    <button
      type="button"
      data-tour={dataTour}
      {...{ [FICHA_ATTR]: refKey(to) }}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        openDetail(to)
      }}
      className={cn(ENTITY_LINK_CLASS, className)}
    >
      {children}
    </button>
  )
}

/* O desenho do link de entidade, sem o comportamento. */
const ENTITY_LINK_CLASS = cn(
  'relative z-[1] m-0 inline cursor-pointer rounded-[2px] border-0 bg-transparent p-0 text-left [font:inherit] text-inherit',
  'underline decoration-faint decoration-dotted decoration-1 underline-offset-[3px] transition-colors',
  'hover:text-foreground hover:decoration-foreground hover:decoration-solid',
)

/*
  O MESMO DESENHO para o que não abre ficha: e-mail (`mailto:`), telefone
  (`tel:`) e página de outro registro. É um `<a>` de verdade — o navegador
  decide o que abre o e-mail ou a ligação — com o `stopPropagation` do
  EntityLink, para não virar clique da linha por baixo.
*/
export function PlainLink({
  href,
  children,
  className,
  onClick,
}: {
  href: string
  children: ReactNode
  className?: string
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  return (
    <a
      href={href}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        onClick?.(event)
      }}
      className={cn(ENTITY_LINK_CLASS, className)}
    >
      {children}
    </a>
  )
}

/*
  A AFFORDANCE DE NÚMERO CLICÁVEL (KPI do protótipo, `button.kpi`): o cartão
  inteiro vira botão, ganha chevron no canto, fundo e borda no hover, e abre o
  recorte com Enter/Espaço (é um `<button>`). Quem usa passa as classes do
  cartão de hoje em `className` — esta peça só acrescenta o comportamento.

  Sem `to`, com `onClick`: o mesmo cartão para um destino que não é ficha (ex.:
  rolar até a seção da própria página que o número conta).
*/
export function ClickableStat({
  to,
  onClick,
  label,
  className,
  children,
  cornerChevron = true,
}: {
  /* O que o leitor de tela anuncia ("Recebido R$ 3.850: ver as parcelas…"). */
  label: string
  className?: string
  children: ReactNode
  /* Falso quando o canto já tem dono (ícone do cartão): quem usa põe o chevron
     ao lado do rótulo, como no mini-KPI da Visão Geral. */
  cornerChevron?: boolean
} & ({ to: DetailRef; onClick?: never } | { to?: never; onClick: () => void })) {
  const openDetail = useOpenDetail()
  return (
    <button
      type="button"
      {...(to ? { [FICHA_ATTR]: refKey(to) } : {})}
      aria-label={label}
      onClick={() => (to ? openDetail(to) : onClick?.())}
      className={cn(
        'group relative w-full cursor-pointer text-left [font:inherit] text-inherit transition-colors hover:border-faint hover:bg-elevated',
        className,
      )}
    >
      {cornerChevron ? (
        <ChevronRight
          className="absolute top-4 right-4 size-4 text-faint group-hover:text-foreground"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </button>
  )
}

/*
  O ALVO ESTICADO DA LINHA (protótipo, `.hit-btn`): um botão invisível por cima
  da linha inteira, que abre a ficha dela. O que mais é clicável dentro da linha
  (nome de cliente/projeto, menu ⋮, alça de arraste) fica POR CIMA dele com
  `relative z-[1]` — o EntityLink já vem assim. A linha precisa de `relative`.

  É botão de verdade: Tab chega nele, Enter e Espaço abrem, e o anel de foco
  desenha a linha toda.
*/
export function RowHit({ to, label }: { to: DetailRef; label: string }) {
  const openDetail = useOpenDetail()
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={label}
      onClick={() => openDetail(to)}
      className="absolute inset-0 m-0 cursor-pointer rounded-[inherit] border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    />
  )
}
