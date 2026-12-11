import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { FilterEmptyState } from '@/components/shared/filter-bar/FilterEmptyState'
import { useIsMobileFilter } from '@/components/shared/filter-bar/FilterPanel'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { ListFilterBar, type ListFilter } from '@/components/shared/list-filter'
import { cn } from '@/lib/utils'
import { CutCompact, Section, WindowBody } from './parts'

/*
  O FILTRO DAS LISTAS DENTRO DA JANELA — prototypes/janelas-filtro-v2.html,
  PROPOSTA A. A barra é a peça de components/shared/list-filter; aqui moram os
  dois lugares onde ela entra na janela.

  RECORTE (`FilteredCut`: a janela inteira é a lista). Cabeçalho, resumo, barra
  e rodapé ficam PARADOS; só a lista rola, na própria área
  (overscroll-behavior: contain), e a barra ganha a borda de baixo quando a
  lista rolou. O RESUMO ENCOLHE para uma linha ao rolar (> 8px, e só se há o que
  rolar) e volta a crescer com a lista no topo; no celular já nasce compacto. A
  ALTURA DA JANELA FICA TRAVADA enquanto se filtra — medida com a lista inteira
  —, para a barra não pular debaixo do cursor.

  FICHA COM LISTA (`FilteredSection`: Projeto › Tarefas do fluxo etc.). A ficha
  tem outras seções, então o corpo continua rolando inteiro (lista com rolagem
  própria dentro de um corpo que rola prende a roda do mouse). O cabeçalho da
  seção rola; a barra GRUDA no topo do corpo enquanto a seção está à vista —
  também no celular — e ganha a borda quando gruda.

  Só com MAIS DE 5 itens no total; abaixo disso a lista é a Section de sempre.
  O estado é local, por nível da pilha (o host guarda): Voltar devolve filtro,
  ordem e rolagem.
*/

export type RenderList<T> = (shown: T[], highlight: string, noteOf: (item: T) => string | null) => ReactNode

const noNote = () => null

function useLatest<V>(value: V) {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}

function focusSearchIn(root: RefObject<HTMLElement | null>) {
  requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>('[data-list-search]')?.focus())
}

/* ── Recorte ───────────────────────────────────────────────────────────── */

export function FilteredCut<T>({
  filter,
  label,
  searchIn,
  subtitle,
  summary,
  empty,
  aside,
  children,
}: {
  filter: ListFilter<T>
  /* "Negociações" — o rótulo da lista (e da Section, sem filtro) */
  label: string
  searchIn: string
  /* O título da janela (subtítulo da sheet no celular). */
  subtitle: string
  /* O CutSummary do topo. */
  summary: ReactNode
  /* O recorte sem nenhuma linha. */
  empty: ReactNode
  /* A contagem da Section quando a lista não tem barra (padrão: o total). */
  aside?: ReactNode
  children: RenderList<T>
}) {
  if (!filter.items.length) {
    return (
      <WindowBody>
        {summary}
        {empty}
      </WindowBody>
    )
  }
  if (!filter.enabled) {
    return (
      <WindowBody>
        {summary}
        <Section title={label} aside={aside ?? filter.total}>
          {children(filter.items, '', noNote)}
        </Section>
      </WindowBody>
    )
  }
  return (
    <CutWithBar filter={filter} label={label} searchIn={searchIn} subtitle={subtitle} summary={summary}>
      {children}
    </CutWithBar>
  )
}

function CutWithBar<T>({
  filter,
  label,
  searchIn,
  subtitle,
  summary,
  children,
}: {
  filter: ListFilter<T>
  label: string
  searchIn: string
  subtitle: string
  summary: ReactNode
  children: RenderList<T>
}) {
  const mobile = useIsMobileFilter()
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const [compactDesk, setCompactDesk] = useState(false)
  const [measuredFor, setMeasuredFor] = useState<number | null>(null)
  const total = filter.items.length
  /* A primeira passada (e a de quando a lista muda de tamanho) desenha a
     lista INTEIRA para medir a janela; antes de pintar, trava e filtra. */
  const measuring = !mobile && measuredFor !== total
  const compact = mobile || compactDesk
  const latest = useLatest(filter)

  const dialogOf = () => rootRef.current?.closest<HTMLElement>('[data-detail-window]') ?? null

  useLayoutEffect(() => {
    if (!measuring) return
    const dialog = dialogOf()
    if (dialog) {
      dialog.style.height = ''
      dialog.style.height = `${dialog.offsetHeight}px`
    }
    setMeasuredFor(total)
  }, [measuring, total])

  useLayoutEffect(() => {
    if (!mobile) return
    const dialog = dialogOf()
    if (dialog) dialog.style.height = ''
    setMeasuredFor(null)
  }, [mobile])

  const restored = useRef(false)
  const onScroll = () => {
    const el = listRef.current
    if (!el) return
    if (restored.current) latest.current.saveScroll(el.scrollTop)
    setScrolled(el.scrollTop > 0)
    if (mobile) return
    const room = el.scrollHeight - el.clientHeight
    if (el.scrollTop > 8 && room > 48) setCompactDesk(true)
    else if (el.scrollTop <= 0) setCompactDesk(false)
  }

  /* Voltar: a rolagem do nível volta junto com o filtro. */
  const [initialScroll] = useState(() => filter.savedScroll)
  useLayoutEffect(() => {
    if (measuring || restored.current) return
    restored.current = true
    const el = listRef.current
    if (el && initialScroll) el.scrollTop = initialScroll
    onScroll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measuring])

  useEffect(() => {
    const dialog = dialogOf()
    return () => {
      if (dialog) dialog.style.height = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* Filtrar encurta a lista: a borda e o resumo acompanham. */
  useLayoutEffect(() => {
    if (!measuring) onScroll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter.shown.length, measuring])

  const list = measuring ? filter.items : filter.shown

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col">
      <CutCompact.Provider value={compact}>
        <div
          className={cn(
            'shrink-0 px-6 transition-[padding] duration-150 ease-out max-sm:px-4',
            compact ? 'pt-2.5 pb-1.5' : 'pt-5 pb-3',
          )}
        >
          {summary}
        </div>
      </CutCompact.Provider>
      <ListFilterBar
        filter={filter}
        label={label}
        searchIn={searchIn}
        subtitle={subtitle}
        stuck={scrolled}
        className="shrink-0 border-b border-transparent bg-card px-6 pt-1 pb-2 transition-[border-color] duration-150 data-[stuck]:border-border max-sm:px-4 max-sm:pb-1.5"
      />
      <div
        ref={listRef}
        tabIndex={-1}
        aria-label={`Lista de ${label.toLowerCase()}`}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-1.5 pb-5 outline-none max-sm:px-4 max-sm:pt-1 max-sm:pb-4"
      >
        {list.length ? (
          children(list, measuring ? '' : filter.state.q, measuring ? noNote : filter.noteOf)
        ) : (
          <FilterEmptyState
            variant="window"
            withPeriod={false}
            description={filter.description}
            onReset={() => {
              filter.reset()
              focusSearchIn(rootRef)
            }}
          />
        )}
      </div>
    </div>
  )
}

/* ── Ficha com lista ───────────────────────────────────────────────────── */

/* O ancestral que rola (o corpo da janela). */
function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return node
    node = node.parentElement
  }
  return null
}

export function FilteredSection<T>({
  filter,
  label,
  searchIn,
  subtitle,
  aside,
  lead,
  fallback,
  children,
}: {
  filter: ListFilter<T>
  /* "Parcelas geradas", "Tarefas do fluxo" */
  label: string
  /* "tarefa, fase, responsável" */
  searchIn: string
  /* O título da ficha (subtítulo da sheet no celular). */
  subtitle: string
  /* A contagem ao lado do rótulo (padrão: o total). Não muda com o filtro: o
     recorte filtrado é dito na linha de leitura. */
  aside?: ReactNode
  /* O que fica entre a barra e a lista (a barra de recebido do contrato). */
  lead?: ReactNode
  /* Carregando / erro / vazio da própria lista: a Section de sempre. */
  fallback?: ReactNode
  children: RenderList<T>
}) {
  const hasFallback = fallback !== undefined && fallback !== null && fallback !== false
  if (!filter.enabled || hasFallback) {
    return (
      <Section title={label} aside={hasFallback ? aside : (aside ?? filter.total)}>
        {lead}
        {hasFallback ? fallback : children(filter.items, '', noNote)}
      </Section>
    )
  }
  return (
    <SectionWithBar filter={filter} label={label} searchIn={searchIn} subtitle={subtitle} aside={aside} lead={lead}>
      {children}
    </SectionWithBar>
  )
}

function SectionWithBar<T>({
  filter,
  label,
  searchIn,
  subtitle,
  aside,
  lead,
  children,
}: {
  filter: ListFilter<T>
  label: string
  searchIn: string
  subtitle: string
  aside?: ReactNode
  lead?: ReactNode
  children: RenderList<T>
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const latest = useLatest(filter)
  const [initialScroll] = useState(() => filter.savedScroll)

  /* Grudada = o corpo rolou, a seção começou acima do topo e a barra está no
     topo. Voltar devolve a rolagem do corpo. */
  useLayoutEffect(() => {
    const section = sectionRef.current
    const scroller = scrollParentOf(section)
    if (!section || !scroller) return
    if (initialScroll) scroller.scrollTop = initialScroll
    const check = () => {
      latest.current.saveScroll(scroller.scrollTop)
      const top = scroller.getBoundingClientRect().top
      const bar = barRef.current?.firstElementChild as HTMLElement | null
      setStuck(
        scroller.scrollTop > 0 &&
          section.getBoundingClientRect().top < top - 1 &&
          (bar?.getBoundingClientRect().top ?? Infinity) <= top + 1,
      )
    }
    check()
    scroller.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      scroller.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { shown, total } = filter

  return (
    <section ref={sectionRef}>
      <div className="mb-3 flex items-center gap-3">
        <h3 className="m-0 flex-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</h3>
        <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">{aside ?? total}</span>
      </div>
      <div ref={barRef} className="contents">
        <ListFilterBar
          filter={filter}
          label={label}
          searchIn={searchIn}
          subtitle={subtitle}
          stuck={stuck}
          className="sticky top-[-1.25rem] z-[2] -mx-6 mb-1 border-b border-transparent bg-card px-6 py-2 transition-[border-color] duration-150 data-[stuck]:border-border max-sm:top-[-1rem] max-sm:-mx-4 max-sm:px-4 max-sm:pb-1.5"
        />
      </div>
      {lead}
      {shown.length ? (
        children(shown, filter.state.q, filter.noteOf)
      ) : (
        <FilterEmptyState
          variant="window"
          withPeriod={false}
          description={filter.description}
          onReset={() => {
            filter.reset()
            focusSearchIn(sectionRef)
          }}
        />
      )}
    </section>
  )
}

/*
  A linha de apoio da linha ("Anteprojeto · 46% · Rafael Antunes") com o
  trecho achado marcado em CADA pedaço, como o `hl()` do protótipo. `{ plain }`
  entra sem marca (números, datas).
*/
export function joinHighlighted(
  parts: (string | null | undefined | false | { plain: ReactNode })[],
  highlight: string,
): ReactNode {
  const kept = parts.filter(
    (part): part is string | { plain: ReactNode } => part !== null && part !== undefined && part !== false && part !== '',
  )
  return kept.map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? ' · ' : null}
      {typeof part === 'string' ? <Highlight text={part} query={highlight} /> : part.plain}
    </Fragment>
  ))
}
