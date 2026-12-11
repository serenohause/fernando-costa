import { FolderKanban } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import { EntityRow, IconLead, SortNote, joinHighlighted } from '@/components/shared/detail-window'
import { SigHighlight } from '@/components/shared/Sigilo'
import { privateName } from '@/lib/privacy'
import { usePhaseLabel } from '@/features/kanban/hooks'
import { PROJECT_STATUS, labelOf, type ProjectStatus } from '@/lib/enums'
import type { ProjectRowSummary } from '../../hooks'

/*
  O projeto como LINHA de outra ficha (protótipo, `projectRow`): nome · fase ·
  progresso · responsável operacional, status à direita. `highlight` marca o
  trecho achado pela busca da lista (janelas-filtro.html).
*/
export default function ProjectEntityRow({
  project,
  card = true,
  first = false,
  highlight = '',
  note = null,
}: {
  project: ProjectRowSummary
  card?: boolean
  first?: boolean
  highlight?: string
  note?: string | null
}) {
  const phaseLabel = usePhaseLabel()
  const meta = joinHighlighted(
    [
      phaseLabel(project.current_phase),
      { plain: `${Math.round(project.progress_percent)}%` },
      project.operational_responsible?.name ?? null,
    ],
    highlight,
  )

  return (
    <EntityRow
      to={{ kind: 'projeto', id: project.id }}
      label={`Abrir projeto ${privateName('project', project.id, project.name)}`}
      card={card}
      first={first}
      hasBadge
      lead={
        <IconLead
          icon={FolderKanban}
          title={<SigHighlight kind="project" id={project.id} text={project.name} query={highlight ?? ''} />}
          meta={
            <>
              {meta}
              <SortNote note={note} />
            </>
          }
        />
      }
      side={<StatusBadge status={labelOf(PROJECT_STATUS, project.status as ProjectStatus)} />}
    />
  )
}
