import { createContext, isValidElement, useContext, useState, type ReactNode } from 'react'
import { Eye, EyeOff, User, type LucideIcon } from 'lucide-react'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { Button } from '@/components/ui/button'
import { MASK, isMasked, isPrivate, privateName, type NameKind } from '@/lib/privacy'
import { cn } from '@/lib/utils'

/*
  AS PEÇAS DE TELA DO MODO PRIVACIDADE (prototypes/privacidade.html, seção 2).

  SUBSTITUIR, NÃO BORRAR: o texto real não vai ao DOM (nem em `title`, nem em
  `aria-label`). A máscara herda tamanho e peso do dado; só a cor muda
  (--muted-foreground), para ler como lacuna proposital e não como bug.
*/

const SIG = 'text-muted-foreground tabular-nums'

/*
  Dentro de um formulário que a pessoa revelou ("Mostrar só neste
  formulário"), o que é componente (foto, nome) sai real.
*/
const RevealContext = createContext(false)

/* O modo ligado E este pedaço da tela não foi revelado. */
export function useMasked(): boolean {
  const revealed = useContext(RevealContext)
  return isPrivate() && !revealed
}

/* Foto de obra ou da propriedade com o modo ligado: coberta (decisão 5). */
export function HiddenPhoto({ className }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="Foto oculta"
      className={cn('flex items-center justify-center gap-1.5 bg-muted text-muted-foreground', className)}
    >
      <EyeOff className="size-4 shrink-0" aria-hidden="true" />
    </div>
  )
}

/*
  Pinta um texto que PODE ter saído mascarado de um formatador ("R$ ••••",
  "Cliente K7F"): mascarado, ganha a cor da máscara; real, sai como veio.
*/
export function Sig({ children, className }: { children: string | null | undefined; className?: string }) {
  if (!isMasked(children)) return <>{children}</>
  return <span className={cn(SIG, className)}>{children}</span>
}

/* O nó (texto ou elementos) traz alguma máscara? Para cartão de KPI que recebe
   o valor já montado e precisa saber se ele saiu mascarado. */
export function nodeHasMask(node: ReactNode): boolean {
  if (typeof node === 'string') return isMasked(node)
  if (Array.isArray(node)) return node.some(nodeHasMask)
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeHasMask(node.props.children)
  return false
}

/* A classe de cor da máscara, para quem já tem o próprio elemento. */
export function sigClass(text: string | null | undefined, real?: string): string | undefined {
  return isMasked(text) ? SIG : real
}

/* Nome de cliente, projeto, negociação, fornecedor ou pessoa. */
export function SigName({
  kind,
  id,
  name,
  fallback,
}: {
  kind: NameKind
  id: string | null | undefined
  name: string | null | undefined
  fallback?: ReactNode
}) {
  if (!name) return <>{fallback ?? null}</>
  return <Sig>{privateName(kind, id, name)}</Sig>
}

/*
  Nome com realce de busca: a busca acha pelo nome real, mas com o modo ligado
  o resultado sai mascarado e SEM realce (o realce revelaria o nome).
*/
export function SigHighlight({
  kind,
  id,
  text,
  query,
}: {
  kind: NameKind
  id: string | null | undefined
  text: string | null | undefined
  query: string
}) {
  if (!isPrivate()) return <Highlight text={text} query={query} />
  return <Sig>{privateName(kind, id, text)}</Sig>
}

/* Texto livre sigiloso (observações, briefing): vira uma linha de altura fixa. */
export function SigNote({ children, label = MASK.note }: { children: ReactNode; label?: string }) {
  if (!isPrivate()) return <>{children}</>
  return (
    <div className="flex items-center gap-2 rounded-[calc(var(--radius)-2px)] border border-dashed border-border px-3 py-2 text-[0.8125rem] text-muted-foreground">
      <EyeOff className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
    </div>
  )
}

/* Avatar de cliente: as iniciais somem, entra o ícone de pessoa. */
export function SigInitials({ children, iconClassName }: { children: ReactNode; iconClassName?: string }) {
  if (!isPrivate()) return <>{children}</>
  return <User className={cn('size-4 text-muted-foreground', iconClassName)} aria-hidden="true" />
}

/*
  A CAPA (formulário e mapa): ladrilho com ícone, título, frase e botões, sobre
  fundo --elevated com borda tracejada.
*/
export function PrivacyCover({
  icon: Icon = EyeOff,
  title,
  text,
  actions,
  className,
}: {
  icon?: LucideIcon
  title: string
  text: ReactNode
  actions: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid justify-items-center gap-2 rounded-xl border border-dashed border-border bg-elevated px-5 py-8 text-center',
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-soft">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <h5 className="mt-1 text-base font-semibold">{title}</h5>
      <p className="max-w-96 text-sm text-muted-foreground">{text}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  )
}

/*
  FORMULÁRIO COM O MODO LIGADO (decisão 4): abre com a capa "Mostrar só neste
  formulário". Fechou, voltou a máscara — o "mostrar" é estado deste
  componente, que morre com o formulário. Dentro do formulário revelado o dado
  é real (os formulários usam os formatadores `...Real`).
*/
export function PrivacyFormGate({ children, onCancel }: { children: ReactNode; onCancel?: () => void }) {
  const [shown, setShown] = useState(false)
  if (!isPrivate()) return <>{children}</>
  if (shown) return <RevealContext.Provider value>{children}</RevealContext.Provider>
  return (
    <PrivacyCover
      title="Dados ocultos"
      text="Este formulário mostra os dados reais do cadastro. Mostrar só aqui? Ao fechar, a máscara volta."
      actions={
        <>
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancelar
            </Button>
          ) : null}
          <Button type="button" onClick={() => setShown(true)}>
            <Eye />
            Mostrar só neste formulário
          </Button>
        </>
      }
    />
  )
}
