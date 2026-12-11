import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  customSummary,
  daysInMonth,
  formatBr,
  iso,
  maskBr,
  MES_LONGO,
  parseBr,
  periodLabel,
  periodLong,
  pickDay,
  presetKeyOf,
  presetList,
  presetMeta,
  presetToPeriod,
  stepMonth,
  toCustom,
  weekdayOf,
  type Period,
  type PresetKey,
  type PresetOptions,
} from '@/lib/period'
import { FilterPanel, PanelCaption } from './FilterPanel'

/*
  O BOTÃO DE RECORTE — o elemento de assinatura do protótipo:
  ‹ [calendário  Este mês  ▾] ›.

  Uma peça só diz qual pedaço do tempo a tela mostra, em português de gente, e
  deixa andar mês a mês sem abrir nada: as setas só existem quando o recorte é
  um MÊS (e substituem o antigo MonthYearFilter). Os presets e a ordem deles são
  os aprovados (src/lib/period.ts); "Personalizado" abre a coluna De/Até com o
  calendário, sem fechar o painel.

  Escolher um preset aplica e fecha; no Personalizado cada dia escolhido já
  aplica (o padrão é aplicar imediato), e "Pronto" só fecha.

  `header`: um seletor no TOPO do painel, acima da legenda — a peça é genérica
  e quem chama diz o que vai ali. No financeiro é "Vencimento | Pagamento"
  (`DateBasisSwitch`), que troca a data que o período recorta; a legenda logo
  abaixo ("Período por vencimento") acompanha pelo `dateBy`.
*/
export function PeriodPicker({
  value,
  onChange,
  options,
  dateBy,
  today,
  dataTour,
  maxMonth,
  header,
}: {
  value: Period
  onChange: (next: Period) => void
  options: PresetOptions
  /* "por vencimento", "por prazo", "por assinatura (ou criação)" */
  dateBy: string
  today: string
  dataTour?: string
  /* Até onde a seta › anda (painéis: o mês de hoje — não há resultado de mês
     futuro). Sem isto, as setas andam livres, como em telas de vencimento. */
  maxMonth?: { y: number; m: number }
  /* O seletor do topo do painel (ver o cabeçalho). */
  header?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [cal, setCal] = useState(() => calendarStart(value, today))
  const panelId = useId()
  const anchorRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const checkedRef = useRef<HTMLButtonElement>(null)
  const deRef = useRef<HTMLInputElement>(null)

  const isMonth = value.k === 'month'

  const openPanel = (next: boolean) => {
    if (next) setCal(calendarStart(value, today))
    setOpen(next)
  }

  const atMax =
    value.k === 'month' && maxMonth != null && value.y * 12 + value.m >= maxMonth.y * 12 + maxMonth.m

  const step = (dir: -1 | 1) => {
    if (value.k !== 'month') return
    if (dir > 0 && atMax) return
    onChange(stepMonth(value, dir))
  }

  const choose = (key: PresetKey) => {
    if (key === 'custom') {
      const custom = toCustom(value, today)
      onChange(custom)
      setCal(calendarStart(custom, today))
      requestAnimationFrame(() => deRef.current?.focus())
      return
    }
    onChange(presetToPeriod(key, today))
    setOpen(false)
  }

  const stepButton = (dir: -1 | 1) => {
    const label = dir < 0 ? 'Mês anterior' : 'Próximo mês'
    const Icon = dir < 0 ? ChevronLeft : ChevronRight
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => step(dir)}
        disabled={dir > 0 && atMax}
        className={cn(
          'inline-flex w-[2.125rem] shrink-0 items-center justify-center bg-transparent text-soft hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
          dir < 0
            ? 'rounded-l-[calc(var(--radius)-3px)] border-r border-input'
            : 'rounded-r-[calc(var(--radius)-3px)] border-l border-input',
        )}
      >
        <Icon className="h-4 w-4" />
      </button>
    )
  }

  return (
    <div className="min-w-0" data-tour={dataTour}>
      <div
        ref={anchorRef}
        className={cn(
          'inline-flex h-9 items-stretch rounded-md border bg-card max-sm:flex max-sm:h-10 max-sm:w-full',
          open ? 'border-ring' : 'border-input',
        )}
      >
        {isMonth ? stepButton(-1) : null}
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={`Período ${dateBy}: ${periodLong(value, today)}`}
          title={`Período ${dateBy}`}
          onClick={() => openPanel(!open)}
          className={cn(
            'inline-flex min-w-0 cursor-pointer items-center gap-2 bg-transparent px-3 text-sm font-medium whitespace-nowrap text-foreground hover:bg-accent max-sm:flex-1 max-sm:justify-center max-sm:px-1.5',
            isMonth ? 'rounded-none' : 'rounded-[calc(var(--radius)-3px)]',
          )}
        >
          <Calendar className="h-4 w-4 text-faint max-sm:hidden" />
          <span className="overflow-hidden text-ellipsis tabular-nums">{periodLabel(value, today)}</span>
          <ChevronDown className="-ml-0.5 h-3.5 w-3.5 text-faint" />
        </button>
        {isMonth ? stepButton(1) : null}
      </div>

      <FilterPanel
        id={panelId}
        open={open}
        onOpenChange={openPanel}
        anchorRef={anchorRef}
        triggerRef={triggerRef}
        title="Período"
        subtitle={dateBy.charAt(0).toUpperCase() + dateBy.slice(1)}
        ariaLabel="Período"
        initialFocus={checkedRef}
        className="flex items-stretch max-sm:flex-col"
      >
        {(mobile) => (
          <>
            <div className="min-w-0">
              {header ? (
                <div className="px-3 pt-3 pb-0.5 max-sm:px-4 max-sm:pt-2 max-sm:pb-1">{header}</div>
              ) : null}
              <PanelCaption mobile={mobile}>Período {dateBy}</PanelCaption>
              {value.k === 'month' && !presetKeyOf(value, today) ? (
                <p className="m-0 px-3 pb-1.5 text-xs text-muted-foreground">
                  Recorte atual: {MES_LONGO[value.m - 1]} {value.y}, pelas setas.
                </p>
              ) : null}
              <PresetList
                value={value}
                options={options}
                today={today}
                mobile={mobile}
                checkedRef={checkedRef}
                onChoose={choose}
              />
            </div>
            {value.k === 'custom' ? (
              <CustomRange
                value={value}
                today={today}
                cal={cal}
                setCal={setCal}
                deRef={deRef}
                mobile={mobile}
                onChange={onChange}
                onDone={() => setOpen(false)}
              />
            ) : null}
          </>
        )}
      </FilterPanel>
    </div>
  )
}

function calendarStart(p: Period, today: string) {
  const base = p.k === 'custom' && p.from ? (p.to ?? p.from) : today
  const [y, m] = base.split('-').map(Number)
  return { y, m }
}

/* Lista de presets como radiogroup: setas, Home e End andam; Enter/Espaço
   escolhe (protótipo, "setas na lista de presets"). */
function PresetList({
  value,
  options,
  today,
  mobile,
  checkedRef,
  onChoose,
}: {
  value: Period
  options: PresetOptions
  today: string
  mobile: boolean
  checkedRef: React.RefObject<HTMLButtonElement | null>
  onChoose: (key: PresetKey) => void
}) {
  const list = presetList(options)
  const current = presetKeyOf(value, today)
  const focusIndex = Math.max(
    0,
    list.findIndex((p) => p.key === current),
  )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    )
    let i = buttons.indexOf(event.target as HTMLButtonElement)
    if (i < 0) return
    event.preventDefault()
    if (event.key === 'ArrowDown') i = (i + 1) % buttons.length
    if (event.key === 'ArrowUp') i = (i - 1 + buttons.length) % buttons.length
    if (event.key === 'Home') i = 0
    if (event.key === 'End') i = buttons.length - 1
    buttons.forEach((b) => (b.tabIndex = -1))
    buttons[i].tabIndex = 0
    buttons[i].focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label="Período"
      onKeyDown={onKeyDown}
      className="w-62 px-1 pb-1.5 max-sm:grid max-sm:w-auto max-sm:grid-cols-2 max-sm:gap-1.5 max-sm:px-4 max-sm:pt-2 max-sm:pb-3"
    >
      {list.map((preset, index) => {
        const on = preset.key === current
        const meta = presetMeta(preset.key, today)
        return (
          <div key={preset.key} className="contents">
            {preset.separatorBefore && !mobile ? <hr className="mx-2 my-1 border-0 border-t border-border" /> : null}
            <button
              ref={index === focusIndex ? checkedRef : undefined}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => onChoose(preset.key)}
              className={cn(
                'flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 py-[0.4375rem] text-left text-sm whitespace-nowrap text-foreground hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                'max-sm:min-h-11 max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:gap-0 max-sm:rounded-lg max-sm:border max-sm:border-border max-sm:px-3 max-sm:py-2 max-sm:text-[0.9375rem] max-sm:leading-tight',
                on && 'font-semibold max-sm:border-primary max-sm:shadow-[inset_0_0_0_1px_hsl(var(--primary))]',
              )}
            >
              <span className="inline-flex h-4 w-4 max-sm:hidden">{on ? <Check className="h-4 w-4" /> : null}</span>
              {preset.label}
              {meta ? (
                <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums max-sm:ml-0 max-sm:text-[0.6875rem]">
                  {meta}
                </span>
              ) : null}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function CustomRange({
  value,
  today,
  cal,
  setCal,
  deRef,
  mobile,
  onChange,
  onDone,
}: {
  value: Extract<Period, { k: 'custom' }>
  today: string
  cal: { y: number; m: number }
  setCal: (cal: { y: number; m: number }) => void
  deRef: React.RefObject<HTMLInputElement | null>
  mobile: boolean
  onChange: (next: Period) => void
  onDone: () => void
}) {
  return (
    <div className="flex w-74 flex-col border-l border-border max-sm:w-auto max-sm:border-t max-sm:border-l-0 max-sm:pt-3">
      <PanelCaption mobile={mobile}>Personalizado</PanelCaption>
      <div className="grid grid-cols-2 gap-2 px-3 pb-2">
        <DateField
          label="De"
          inputRef={deRef}
          iso={value.from}
          onValid={(d) => {
            const to = value.to
            onChange(to && to < d ? { k: 'custom', from: to, to: d } : { k: 'custom', from: d, to })
            const [y, m] = d.split('-').map(Number)
            setCal({ y, m })
          }}
        />
        <DateField
          label="Até"
          iso={value.to}
          onValid={(d) => {
            const from = value.from
            onChange(from && d < from ? { k: 'custom', from: d, to: from } : { k: 'custom', from, to: d })
            const [y, m] = d.split('-').map(Number)
            setCal({ y, m })
          }}
        />
      </div>
      <MonthCalendar value={value} today={today} cal={cal} setCal={setCal} onPick={(d) => onChange(pickDay(value, d))} />
      <div className="sticky bottom-0 mt-auto flex items-center justify-between gap-2 border-t border-border bg-popover px-3 py-2.5 max-sm:px-4 max-sm:py-3 sm:static">
        <span className="text-xs text-muted-foreground tabular-nums">{customSummary(value)}</span>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-[0.8125rem] font-medium text-primary-foreground shadow-lg shadow-slate-900/20 hover:bg-primary/90 max-sm:h-11 max-sm:flex-1"
        >
          Pronto
        </button>
      </div>
    </div>
  )
}

/* Campo dd/mm/aaaa com máscara. Só aplica quando a data é inteira e existe;
   data impossível acende a borda (aria-invalid). */
function DateField({
  label,
  iso: valueIso,
  onValid,
  inputRef,
}: {
  label: string
  iso: string | null
  onValid: (iso: string) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
}) {
  const shown = valueIso ? formatBr(valueIso) : ''
  const [text, setText] = useState(shown)
  const [lastIso, setLastIso] = useState(valueIso)
  if (valueIso !== lastIso) {
    setLastIso(valueIso)
    setText(shown)
  }
  const invalid = text.length === 10 && !parseBr(text)

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[0.6875rem] font-semibold tracking-wider text-soft uppercase">{label}</span>
      <input
        ref={inputRef}
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        value={text}
        aria-invalid={invalid}
        onChange={(event) => {
          const masked = maskBr(event.target.value)
          setText(masked)
          const parsed = parseBr(masked)
          if (parsed) onValid(parsed)
        }}
        className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm text-foreground tabular-nums focus-visible:border-ring focus-visible:shadow-[0_0_0_1px_hsl(var(--ring))] focus-visible:outline-hidden aria-invalid:border-rose-600 max-sm:h-11 max-sm:text-base"
      />
    </label>
  )
}

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

function MonthCalendar({
  value,
  today,
  cal,
  setCal,
  onPick,
}: {
  value: Extract<Period, { k: 'custom' }>
  today: string
  cal: { y: number; m: number }
  setCal: (cal: { y: number; m: number }) => void
  onPick: (day: string) => void
}) {
  const { y, m } = cal
  const first = weekdayOf(y, m, 1)
  const total = daysInMonth(y, m)
  const { from, to } = value
  const move = (dir: -1 | 1) => {
    const next = stepMonth({ k: 'month', y, m }, dir) as { y: number; m: number }
    setCal({ y: next.y, m: next.m })
  }
  const navClass =
    'inline-flex h-7 w-7 items-center justify-center rounded-md border border-input bg-transparent text-soft hover:bg-accent'

  return (
    <div className="px-3 pt-1 pb-2">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" className={navClass} aria-label="Mês anterior no calendário" onClick={() => move(-1)}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <strong className="text-sm font-semibold" aria-live="polite">
          {MES_LONGO[m - 1]} {y}
        </strong>
        <button type="button" className={navClass} aria-label="Próximo mês no calendário" onClick={() => move(1)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {WEEKDAYS.map((w, i) => (
          <span key={i} aria-hidden="true" className="py-1 text-center text-[0.6875rem] text-muted-foreground">
            {w}
          </span>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <span key={`out-${i}`} />
        ))}
        {Array.from({ length: total }, (_, i) => {
          const day = iso(y, m, i + 1)
          const isStart = from === day
          const isEnd = to === day
          const range = Boolean(from && to && from !== to)
          const mid = range && from !== null && to !== null && day > from && day < to
          const selected = isStart || isEnd || mid
          return (
            <button
              key={day}
              type="button"
              aria-label={formatBr(day)}
              aria-pressed={selected}
              onClick={() => onPick(day)}
              className={cn(
                'h-9 rounded-md border-0 bg-transparent text-[0.8125rem] text-foreground tabular-nums hover:bg-accent max-sm:h-10',
                day === today && 'font-bold underline underline-offset-[3px]',
                mid && 'rounded-none bg-accent',
                (isStart || isEnd) && 'bg-primary text-primary-foreground hover:bg-primary',
                isStart && range && 'rounded-r-none',
                isEnd && range && 'rounded-l-none',
              )}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
    </div>
  )
}
