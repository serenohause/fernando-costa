import { FolderKanban } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead } from '@/components/shared/detail-window'
import { usePhaseLabel } from '@/features/kanban/hooks'
import { PROJECT_STATUS, labelOf, type ProjectStatus } from '@/lib/enums'
import type { ProjectRowSummary } from '../../hooks'

/*
  O projeto como LINHA de outra ficha (protótipo, `projectRow`): nome · fase ·
  progresso · responsável operacional, status à direita.
*/
export default function ProjectEntityRow({
  project,
  card = true,
  first = false,
}: {
  project: ProjectRowSummary
  card?: boolean
  first?: boolean
}) {
  const phaseLabel = usePhaseLabel()
  const meta = [
    phaseLabel(project.current_phase),
    `${Math.round(project.progress_percent)}%`,
    project.operational_responsible?.name ?? null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <EntityRow
      to={{ kind: 'projeto', id: project.id }}
      label={`Abrir projeto ${project.name}`}
      card={card}
      first={first}
      hasBadge
      lead={<IconLead icon={FolderKanban} title={project.name} meta={meta} />}
      side={<StatusBadge status={labelOf(PROJECT_STATUS, project.status as ProjectStatus)} />}
    />
  )
}
