import { PROJECT_STATUS, labelOf, type ProjectStatus } from '@/lib/enums'
import { privateName } from '@/lib/privacy'
import {
  cmpText,
  singleMapped,
  type FilterDim,
  type FilterOption,
  type FilterSort,
  type ListFilterConfig,
  type ScreenMap,
} from '@/lib/list-filter'
import type { ProjectRowSummary } from './hooks'

/*
  O FILTRO DAS LISTAS DE PROJETO nas janelas (prototypes/janelas-filtro-v2.html):
  o recorte de projetos dos painéis e as seções "Projetos" do cliente e do
  colaborador. Uma definição só, para a mesma dimensão ter o mesmo nome e a
  mesma ordem nos três lugares — quem chama escolhe quais entram.
*/

type PhaseLabel = (phase: string | null | undefined) => string

export function projectDims(
  phaseLabel: PhaseLabel,
  phaseOptions: FilterOption[],
): Record<'fase' | 'resp' | 'status' | 'cliente', FilterDim<ProjectRowSummary>> {
  return {
    fase: {
      key: 'fase',
      label: 'Fase',
      many: 'fases',
      get: (row) => (row.current_phase ? { value: row.current_phase, label: phaseLabel(row.current_phase) } : null),
      options: phaseOptions,
    },
    resp: {
      key: 'resp',
      label: 'Responsável',
      many: 'pessoas',
      get: (row) =>
        row.operational_responsible
          ? { value: row.operational_responsible.id, label: row.operational_responsible.name }
          : null,
    },
    status: {
      key: 'status',
      label: 'Status',
      many: 'status',
      get: (row) => ({ value: row.status, label: labelOf(PROJECT_STATUS, row.status as ProjectStatus) }),
      options: Object.entries(PROJECT_STATUS).map(([value, label]) => ({ value, label })),
    },
    cliente: {
      key: 'cliente',
      label: 'Cliente',
      many: 'clientes',
      get: (row) =>
        row.client ? { value: row.client.id, label: privateName('client', row.client.id, row.client.name) } : null,
    },
  }
}

export const PROJECT_SORTS: FilterSort<ProjectRowSummary>[] = [
  {
    key: 'progresso',
    label: 'Progresso',
    dir: 'menor primeiro',
    cmp: (a, b) => a.progress_percent - b.progress_percent,
  },
  { key: 'nome', label: 'Nome', dir: 'A a Z', cmp: (a, b) => cmpText(a.name, b.name) },
]

export function projectText(phaseLabel: PhaseLabel): ListFilterConfig<ProjectRowSummary>['text'] {
  return (row) => [row.name, phaseLabel(row.current_phase), row.operational_responsible?.name]
}

/* Projetos entende `fase` e o `status` dela; o responsável da tela é o
   comercial (o da linha é o operacional), e não vai. */
export const PROJECTS_SCREEN_MAP: ScreenMap = {
  params: {
    fase: 'fase',
    status: singleMapped('status', {
      in_development: 'desenvolvimento',
      in_approval: 'aprovacao',
      completed: 'concluidos',
    }),
  },
}
