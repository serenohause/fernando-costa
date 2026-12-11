import { cn } from '@/lib/utils'

/*
  O MEDIDOR ÚNICO DO SISTEMA (`.meter` de prototypes/graficos.html, aprovado):
  reto, sem raio, trilho no lavado do acento e preenchimento no acento. Vale
  para fichas, Suas atividades, Orçamentos, cartão de tarefa, envio de PDF,
  Central de ajuda e os painéis.

  - `size`: 4px (o fino, padrão) ou 6px (`.meter--6`).
  - `tone="crit"`: atraso. É STATUS, então quem usa escreve ao lado o ícone e a
    palavra ("tarefa atrasada") — a cor sozinha nunca avisa.
  - `ticks`: as marcas de referência (Progresso dos projetos: 30% e 80%), 1px
    em --text-faint, 3px para fora do trilho em cima e embaixo.
  - Sem `label` o medidor é decorativo (o número está escrito ao lado) e sai
    da árvore de acessibilidade.
*/
export function Meter({
  value,
  size = 4,
  tone = 'accent',
  ticks,
  label,
  className,
}: {
  value: number
  size?: 4 | 6
  tone?: 'accent' | 'crit'
  ticks?: number[]
  label?: string
  className?: string
}) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const a11y = label
    ? {
        role: 'progressbar' as const,
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': Math.round(pct),
      }
    : { 'aria-hidden': true as const }
  return (
    <div
      {...a11y}
      className={cn('relative w-full bg-chart-wash', size === 6 ? 'h-1.5' : 'h-1', className)}
    >
      <span
        className={cn(
          'block h-full',
          tone === 'crit' ? 'bg-status-crit-ink' : 'bg-chart-accent',
        )}
        style={{ width: `${pct}%` }}
      />
      {ticks?.map((t) => (
        <i
          key={t}
          className="absolute -top-[3px] -bottom-[3px] w-px bg-faint"
          style={{ left: `${t}%` }}
        />
      ))}
    </div>
  )
}
