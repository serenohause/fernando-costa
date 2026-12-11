import { createContext, useContext, useEffect, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { ChevronRight, CircleAlert, Info, RotateCw, User, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Meter } from '@/components/ui/meter'
import { InfoTip, TipLabel, type InfoTipProps } from '@/components/shared/info-tip'
import { isMasked } from '@/lib/privacy'
import { cn } from '@/lib/utils'

/* Modo privacidade: valor mascarado ("R$ ••••") ganha a cor da máscara. */
const maskTone = (value: ReactNode) => (typeof value === 'string' && isMasked(value) ? 'text-muted-foreground' : null)
import { FICHA_ATTR, useOpenDetail } from './context'
import { refKey, type DetailRef } from './refs'
import type { DetailRenderer } from './types'

/*
  AS PEÇAS DE UM NÍVEL DA JANELA — prototypes/janelas.html, classes .wh, .wb,
  .wf, .sec, .fields, .erow, .fin, .cut-sum, .tl, .note-box, .sk, .werr.

  Cada classe do protótipo virou utilitário do Tailwind com os mesmos valores
  (rem por rem). Os dois cortes são os dele: < 48rem (`max-md:`) e < 40rem
  (`max-sm:`, o celular em tela cheia).
*/

/* O tipo do nível que está na tela — o host fornece, as peças leem. */
export const LevelMeta = createContext<DetailRenderer | null>(null)

function useMeta(): DetailRenderer {
  const meta = useContext(LevelMeta)
  if (!meta) throw new Error('Peça da janela fora de um nível.')
  return meta
}

export const TITLE_ID = 'detail-window-title'

/*
  O título recebe o foco quando o conteúdo chega. Enquanto a ficha carrega, o
  foco está no título do esqueleto; quando ele sai da tela, o Radix devolve o
  foco à própria janela (FocusScope). Este efeito o leva de volta ao título —
  sem roubar o foco de quem já está num link ou botão da janela.
*/
function useTitleFocusOnArrival() {
  useEffect(() => {
    const active = document.activeElement
    if (active === document.body || (active instanceof HTMLElement && active.hasAttribute('data-detail-window'))) {
      document.getElementById(TITLE_ID)?.focus({ preventScroll: true })
    }
  }, [])
}

/* ── Cabeçalho, corpo, rodapé ──────────────────────────────────────────── */

/* Tipo · título · crachás. `metaFirst` põe os crachás ACIMA do título (ficha
   da tarefa no protótipo). */
export function WindowHeader({
  title,
  meta,
  metaFirst = false,
}: {
  title: ReactNode
  meta?: ReactNode
  metaFirst?: boolean
}) {
  const { word, icon: Icon } = useMeta()
  useTitleFocusOnArrival()
  return (
    <header className="shrink-0 border-b px-6 pt-5 pb-4 pr-14 max-sm:pt-4 max-sm:pr-[3.25rem] max-sm:pb-3.5 max-sm:pl-4">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="size-3.5" aria-hidden="true" />
        {word}
      </p>
      {metaFirst && meta ? <MetaRow className="mt-0 mb-2">{meta}</MetaRow> : null}
      <DialogPrimitive.Title
        id={TITLE_ID}
        tabIndex={-1}
        className="m-0 text-[1.375rem] leading-[1.3] font-semibold tracking-[-0.015em] [overflow-wrap:anywhere] outline-none focus-visible:underline focus-visible:decoration-faint focus-visible:underline-offset-4 max-sm:text-[1.1875rem]"
      >
        {title}
      </DialogPrimitive.Title>
      {!metaFirst && meta ? <MetaRow>{meta}</MetaRow> : null}
    </header>
  )
}

function MetaRow({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-soft',
        '[&>span]:inline-flex [&>span]:min-w-0 [&>span]:items-center [&>span]:gap-1.5 [&_svg]:size-3.5 [&_svg]:text-faint',
        className,
      )}
    >
      {children}
    </div>
  )
}

/* Um item da linha de crachás com ícone: `<MetaItem icon={User}>…</MetaItem>`. */
export function MetaItem({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span>
      <Icon aria-hidden="true" />
      {children}
    </span>
  )
}

/* "Fase: Anteprojeto", "Pessoa física". */
export function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border px-2 py-px text-xs font-medium text-soft">
      {children}
    </span>
  )
}

export function MutedText({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>
}

export function WindowBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-6 pt-5 pb-6 max-sm:px-4 max-sm:pt-4',
        className,
      )}
    >
      {children}
    </div>
  )
}

/* Ações no rodapé, à direita; no celular cada botão estica. */
export function WindowFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-card px-6 py-3 max-sm:px-4 max-sm:pt-2.5 max-sm:pb-[calc(0.625rem+env(safe-area-inset-bottom))] max-sm:[&>*]:flex-[1_1_auto]">
      {children}
    </footer>
  )
}

/* O botão do rodapé: o Button do app no tamanho do protótipo (h-9 também no
   celular; o `h-11` do Button padrão é o de formulário). */
export function FooterButton({
  primary = false,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { primary?: boolean }) {
  return (
    <Button
      variant={primary ? 'default' : 'outline'}
      className={cn('h-9 md:h-9', !primary && 'bg-card', className)}
      {...props}
    />
  )
}

/*
  A AÇÃO DESTRUTIVA DO RODAPÉ ("Excluir tarefa" no protótipo, `.wf__start` +
  `.btn--danger.btn--sm`): pequena, sem fundo, na tinta crítica, encostada à
  ESQUERDA do rodapé — longe das ações de todo dia. No celular ocupa a linha
  inteira, centralizada.
*/
export function FooterDangerButton({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <span className="mr-auto flex gap-1 max-sm:mr-0 max-sm:flex-[1_1_100%] max-sm:justify-center">
      <button
        type="button"
        className={cn(
          'inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-3 text-[0.8125rem] font-medium text-status-crit-ink transition-colors hover:bg-status-crit-surface disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
          className,
        )}
        {...props}
      />
    </span>
  )
}

/* ── Seção e campos ────────────────────────────────────────────────────── */

export function Section({
  title,
  aside,
  dica,
  children,
}: {
  title: string
  aside?: ReactNode
  /* A dica "i" do título da seção (prototypes/dicas.html): 13px, texto de 12px. */
  dica?: InfoTipProps['dica']
  children: ReactNode
}) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <h3 className="m-0 flex-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {dica ? (
            <TipLabel dica={dica} size="sm">
              {title}
            </TipLabel>
          ) : (
            title
          )}
        </h3>
        {aside !== undefined && aside !== null && aside !== '' ? (
          <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">{aside}</span>
        ) : null}
      </div>
      {children}
    </section>
  )
}

export function Fields({ cols = 3, children }: { cols?: 2 | 3; children: ReactNode }) {
  return (
    <dl
      className={cn(
        'm-0 grid gap-x-5 gap-y-4 max-md:grid-cols-2 max-sm:gap-x-4 max-sm:gap-y-3.5',
        cols === 3 ? 'grid-cols-3' : 'grid-cols-2',
      )}
    >
      {children}
    </dl>
  )
}

/* Rótulo pequeno em cima, valor embaixo; vazio vira "—" apagado. `wide` ocupa a
   linha; `wideMobile` só no celular. */
export function Field({
  label,
  children,
  wide = false,
  wideMobile = false,
}: {
  label: string
  children?: ReactNode
  wide?: boolean
  wideMobile?: boolean
}) {
  const empty = children === null || children === undefined || children === '' || children === false
  return (
    <div className={cn('min-w-0', wide && 'col-span-full', wideMobile && 'max-sm:col-span-full')}>
      <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
      <dd className="m-0 flex min-h-6 flex-wrap items-center gap-1.5 text-sm [overflow-wrap:anywhere] [&_small]:text-xs [&_small]:text-muted-foreground">
        {empty ? <span className="text-faint">—</span> : children}
      </dd>
    </div>
  )
}

/* O valor em destaque de um campo ("R$ 4.500"). */
export function Money({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <strong className={cn('font-semibold whitespace-nowrap tabular-nums', large && 'text-base', maskTone(children))}>
      {children}
    </strong>
  )
}

/* A NOTA DA ORDENAÇÃO na linha de apoio (prototypes/janelas-filtro-v2.html,
   `.sortkey`): ordenar por algo que a linha não mostra faz a linha mostrar
   ("parada há 12 dias"). Vem depois de um " · ". */
export function SortNote({ note }: { note: string | null | undefined }) {
  if (!note) return null
  return (
    <>
      {' · '}
      <span className="font-medium text-soft">{note}</span>
    </>
  )
}

export function LateText({ children }: { children: ReactNode }) {
  return <span className="font-medium text-rose-600 dark:text-rose-400">{children}</span>
}

export function NoteBox({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 flex gap-2 rounded-md border bg-elevated px-3.5 py-3 text-sm text-soft">
      <Info className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function EmptyLine({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="m-0 flex items-center gap-2 py-1 text-sm text-muted-foreground">
      {Icon ? <Icon className="size-4 text-faint" aria-hidden="true" /> : null}
      {children}
    </p>
  )
}

export function DescText({ children }: { children: ReactNode }) {
  return <p className="m-0 text-sm whitespace-pre-line text-soft">{children}</p>
}

/* ── Progresso e pessoas ───────────────────────────────────────────────── */

/* O medidor único (components/ui/meter): fino de 4px nas fichas, 6px ao lado
   do percentual grande (ProgressLine) — `.meter` / `.meter--6` de
   prototypes/graficos.html. */
export function ProgressBar({ percent, thin = false, label }: { percent: number; thin?: boolean; label?: string }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  return <Meter value={value} size={thin ? 4 : 6} label={label ?? `${value}% concluído`} />
}

export function ProgressLine({ percent, note }: { percent: number; note?: ReactNode }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <>
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <ProgressBar percent={value} />
        </div>
        <strong className="text-xl tabular-nums">{value}%</strong>
      </div>
      {note ? <p className="mt-2 mb-0 text-[0.8125rem] text-soft [&_b]:font-semibold">{note}</p> : null}
    </>
  )
}

/* As iniciais do avatar, pela regra do protótipo (`initials`): até duas
   palavras com mais de duas letras ("de", "da" ficam de fora). */
export function initialsOf(name: string): string {
  return name
    .split(' ')
    .filter((w) => w.length > 2 || w === name)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

export function People({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">{children}</div>
}

export function Person({ initials, name, role }: { initials: string; name: ReactNode; role: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[0.6875rem] font-semibold text-soft">
        {/* Sem iniciais (modo privacidade, pessoa de cliente): ícone de pessoa. */}
        {initials || <User className="size-4 text-muted-foreground" aria-hidden="true" />}
      </span>
      <span className="min-w-0 text-sm leading-[1.3]">
        {name}
        <small className="block text-xs text-muted-foreground">{role}</small>
      </span>
    </div>
  )
}

/* ── Linha de entidade ─────────────────────────────────────────────────── */

/*
  Tudo que abre outra ficha. A linha inteira é o alvo (botão esticado por
  baixo), e os links de entidade DENTRO dela ficam por cima e abrem a ficha
  deles. Chevron sempre visível; hover com fundo e borda.
*/
export function EntityList({ card = false, children }: { card?: boolean; children: ReactNode }) {
  return (
    <ul className={cn('m-0 flex list-none flex-col p-0', card && 'gap-2')} data-card={card || undefined}>
      {children}
    </ul>
  )
}

export function EntityRow({
  to,
  label,
  lead,
  side,
  card = false,
  first = false,
  hasBadge = false,
  hasDate = false,
}: {
  to: DetailRef
  label: string
  lead: ReactNode
  side?: ReactNode
  card?: boolean
  /* Primeira linha da lista simples: sem o fio de cima. */
  first?: boolean
  /* No celular o crachá desce para baixo do texto. */
  hasBadge?: boolean
  hasDate?: boolean
}) {
  const openDetail = useOpenDetail()
  return (
    <li>
      <div
        className={cn(
          'group relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-md border border-transparent py-2.5 pr-2.5 pl-3 transition-colors cursor-pointer',
          'hover:rounded-md hover:border-faint hover:bg-elevated',
          '[&:has(>button[data-hit]:focus-visible)]:ring-2 [&:has(>button[data-hit]:focus-visible)]:ring-ring [&:has(>button[data-hit]:focus-visible)]:ring-offset-2 [&:has(>button[data-hit]:focus-visible)]:ring-offset-background',
          card && 'border-border',
          !card && !first && 'rounded-t-none border-t-border',
          hasBadge && 'max-sm:grid-cols-[minmax(0,1fr)_auto]',
        )}
      >
        {lead}
        <span
          className={cn(
            'flex flex-col items-end gap-0.5 text-right text-sm/[1.5] font-semibold whitespace-nowrap tabular-nums [&_[data-badge]]:font-semibold',
            hasBadge &&
              'max-sm:col-start-1 max-sm:row-start-2 max-sm:-mt-1 max-sm:flex-row max-sm:items-center max-sm:justify-start max-sm:gap-2',
            hasBadge && (hasDate ? 'max-sm:pl-[3.25rem]' : 'max-sm:pl-11'),
          )}
        >
          {side}
        </span>
        <ChevronRight
          className={cn(
            'size-4 text-faint group-hover:text-foreground',
            hasBadge && 'max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1',
          )}
          aria-hidden="true"
        />
        <button
          type="button"
          data-hit=""
          {...{ [FICHA_ATTR]: refKey(to) }}
          aria-label={label}
          onClick={() => openDetail(to)}
          className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none"
        />
      </div>
    </li>
  )
}

/* Ícone em quadrado cinza + título + linha de apoio. */
export function IconLead({ icon: Icon, title, meta }: { icon: LucideIcon; title: ReactNode; meta: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-soft">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <LeadText title={title} meta={meta} />
    </span>
  )
}

/* Data (dd/mm + dia da semana) + título + linha de apoio. */
export function DateLead({ day, weekday, title, meta }: { day: string; weekday: string; title: ReactNode; meta: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="w-12 shrink-0 text-[0.8125rem] tabular-nums text-soft max-sm:w-10">
        {day}
        <small className="block text-[0.6875rem] text-muted-foreground">{weekday}</small>
      </span>
      <LeadText title={title} meta={meta} />
    </span>
  )
}

function LeadText({ title, meta }: { title: ReactNode; meta: ReactNode }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm/[1.5] font-medium [&_button]:relative [&_button]:z-[1]">{title}</span>
      <span className="block truncate text-xs/[1.5] text-muted-foreground">{meta}</span>
    </span>
  )
}

/* ── Recorte ───────────────────────────────────────────────────────────── */

/*
  O RESUMO ENCOLHE (prototypes/janelas-filtro-v2.html, `.wcut.is-compact`): no
  recorte com filtro, ao rolar a lista os números grandes viram uma linha só
  ("Valor em negociação R$ 1.302.000 · Quantidade 12 negociações"); no celular
  já nascem assim. Quem decide é o FilteredCut, pelo contexto.
*/
export const CutCompact = createContext(false)

export function CutSummary({ children }: { children: ReactNode }) {
  const compact = useContext(CutCompact)
  return (
    <div className={cn('flex flex-wrap', compact ? 'items-baseline gap-x-5 gap-y-1' : 'items-end gap-x-8 gap-y-2')}>
      {children}
    </div>
  )
}

export function CutNumber({
  label,
  value,
  small = false,
  dica,
  dicaLabel,
}: {
  label: ReactNode
  value: ReactNode
  small?: boolean
  /* A dica "i" depois do rótulo do número (prototypes/dicas.html). */
  dica?: InfoTipProps['dica']
  /* O "Sobre: …" quando o rótulo não é texto (ex.: "Em atraso" com ícone). */
  dicaLabel?: string
}) {
  const compact = useContext(CutCompact)
  return (
    <div className={cn('flex', compact ? 'flex-row items-baseline gap-1.5' : 'flex-col gap-0.5')}>
      <span
        className={cn(
          'inline-flex items-center gap-1.5 text-muted-foreground transition-[font-size] duration-150 ease-out',
          compact ? 'text-xs' : 'text-[0.8125rem]',
        )}
      >
        {!dica ? (
          label
        ) : typeof label === 'string' ? (
          <TipLabel dica={dica} label={dicaLabel}>
            {label}
          </TipLabel>
        ) : (
          <>
            {label}
            <InfoTip dica={dica} label={dicaLabel} />
          </>
        )}
      </span>
      <strong
        className={cn(
          'font-bold whitespace-nowrap tabular-nums transition-[font-size] duration-150 ease-out',
          compact
            ? 'text-base tracking-[-0.01em]'
            : cn('tracking-[-0.02em] max-sm:text-2xl', small ? 'text-xl' : 'text-[1.75rem]'),
          'leading-[1.15]',
          maskTone(value),
        )}
      >
        {value}
      </strong>
    </div>
  )
}

/* "Em atraso" com o ícone, na tinta crítica dos painéis. */
export function CritInline({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-status-crit-ink">
      <CircleAlert className="size-[0.8125rem]" aria-hidden="true" />
      {children}
    </span>
  )
}

/* ── Resumo financeiro do projeto: portas para recortes ────────────────── */

export function FinDoors({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-3 gap-2.5 max-sm:grid-cols-1">{children}</div>
}

export function FinDoor({
  to,
  label,
  value,
  sub,
  crit = false,
  ariaLabel,
}: {
  to: DetailRef
  label: string
  value: string
  sub: string
  crit?: boolean
  ariaLabel: string
}) {
  const openDetail = useOpenDetail()
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={ariaLabel}
      onClick={() => openDetail(to)}
      className={cn(
        'group relative flex cursor-pointer flex-col gap-0.5 rounded-[calc(var(--radius)+2px)] border bg-card py-3 pr-8 pl-3.5 text-left transition-colors hover:border-faint hover:bg-elevated',
        crit && 'border-status-crit-border',
      )}
    >
      <span
        className={cn(
          'flex items-center gap-1 text-[0.8125rem] text-muted-foreground',
          crit && 'font-medium text-status-crit-ink',
        )}
      >
        {crit ? <CircleAlert className="size-[0.8125rem]" aria-hidden="true" /> : null}
        {label}
      </span>
      <span className={cn('text-lg font-bold tracking-[-0.01em] whitespace-nowrap tabular-nums', maskTone(value))}>
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
      <ChevronRight
        className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-faint group-hover:text-foreground"
        aria-hidden="true"
      />
    </button>
  )
}

/* ── Linha do tempo (histórico de cobrança) ────────────────────────────── */

export function Timeline({ children }: { children: ReactNode }) {
  return <ol className="m-0 list-none p-0">{children}</ol>
}

export function TimelineStep({
  icon: Icon,
  tone = 'neutral',
  title,
  sub,
  when,
}: {
  icon: LucideIcon
  tone?: 'neutral' | 'ok' | 'crit'
  title: ReactNode
  sub?: ReactNode
  when: ReactNode
}) {
  return (
    <li className="relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2.5 pb-3.5 text-sm last:pb-0 before:absolute before:top-6 before:bottom-0 before:left-3 before:w-px before:bg-border last:before:hidden">
      <span
        className={cn(
          'flex size-6 items-center justify-center rounded-full border bg-card text-soft',
          tone === 'ok' &&
            'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400',
          tone === 'crit' &&
            'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400',
        )}
      >
        <Icon className="size-3" aria-hidden="true" />
      </span>
      <span>
        {title}
        {sub ? <small className="block text-xs text-muted-foreground">{sub}</small> : null}
      </span>
      <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">{when}</span>
    </li>
  )
}

/* ── Carregando e erro, dentro da janela ───────────────────────────────── */

function Sk({ className }: { className?: string }) {
  return <span className={cn('block animate-[pulse_1.6s_ease-in-out_infinite] rounded-md bg-muted', className)} />
}

export function WindowLoading() {
  const { word, icon: Icon, noun } = useMeta()
  return (
    <>
      <header className="shrink-0 border-b px-6 pt-5 pb-4 pr-14 max-sm:pt-4 max-sm:pr-[3.25rem] max-sm:pb-3.5 max-sm:pl-4">
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Icon className="size-3.5" aria-hidden="true" />
          {word}
        </p>
        <DialogPrimitive.Title id={TITLE_ID} tabIndex={-1} className="m-0 outline-none">
          <span className="sr-only">Carregando {noun.replace(/^(o|a) /, '')}…</span>
          <Sk className="h-7 w-3/5" />
        </DialogPrimitive.Title>
        <div className="mt-2.5 flex gap-3" aria-hidden="true">
          <Sk className="h-5 w-24" />
          <Sk className="h-5 w-40" />
        </div>
      </header>
      <WindowBody>
        <div aria-busy="true" aria-hidden="true" className="contents">
          {[0, 1, 2].map((group) => (
            <div key={group}>
              <Sk className="mb-3.5 h-3 w-28" />
              <div className="grid grid-cols-3 gap-4">
                {[0, 1, 2].map((cell) => (
                  <div key={cell}>
                    <Sk className="mb-2 h-2.5 w-3/5" />
                    <Sk className="h-4 w-[85%]" />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Sk className="h-[3.25rem]" />
          <Sk className="h-[3.25rem]" />
        </div>
      </WindowBody>
    </>
  )
}

export function WindowError({ onRetry }: { onRetry: () => void }) {
  const { word, icon: Icon, noun } = useMeta()
  useTitleFocusOnArrival()
  const message = `Não foi possível carregar ${noun}`
  return (
    <>
      <header className="shrink-0 border-b px-6 pt-5 pb-4 pr-14 max-sm:pt-4 max-sm:pr-[3.25rem] max-sm:pb-3.5 max-sm:pl-4">
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Icon className="size-3.5" aria-hidden="true" />
          {word}
        </p>
        <DialogPrimitive.Title
          id={TITLE_ID}
          tabIndex={-1}
          className="m-0 text-[1.375rem] leading-[1.3] font-semibold tracking-[-0.015em] outline-none max-sm:text-[1.1875rem]"
        >
          {message}
        </DialogPrimitive.Title>
      </header>
      <div role="alert" className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <span className="mb-4 flex size-12 items-center justify-center rounded-full border border-status-crit-border bg-status-crit-surface text-status-crit-ink">
          <CircleAlert className="size-[1.375rem]" aria-hidden="true" />
        </span>
        <h3 className="m-0 text-base font-semibold">{message}</h3>
        <p className="mt-1.5 mb-5 max-w-[26rem] text-sm text-muted-foreground">
          A ficha não pôde ser lida agora. Verifique a conexão e tente de novo; se continuar, o erro fica registrado
          para o suporte.
        </p>
        <FooterButton onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Tentar de novo
        </FooterButton>
      </div>
    </>
  )
}

/*
  Os três estados de uma ficha numa linha só: `query` carregando → esqueleto;
  falhou → erro com "Tentar de novo"; senão desenha. `data` nulo depois de
  carregar (a entidade não existe ou a RLS não a mostra) é tratado como erro —
  o protótipo não desenha "não encontrado", e a frase de erro cobre o caso.
*/
export function WindowQuery<T>({
  query,
  children,
}: {
  query: { isLoading: boolean; isError: boolean; data: T | null | undefined; refetch: () => unknown }
  children: (data: T) => ReactNode
}) {
  if (query.isLoading) return <WindowLoading />
  if (query.isError || query.data === null || query.data === undefined) {
    return <WindowError onRetry={() => void query.refetch()} />
  }
  return <>{children(query.data)}</>
}
