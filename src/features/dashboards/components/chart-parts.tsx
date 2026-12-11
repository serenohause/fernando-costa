import { useLayoutEffect, useRef, useState, type LiHTMLAttributes, type ReactNode } from 'react'
import { EyeOff, Table2 } from 'lucide-react'
import { isPrivate } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { ChartKey } from './PanelTip'

/*
  AS PEÇAS COMUNS DOS GRÁFICOS (prototypes/graficos.html, aprovado): legenda,
  botão "Tabela" com a tabela gêmea, a barra-lista e a medida da largura do
  SVG. Cores só por token do @theme (src/index.css).
*/

/* A largura da caixa do gráfico, acompanhando o redimensionamento. */
export function useBoxWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

/* `.legend` — a chave espelha a marca: quadrado reto (barra/área) ou traço
   (linha). `keyClassName` acrescenta o contorno da chave "Resultado". */
export type LegendItem = { label: string; swatch: string; line?: boolean; keyClassName?: string }

export function ChartLegend({ items, money = false }: { items: LegendItem[]; money?: boolean }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[0.75rem] text-soft">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <ChartKey className={cn(item.swatch, item.keyClassName)} line={item.line} />
          {item.label}
        </li>
      ))}
      {/* Modo privacidade: o gráfico de dinheiro avisa que perdeu os números. */}
      {money && isPrivate() ? (
        <li className="inline-flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
          <EyeOff className="size-3" aria-hidden="true" />
          Valores ocultos
        </li>
      ) : null}
    </ul>
  )
}

/* `.head-tools`: a legenda e o botão "Tabela", lado a lado, quebrando. */
export function HeadTools({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
}

/* `.table-toggle`: alterna o gráfico pela tabela acessível dos mesmos dados. */
export function TableToggle({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1 rounded-sm border px-2 py-0.5 text-[0.75rem] font-medium focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none',
        pressed ? 'bg-muted text-foreground' : 'bg-transparent text-soft',
      )}
    >
      <Table2 className="size-[0.8125rem] shrink-0" aria-hidden="true" />
      Tabela
    </button>
  )
}

/* `.data-table` dentro de `.table-wrap`. */
export function ChartDataTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[0.8125rem] tabular-nums">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c}
                scope="col"
                className="border-b px-2 py-1.5 text-right text-[0.75rem] font-medium whitespace-nowrap text-muted-foreground first:text-left"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className="border-b px-2 py-1.5 text-right whitespace-nowrap first:text-left">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/*
  `.blist` — a barra-lista (Plausible/Tremor): o lavado do acento atrás do
  nome, com um fio de 2px de acento na base, que dá a leitura exata do
  comprimento sem cruzar o texto. O `li` recebe as props de cada linha (clique,
  teclado, balão, rótulo) de quem chama.
*/
export function BarList({ children }: { children: ReactNode }) {
  return <ul className="m-0 flex list-none flex-col gap-[2px] p-0">{children}</ul>
}

export function BarListRow({
  label,
  value,
  ratio,
  clickable = true,
  ...props
}: {
  label: ReactNode
  value: ReactNode
  /* 0..1, o comprimento do lavado. */
  ratio: number
  clickable?: boolean
} & LiHTMLAttributes<HTMLLIElement>) {
  return (
    <li
      {...props}
      className={cn(
        'group relative isolate grid h-[1.875rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-2 text-[0.8125rem] focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none',
        clickable ? 'cursor-pointer' : 'cursor-default',
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 -z-10 bg-chart-wash group-hover:bg-chart-accent/22 group-focus-visible:bg-chart-accent/22 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-chart-accent after:content-['']"
        style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }}
      />
      <span className="truncate text-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </li>
  )
}
