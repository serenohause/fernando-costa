import { useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Check, ChevronDown, ListFilter, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { foldText } from '@/lib/search-pattern'
import { FilterPanel, PanelCaption } from './FilterPanel'

/*
  "FILTROS" (protótipo, item 3): os campos específicos da tela, num popover (na
  sheet, no celular), com crachá de quantos estão ativos.

  APLICAÇÃO IMEDIATA, decisão do protótipo: cada mudança já filtra. Não existe
  "Aplicar" — criaria um estado "escolhido mas não aplicado" que o crachá teria
  de explicar. O rodapé tem "Limpar filtros" (só os campos daqui de dentro) e
  "Ver N resultados", que só fecha e diz quanto sobrou.

  Três tipos de campo, os do protótipo: interruptor (com dica que muda com o
  estado), select nativo (com estado desligado e explicação) e select com busca
  (combobox para lista longa, como Projeto).
*/

export type FilterOption = { value: string; label: string }

export type FilterField =
  | {
      type: 'switch'
      key: string
      label: string
      hint: string
      hintOn: string
      value: boolean
      onChange: (value: boolean) => void
    }
  | {
      type: 'select'
      key: string
      label: string
      all: string
      options: FilterOption[]
      value: string
      onChange: (value: string) => void
      disabled?: boolean
      disabledHint?: string
    }
  | {
      type: 'combo'
      key: string
      label: string
      all: string
      options: FilterOption[]
      value: string
      onChange: (value: string) => void
      emptyText: string
    }

/* Quantos campos estão de fato filtrando — o número do crachá. Campo
   desligado não conta, mesmo com valor guardado. */
export function countActiveFields(fields: FilterField[]): number {
  return fields.filter((f) =>
    f.type === 'switch' ? f.value : Boolean(f.value) && !(f.type === 'select' && f.disabled),
  ).length
}

export function FiltersPopover({
  fields,
  title,
  resultCount,
  onClear,
  dataTour,
}: {
  fields: FilterField[]
  /* O nome da tela, embaixo do título da sheet. */
  title: string
  resultCount: number
  onClear: () => void
  dataTour?: string
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const firstRef = useRef<HTMLElement | null>(null)
  const comboOpen = useRef(false)
  const active = countActiveFields(fields)

  const firstFocusable = fields.find((f) => !(f.type === 'select' && f.disabled))?.key

  return (
    <div className="min-w-0" data-tour={dataTour}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Filtros${active ? `, ${active} ${active === 1 ? 'ativo' : 'ativos'}` : ''}`}
        onClick={() => setOpen(!open)}
        className={cn(
          'inline-flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium whitespace-nowrap text-foreground hover:bg-accent max-sm:h-10 max-sm:w-full max-sm:justify-center',
          open ? 'border-ring' : 'border-input',
        )}
      >
        <ListFilter className="h-4 w-4 text-faint" />
        Filtros
        {active ? (
          <span
            aria-hidden="true"
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-[0.3125rem] text-[0.6875rem] font-semibold text-primary-foreground tabular-nums"
          >
            {active}
          </span>
        ) : null}
      </button>

      <FilterPanel
        id={panelId}
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        triggerRef={triggerRef}
        title="Filtros"
        subtitle={title}
        ariaLabel="Filtros"
        initialFocus={firstRef}
        className="w-80 max-sm:w-auto"
        onEscapeKeyDown={(event) => {
          if (comboOpen.current) event.preventDefault()
        }}
      >
        {(mobile) => (
          <>
            <PanelCaption mobile={mobile}>Filtros</PanelCaption>
            <div className="flex flex-col gap-3.5 px-3 pt-1 pb-3.5 max-sm:px-4 max-sm:pt-2 max-sm:pb-4">
              {fields.map((field) => {
                const ref = field.key === firstFocusable ? firstRef : undefined
                if (field.type === 'switch') return <SwitchField key={field.key} field={field} focusRef={ref} />
                if (field.type === 'combo')
                  return <ComboField key={field.key} field={field} focusRef={ref} openRef={comboOpen} />
                return <SelectField key={field.key} field={field} focusRef={ref} />
              })}
            </div>
            <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-border bg-popover px-3 py-2.5 max-sm:px-4 max-sm:py-3 sm:static">
              <button
                type="button"
                disabled={!active}
                onClick={onClear}
                className="cursor-pointer rounded-sm border-0 bg-transparent px-1.5 py-1 text-[0.8125rem] font-medium text-soft underline decoration-faint underline-offset-[3px] hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
              >
                Limpar filtros
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-[0.8125rem] font-medium whitespace-nowrap text-primary-foreground shadow-lg shadow-slate-900/20 hover:bg-primary/90 max-sm:h-11 max-sm:flex-1"
              >
                Ver {resultCount} {resultCount === 1 ? 'resultado' : 'resultados'}
              </button>
            </div>
          </>
        )}
      </FilterPanel>
    </div>
  )
}

const FIELD_LABEL = 'text-[0.6875rem] font-semibold tracking-wider text-soft uppercase'
const FIELD_CONTROL =
  'h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:shadow-[0_0_0_1px_hsl(var(--ring))] focus-visible:outline-hidden max-sm:h-11 max-sm:text-base'

function SwitchField({
  field,
  focusRef,
}: {
  field: Extract<FilterField, { type: 'switch' }>
  focusRef?: React.RefObject<HTMLElement | null>
}) {
  const id = useId()
  return (
    <div className="flex items-start gap-3 rounded-[calc(var(--radius)+2px)] border border-border bg-elevated px-3 py-2.5">
      <button
        ref={focusRef as React.RefObject<HTMLButtonElement | null>}
        id={id}
        type="button"
        role="switch"
        aria-checked={field.value}
        aria-describedby={`${id}-h`}
        onClick={() => field.onChange(!field.value)}
        className={cn(
          'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-full border-0 transition-colors duration-150',
          'after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:shadow-[0_1px_2px_rgb(0_0_0/0.2)] after:transition-transform after:duration-150 after:content-[""]',
          field.value
            ? 'bg-primary after:translate-x-4 after:bg-primary-foreground'
            : 'bg-input after:bg-card',
        )}
      />
      <div>
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium">
          {field.label}
        </label>
        <p id={`${id}-h`} className="mt-0.5 mb-0 text-xs text-muted-foreground">
          {field.value ? field.hintOn : field.hint}
        </p>
      </div>
    </div>
  )
}

function SelectField({
  field,
  focusRef,
}: {
  field: Extract<FilterField, { type: 'select' }>
  focusRef?: React.RefObject<HTMLElement | null>
}) {
  const id = useId()
  const off = Boolean(field.disabled)
  return (
    <label className="relative flex min-w-0 flex-col gap-1">
      <span className={FIELD_LABEL}>{field.label}</span>
      <div className="relative">
        <select
          ref={focusRef as React.RefObject<HTMLSelectElement | null>}
          value={off ? '' : field.value}
          disabled={off}
          aria-describedby={off ? `${id}-h` : undefined}
          onChange={(event) => field.onChange(event.target.value)}
          className={cn(FIELD_CONTROL, 'cursor-pointer appearance-none pr-8', off && 'cursor-not-allowed opacity-50')}
        >
          <option value="">{field.all}</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-faint" />
      </div>
      {off && field.disabledHint ? (
        <p id={`${id}-h`} className="m-0 text-xs text-muted-foreground">
          {field.disabledHint}
        </p>
      ) : null}
    </label>
  )
}

/*
  SELECT COM BUSCA, como o protótipo o desenha: o campo de texto É o select. A
  lista abre ao focar, filtra ao digitar (sem acento, só pelo texto visível),
  setas + Enter escolhem, Esc fecha só a lista. Sair do campo sem escolher
  devolve o nome do que estava escolhido.

  Não é o `ui/searchable-select.tsx`: aquele é um botão que abre um popover com
  a busca dentro, outra forma, e um popover dentro do popover dos Filtros.
*/
function ComboField({
  field,
  focusRef,
  openRef,
}: {
  field: Extract<FilterField, { type: 'combo' }>
  focusRef?: React.RefObject<HTMLElement | null>
  openRef: React.RefObject<boolean>
}) {
  const id = useId()
  const listId = `${id}-list`
  const selected = field.options.find((o) => o.value === field.value)
  const [text, setText] = useState(selected?.label ?? '')
  /* O valor muda por fora (chip removido, "Limpar filtros"): o texto segue. */
  const [lastValue, setLastValue] = useState(field.value)
  if (lastValue !== field.value) {
    setLastValue(field.value)
    setText(selected?.label ?? '')
  }
  const [listOpen, setListOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const all: FilterOption[] = [{ value: '', label: field.all }, ...field.options]
  const needle = foldText(query.trim())
  const visible = needle ? all.filter((o) => foldText(o.label).includes(needle)) : all

  const setOpen = (next: boolean) => {
    openRef.current = next
    setListOpen(next)
  }

  const close = () => {
    setOpen(false)
    setQuery('')
    setActiveIndex(-1)
    setText(field.options.find((o) => o.value === field.value)?.label ?? '')
  }

  const pick = (option: FilterOption) => {
    field.onChange(option.value)
    setText(option.value ? option.label : '')
    setOpen(false)
    setQuery('')
    setActiveIndex(-1)
    inputRef.current?.focus()
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && listOpen) {
      event.preventDefault()
      close()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!listOpen) setOpen(true)
      if (!visible.length) return
      const next =
        event.key === 'ArrowDown'
          ? (activeIndex + 1) % visible.length
          : (activeIndex - 1 + visible.length) % visible.length
      setActiveIndex(next)
      document.getElementById(`${id}-o${next}`)?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const choice = activeIndex >= 0 ? visible[activeIndex] : visible.length === 1 ? visible[0] : null
      if (choice) pick(choice)
    }
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className={FIELD_LABEL}>
        {field.label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-[0.9375rem] w-[0.9375rem] -translate-y-1/2 text-faint" />
        <input
          ref={(node) => {
            inputRef.current = node
            if (focusRef) (focusRef as React.RefObject<HTMLElement | null>).current = node
          }}
          id={id}
          role="combobox"
          aria-expanded={listOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `${id}-o${activeIndex}` : undefined}
          autoComplete="off"
          value={text}
          placeholder={`${field.all} · digite para buscar`}
          onFocus={(event) => {
            event.currentTarget.select()
            setQuery('')
            setActiveIndex(-1)
            setOpen(true)
          }}
          onBlur={() => {
            setTimeout(() => {
              if (document.activeElement !== inputRef.current) close()
            }, 120)
          }}
          onChange={(event) => {
            setText(event.target.value)
            setQuery(event.target.value)
            setActiveIndex(-1)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
          className={cn(FIELD_CONTROL, 'pr-8 pl-8 text-ellipsis')}
        />
        {field.value ? (
          <button
            type="button"
            aria-label={`Limpar ${field.label}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick({ value: '', label: field.all })}
            className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-[0.9375rem] w-[0.9375rem] -translate-y-1/2 text-faint" />
        )}
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={field.label}
        hidden={!listOpen}
        className="absolute top-[calc(100%+0.25rem)] right-0 left-0 z-[5] m-0 max-h-56 list-none overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-[0_10px_15px_-3px_rgb(0_0_0/0.1)] max-sm:static max-sm:mt-1 max-sm:shadow-none"
      >
        {visible.map((option, index) => (
          <li
            key={option.value || '__all'}
            id={`${id}-o${index}`}
            role="option"
            aria-selected={field.value === option.value}
            onMouseDown={(event) => {
              event.preventDefault()
              pick(option)
            }}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-[0.4375rem] text-sm hover:bg-accent max-sm:min-h-11',
              index === activeIndex && 'bg-accent',
            )}
          >
            {option.label}
            {field.value === option.value ? <Check className="h-4 w-4" /> : null}
          </li>
        ))}
        {visible.length === 0 ? (
          <li className="flex cursor-default justify-center px-2 py-[0.4375rem] text-sm text-muted-foreground">
            {field.emptyText}
          </li>
        ) : null}
      </ul>
    </div>
  )
}
