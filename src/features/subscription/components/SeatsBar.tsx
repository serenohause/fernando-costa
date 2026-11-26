import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

/*
  A BARRA DE USUÁRIOS (prototypes/assinatura.html, telas 6 e 9). Caixa
  bg-elevated, Progress de ui/progress.tsx, e rosa SÓ quando enche — que é
  quando Novo Membro trava. Rosa-600 / rosa-400 no escuro, o mesmo do prazo
  vencido.
*/
export default function SeatsBar({
  used,
  max,
  className,
}: {
  used: number
  max: number | null
  className?: string
}) {
  const full = max != null && used >= max
  const pct = max ? Math.min(100, (used / max) * 100) : 0

  return (
    <div className={cn('p-3 rounded-lg bg-elevated border border-border', className)}>
      <div className="flex justify-between items-baseline gap-4 text-sm">
        <span className="text-xs uppercase tracking-wider text-faint">Usuários</span>
        <b className="font-semibold tabular-nums">{max ? `${used} de ${max}` : `${used} · sem limite`}</b>
      </div>
      {max != null && (
        <Progress
          value={pct}
          aria-label="Usuários do plano"
          className={cn('mt-2', full && 'bg-rose-600/20 dark:bg-rose-400/20')}
          indicatorClassName={full ? 'bg-rose-600 dark:bg-rose-400' : undefined}
        />
      )}
      <small className="block mt-2 text-xs text-muted-foreground">
        Conta todo colaborador em atividade na equipe, com ou sem login.
      </small>
    </div>
  )
}
