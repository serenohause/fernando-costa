import { privateName } from '@/lib/privacy'
import { WindowQuery, type DetailLabel } from '@/components/shared/detail-window'
import ProjectDiary from '@/features/diary/components/ProjectDiary'
import type { DiaryProject } from '@/features/diary/types'
import type { PhaseKey } from '@/lib/enums'
import { useProjectDetail } from '../../hooks'

/*
  O NÍVEL `diario` — a janela larga do protótipo (60rem, altura fixa), no lugar
  da gaveta ProjectDiaryDrawer. As abas e o conteúdo de cada uma são os de
  antes; mudou a casca.

  O id é `<projeto>` ou `<projeto>:obra`. O sufixo é o `_isEmObra` da versão
  nova (TaskKanban.jsx:513): a tarefa que abriu o diário está em Em Obra, e a
  obra pode estar acontecendo antes de a fase do projeto acompanhar.
*/
function parseDiarioId(id: string) {
  const [projectId, flag] = id.split(':')
  return { projectId, underConstruction: flag === 'obra' }
}

export function useDiarioLabel(id: string): DetailLabel | null {
  const { data } = useProjectDetail(parseDiarioId(id).projectId)
  return data ? { crumb: 'Diário', title: privateName('project', data.id, data.name) } : null
}

export default function DiarioFicha({ id }: { id: string }) {
  const { projectId, underConstruction } = parseDiarioId(id)
  const query = useProjectDetail(projectId)

  return (
    <WindowQuery query={query}>
      {(data) => {
        const project: DiaryProject = {
          id: data.id,
          name: data.name,
          client: data.client ? { id: data.client.id, name: data.client.name } : null,
          responsible: data.operational_responsible,
          current_phase: data.current_phase as PhaseKey,
          start_date: data.start_date,
          status: data.status,
        }
        return <ProjectDiary project={project} underConstruction={underConstruction} />
      }}
    </WindowQuery>
  )
}
