import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/*
  CHIPS DE STATUS (protótipo, item 4): a fileira do Financeiro, com contagem.

  O chip-padrão vem primeiro ("Todos"; em Atividades, "Abertas"). Ativo é SEMPRE
  --primary — a cor do status fica no PONTO, que não muda ao selecionar, e é a
  família do crachá daquele status na tabela (Em atraso = rose, Previsto = blue…).
  Pintar o chip ativo com a cor do status foi descartado no protótipo: em
  Contratos seriam seis cores, e "Todos" mudaria de cor de tela para tela.

  A CONTAGEM respeita busca, período e Filtros, e NÃO o próprio status (senão
  "Todos 2" depois de clicar "Em atraso"). Quem calcula é a tela.

  No celular a fileira rola de lado, com a borda direita esmaecida. À direita,
  o espaço das ações secundárias da tela (Exportar PDF, Reordenar, Lista/Kanban).
*/

export type StatusTone = 'rose' | 'blue' | 'emerald' | 'amber' | 'neutral'

/* As famílias do StatusBadge.tsx, no tom 600 (400 no escuro) do ponto. */
const DOT: Record<StatusTone, string> = {
  rose: 'bg-rose-600 dark:bg-rose-400',
  blue: 'bg-blue-600 dark:bg-blue-400',
  emerald: 'bg-emerald-600 dark:bg-emerald-400',
  amber: 'bg-amber-600 dark:bg-amber-400',
  neutral: 'bg-faint',
}

export type StatusChip<K extends string> = {
  key: K
  label: string
  tone?: StatusTone
  count: number
  /* `data-tour` do próprio chip, quando o tour guiado aponta para um status. */
  dataTour?: string
}

export function StatusChips<K extends string>({
  chips,
  value,
  onChange,
  noun,
  aside,
  dataTour,
}: {
  chips: StatusChip<K>[]
  value: K
  onChange: (key: K) => void
  /* ['conta', 'contas'] — o rótulo da contagem para leitor de tela. */
  noun: [string, string]
  aside?: ReactNode
  dataTour?: string
}) {
  return (
    <div className="mb-4 flex items-center gap-3 max-sm:-mx-3">
      <div
        role="group"
        aria-label="Status"
        data-tour={dataTour}
        className="flex min-w-0 flex-1 flex-wrap gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:scroll-px-3 max-sm:px-3 max-sm:py-0.5 max-sm:[scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)] max-sm:[&::-webkit-scrollbar]:hidden"
      >
        {chips.map((chip) => {
          const on = chip.key === value
          return (
            <button
              key={chip.key}
              type="button"
              aria-pressed={on}
              data-tour={chip.dataTour}
              onClick={() => onChange(chip.key)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150',
                on
                  ? 'border-primary bg-primary text-primary-foreground'
                  : cn(
                      'border-border bg-card hover:bg-elevated hover:text-foreground',
                      chip.count ? 'text-soft' : 'text-muted-foreground',
                    ),
              )}
            >
              {chip.tone ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-2 w-2 rounded-full',
                    DOT[chip.tone],
                    on ? 'shadow-[0_0_0_2px_hsl(var(--primary))]' : 'shadow-[0_0_0_2px_hsl(var(--card))]',
                  )}
                />
              ) : null}
              {chip.label}
              <span
                aria-label={`${chip.count} ${chip.count === 1 ? noun[0] : noun[1]}`}
                className={cn(
                  'min-w-[1.375rem] rounded-full px-1.5 text-center text-xs leading-5 font-semibold tabular-nums',
                  on ? 'bg-primary-foreground/16 text-primary-foreground' : 'bg-muted text-soft',
                )}
              >
                {chip.count}
              </span>
            </button>
          )
        })}
      </div>
      {aside ? (
        <div className="flex shrink-0 gap-2 self-start max-sm:self-center max-sm:pr-3">{aside}</div>
      ) : null}
    </div>
  )
}
