import ProjectDiaryDrawer from '@/features/diary/components/ProjectDiaryDrawer'
import type { DiaryProject } from '@/features/diary/types'
import type { DetailExternalProps, DetailLabel } from '@/components/shared/detail-window'
import type { PhaseKey } from '@/lib/enums'
import { useProjectDetail } from '../../hooks'

/*
  O NÍVEL `diario` — POR ORA, A GAVETA DE HOJE.

  O protótipo desenha o Diário como janela larga (60rem) dentro da pilha. Essa
  versão vem depois; até lá `?ficha=…,diario:<projeto>` abre o
  ProjectDiaryDrawer exatamente como ele é, POR CIMA da janela (que fica no
  nível de baixo). Fechar a gaveta volta um nível. O host trata o tipo como
  `External` (src/components/shared/detail-window/types.ts).
*/
export function useDiarioLabel(id: string): DetailLabel | null {
  const { data } = useProjectDetail(id.split(':')[0])
  return data ? { crumb: 'Diário', title: data.name } : null
}

export default function DiarioExterno({ id, onClose }: DetailExternalProps) {
  const [projectId, tab] = id.split(':')
  const { data } = useProjectDetail(projectId)

  const project: DiaryProject | null = data
    ? {
        id: data.id,
        name: data.name,
        client: data.client ? { id: data.client.id, name: data.client.name } : null,
        responsible: data.operational_responsible,
        current_phase: data.current_phase as PhaseKey,
        start_date: data.start_date,
        status: data.status,
      }
    : null

  return (
    <ProjectDiaryDrawer
      open={project !== null}
      onClose={onClose}
      project={project}
      underConstruction={tab === 'obra'}
    />
  )
}
