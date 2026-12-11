import { useEffect, useId, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn } from '@/lib/utils'

/*
  A BUSCA DO PADRÃO DE FILTRO (protótipo, item 1): h-9, lupa à esquerda,
  "Buscar…", × para limpar, e a dica "Busca em: cliente, projeto" ao focar ou
  passar o mouse enquanto o campo está vazio (ligada por aria-describedby).

  O campo responde a cada tecla; quem recebe o valor (a URL, e dela a consulta)
  recebe com atraso de 250ms — `useDebouncedValue`, o mesmo da busca do CRM.
  Limpar pelo × é imediato. Se o valor mudar por fora (o "Limpar filtros" do
  vazio), o campo acompanha.

  DENTRO DA JANELA (prototypes/janelas-filtro.html) a mesma peça roda com
  `immediate` (o filtro é em memória, sem rede para poupar) e `clearOnEscape`:
  Esc com texto limpa a busca e o foco fica no campo; com o campo vazio o Esc
  segue para a janela, que fecha. `data-list-search` marca o campo para o "/"
  e para o Esc do DetailWindowHost. Na janela a dica "Busca em" se alinha à
  direita do campo, para crescer para dentro dela e não ser cortada.
*/
export function SearchInput({
  value,
  onChange,
  searchIn,
  dataTour,
  ariaLabel = 'Buscar',
  immediate = false,
  clearOnEscape = false,
  className,
}: {
  value: string
  onChange: (value: string) => void
  /* "cliente, projeto" */
  searchIn: string
  dataTour?: string
  ariaLabel?: string
  /* Repassa cada tecla na hora, sem o atraso de rede. */
  immediate?: boolean
  /* Esc com texto limpa a busca (a busca de lista da janela). */
  clearOnEscape?: boolean
  className?: string
}) {
  const [text, setText] = useState(value)
  const [hint, setHint] = useState({ focus: false, hover: false })
  const inputRef = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const debounced = useDebouncedValue(text, 250)
  const lastSent = useRef(value)

  useEffect(() => {
    if (value !== lastSent.current) {
      lastSent.current = value
      setText(value)
    }
  }, [value])

  useEffect(() => {
    if (debounced !== lastSent.current) {
      lastSent.current = debounced
      onChange(debounced)
    }
  }, [debounced, onChange])

  const clear = () => {
    setText('')
    lastSent.current = ''
    onChange('')
    inputRef.current?.focus()
  }

  const edit = (next: string) => {
    setText(next)
    if (immediate) {
      lastSent.current = next
      onChange(next)
    }
  }

  const showHint = !text && (hint.focus || hint.hover)

  return (
    <div
      className={cn('relative w-52 max-sm:col-span-full max-sm:w-full', className)}
      data-tour={dataTour}
      onMouseEnter={() => setHint((h) => ({ ...h, hover: true }))}
      onMouseLeave={() => setHint((h) => ({ ...h, hover: false }))}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
      <input
        ref={inputRef}
        type="search"
        autoComplete="off"
        placeholder="Buscar…"
        aria-label={ariaLabel}
        aria-describedby={hintId}
        data-list-search={clearOnEscape ? '' : undefined}
        value={text}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={
          clearOnEscape
            ? (event) => {
                if (event.key === 'Escape' && event.currentTarget.value) {
                  event.preventDefault()
                  clear()
                }
              }
            : undefined
        }
        onFocus={() => setHint((h) => ({ ...h, focus: true }))}
        onBlur={() => setHint((h) => ({ ...h, focus: false }))}
        className="h-9 w-full rounded-md border border-input bg-card px-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:shadow-[0_0_0_1px_hsl(var(--ring))] focus-visible:outline-hidden max-sm:h-10 max-sm:text-base [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={clear}
          className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
      <span
        id={hintId}
        role="tooltip"
        className={`pointer-events-none absolute top-[calc(100%+0.375rem)] ${clearOnEscape ? 'right-0' : 'left-0'} z-40 whitespace-nowrap rounded-sm bg-primary px-2 py-1 text-xs text-primary-foreground transition-[opacity,transform] duration-[120ms] ${
          showHint ? 'translate-y-0 opacity-100' : '-translate-y-0.5 opacity-0'
        }`}
      >
        Busca em: {searchIn}
      </span>
    </div>
  )
}
