import { privateName } from '@/lib/privacy'
import StatusBadge from '@/components/shared/StatusBadge'
import { DateLead, EntityRow, LateText, SortNote, joinHighlighted } from '@/components/shared/detail-window'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { WORK_STATUS, labelOf } from '@/lib/enums'
import { formatDayMonth, weekdayShortBR } from '@/lib/format'
import { localDay } from '@/lib/recorte-period'
import { isOverdue } from '../../list'
import type { ActivityRow } from '../../types'

/*
  A atividade como LINHA de recorte ou de ficha (o molde de `recRow` do
  protótipo): o prazo (dd/mm + dia da semana) · descrição · responsável e
  projeto, e o status à direita. A linha inteira abre a ficha da atividade.
  `byCompletion` troca a data do prazo pela da conclusão (os recortes de
  concluídas contam por ela). `highlight` marca o trecho achado pela busca da
  lista (janelas-filtro.html).
*/
function minutes(total: number): string {
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`
}

export default function ActivityEntityRow({
  activity,
  first = false,
  byCompletion = false,
  showPerson = true,
  highlight = '',
  note = null,
}: {
  activity: ActivityRow
  first?: boolean
  byCompletion?: boolean
  showPerson?: boolean
  highlight?: string
  /* A nota da ordenação da lista ("prioridade alta"). */
  note?: string | null
}) {
  const date = byCompletion && activity.completed_at ? (localDay(activity.completed_at) ?? activity.end_date) : activity.end_date
  const late = isOverdue(activity)
  const parts = [
    showPerson ? (activity.collaborator?.name ?? 'Sem responsável') : null,
    activity.project ? privateName('project', activity.project.id, activity.project.name) : null,
    byCompletion && activity.total_minutes ? { plain: minutes(activity.total_minutes) } : null,
    activity.deleted_at ? { plain: 'excluída' } : null,
  ].filter((part) => part !== null)

  return (
    <EntityRow
      to={{ kind: 'atividade', id: activity.id }}
      label={`Abrir atividade ${activity.description}`}
      first={first}
      hasBadge
      hasDate
      lead={
        <DateLead
          day={formatDayMonth(date)}
          weekday={weekdayShortBR(date)}
          title={<Highlight text={activity.description} query={highlight} />}
          meta={
            <>
              {joinHighlighted(parts, highlight)}
              {late ? (
                <>
                  {parts.length ? ' · ' : null}
                  <LateText>em atraso</LateText>
                </>
              ) : null}
              <SortNote note={note} />
            </>
          }
        />
      }
      side={<StatusBadge status={labelOf(WORK_STATUS, activity.status)} />}
    />
  )
}
