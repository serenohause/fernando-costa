import { Sig } from '@/components/shared/Sigilo'
import { privateName, privateStreet } from '@/lib/privacy'
import { useMemo, useState } from 'react'
import { BookOpen, Circle, CircleCheck, CircleDot, ListChecks, Pencil, User } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  EmptyLine,
  EntityLink,
  EntityList,
  EntityRow,
  Field,
  Fields,
  FinDoor,
  FinDoors,
  FilteredSection,
  FooterButton,
  IconLead,
  MetaItem,
  MutedText,
  People,
  Person,
  Pill,
  ProgressLine,
  Section,
  SortNote,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  initialsOf,
  joinHighlighted,
  useListFilter,
  useOpenDetail,
  type DetailLabel,
  type ListFilterConfig,
} from '@/components/shared/detail-window'
import { Highlight } from '@/components/shared/filter-bar/Highlight'
import { useMenuPermissions } from '@/features/auth/hooks'
import ContractEntityRow from '@/features/contracts/components/fichas/ContractEntityRow'
import { useReceivablesOf } from '@/features/financial/hooks'
import { parseRecorte, rowInRecorte } from '@/features/financial/recortes'
import { plural } from '@/features/financial/components/fichas/rows'
import { usePhaseLabel } from '@/features/kanban/hooks'
import {
  PROJECT_STATUS,
  PROJECT_TYPE,
  TASK_PRIORITY,
  WORK_STATUS,
  labelOf,
  type ProjectStatus,
  type TaskPriority,
  type WorkStatus,
} from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import { cmpDate, cmpText } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useProjectDetail, useProjectTasks, type ProjectDetail, type ProjectTaskRow } from '../../hooks'
import EditarProjeto from '../EditarProjeto'

/*
  FICHA DO PROJETO (prototypes/janelas.html, `vProjeto`).

  Progresso (a view `project_progress`) · Responsáveis · Datas e local ·
  Contrato vinculado · Tarefas do fluxo (cada uma abre o nível `tarefa`) ·
  Financeiro (três portas para os recortes do projeto: recebido, previsto, em
  atraso). Rodapé: Abrir Diário do Projeto (nível `diario`) e Editar (o
  ProjectForm de hoje, para quem edita o menu `projects`).

  O FINANCEIRO conta as parcelas do projeto com a MESMA regra do recorte que a
  porta abre (`rowInRecorte`), sobre a mesma leitura — o número da porta e a
  soma da lista do recorte não têm como divergir.

  "PRAZOS POR ETAPA" usa os rótulos do protótipo; o quinto prazo do schema
  (`engineering_docs_days`), que o protótipo não mostra, entra como
  "Complementares" para o dado não sumir da ficha.

  TAREFAS DO FLUXO com mais de 5 ganham a barra de filtro
  (prototypes/janelas-filtro-v2.html): busca (tarefa, fase, responsável), os
  menus Status · Fase · Responsável e Prioridade em "Mais"; ordena pela ordem
  do fluxo (padrão, a do quadro), prazo, nome e prioridade.
*/
export function useProjetoLabel(id: string): DetailLabel | null {
  const { data } = useProjectDetail(id)
  const name = data ? privateName('project', data.id, data.name) : ''
  return data ? { crumb: name, title: name } : null
}

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

function prazos(project: ProjectDetail): string | null {
  const parts: string[] = []
  if (project.layout_study_days) parts.push(`Layout ${project.layout_study_days}d`)
  if (project.renderings_days) parts.push(`Perspectivas ${project.renderings_days}d`)
  if (project.legal_permit_days) parts.push(`Legal ${project.legal_permit_days}d`)
  if (project.construction_docs_days) parts.push(`Executivo ${project.construction_docs_days}d`)
  if (project.engineering_docs_days) parts.push(`Complementares ${project.engineering_docs_days}d`)
  return parts.length ? parts.join(' · ') : null
}

function endereco(project: ProjectDetail) {
  const place = [project.city, project.state].filter(Boolean).join(' / ')
  const address = project.site_address_text?.trim()
  if (!address && !place) return null
  return (
    <>
      {address ? <Sig>{privateStreet(address)}</Sig> : null}
      {place ? (address ? <small>{place}</small> : place) : null}
    </>
  )
}

const TASK_ICON = { completed: CircleCheck, in_progress: CircleDot } as const

function TaskRow({
  task,
  first,
  highlight,
  note,
}: {
  task: ProjectTaskRow
  first: boolean
  highlight: string
  note: string | null
}) {
  const phaseLabel = usePhaseLabel()
  const icon = TASK_ICON[task.status as keyof typeof TASK_ICON] ?? Circle
  const meta = joinHighlighted(
    [
      phaseLabel(task.phase),
      task.responsible?.name ?? null,
      task.due_date ? { plain: `prazo ${formatDateBR(task.due_date)}` } : null,
    ],
    highlight,
  )
  return (
    <EntityRow
      to={{ kind: 'tarefa', id: task.id }}
      label={`Abrir tarefa ${task.title}`}
      first={first}
      hasBadge
      lead={
        <IconLead
          icon={icon}
          title={<Highlight text={task.title} query={highlight} />}
          meta={
            <>
              {meta}
              <SortNote note={note} />
            </>
          }
        />
      }
      side={<StatusBadge status={labelOf(WORK_STATUS, task.status as WorkStatus)} />}
    />
  )
}

const TASK_PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }

function taskFilterConfig(phaseLabel: (phase: string | null | undefined) => string): ListFilterConfig<ProjectTaskRow> {
  return {
    noun: ['tarefa', 'tarefas'],
    text: (task) => [task.title, phaseLabel(task.phase), task.responsible?.name],
    dims: [
      {
        key: 'status',
        label: 'Status',
        many: 'status',
        get: (task) => task.status,
        options: [
          { value: 'not_started', label: 'Não iniciada', tone: 'neutral' },
          { value: 'in_progress', label: 'Em andamento', tone: 'blue' },
          { value: 'completed', label: 'Concluída', tone: 'emerald' },
        ],
      },
      {
        key: 'fase',
        label: 'Fase',
        many: 'fases',
        order: 'seen',
        get: (task) => (task.phase ? { value: task.phase, label: phaseLabel(task.phase) } : null),
      },
      {
        key: 'resp',
        label: 'Responsável',
        many: 'pessoas',
        get: (task) => (task.responsible ? { value: task.responsible.id, label: task.responsible.name } : null),
      },
      {
        key: 'prioridade',
        label: 'Prioridade',
        many: 'prioridades',
        get: (task) => task.priority,
        options: Object.entries(TASK_PRIORITY).map(([value, label]) => ({ value, label })),
      },
    ],
    sorts: [
      { key: 'fluxo', label: 'Ordem do fluxo', dir: 'como no quadro', cmp: () => 0 },
      { key: 'prazo', label: 'Prazo', dir: 'mais próximo primeiro', cmp: (a, b) => cmpDate(a.due_date, b.due_date) },
      { key: 'nome', label: 'Nome', dir: 'A a Z', cmp: (a, b) => cmpText(a.title, b.title) },
      {
        key: 'prioridade',
        label: 'Prioridade',
        dir: 'alta primeiro',
        cmp: (a, b) => (TASK_PRIORITY_RANK[a.priority ?? ''] ?? 9) - (TASK_PRIORITY_RANK[b.priority ?? ''] ?? 9),
        note: (task) =>
          task.priority ? `prioridade ${labelOf(TASK_PRIORITY, task.priority as TaskPriority).toLowerCase()}` : null,
      },
    ],
  }
}

function Financeiro({ project }: { project: ProjectDetail }) {
  const today = todayLocal()
  const rowsQuery = useReceivablesOf({ projectId: project.id })
  const doors = useMemo(() => {
    const rows = rowsQuery.data ?? []
    return (
      [
        ['recebido', 'Recebido', false],
        ['previsto', 'Previsto', false],
        ['atraso', 'Em atraso', true],
      ] as const
    ).map(([kind, label, crit]) => {
      const def = parseRecorte(`proj.${kind}.${project.id}`)!
      const inCut = rows.filter((row) => rowInRecorte(row, def, today))
      const total = inCut.reduce((acc, row) => acc + Number(row.value), 0)
      return { kind, label, crit, total, count: inCut.length }
    })
  }, [rowsQuery.data, project.id, today])

  const aside = project.contract
    ? `Contrato ${project.contract.contract_number} · ${formatCurrencyWhole(project.contract.total_value)}`
    : undefined

  return (
    <Section title="Financeiro" dica="jf-projeto" aside={aside}>
      {rowsQuery.isError ? (
        <EmptyLine>Não foi possível carregar as parcelas do projeto.</EmptyLine>
      ) : (
        <FinDoors>
          {doors.map((door) => {
            const value = rowsQuery.isLoading ? '…' : formatCurrencyWhole(door.total)
            return (
              <FinDoor
                key={door.kind}
                to={{ kind: 'recorte', id: `proj.${door.kind}.${project.id}` }}
                label={door.label}
                value={value}
                sub={rowsQuery.isLoading ? ' ' : plural(door.count, 'parcela', 'parcelas')}
                crit={door.crit}
                ariaLabel={`${door.label} ${value}: ver as parcelas`}
              />
            )
          })}
        </FinDoors>
      )}
    </Section>
  )
}

function Conteudo({ project }: { project: ProjectDetail }) {
  const { canEdit } = useMenuPermissions('projects')
  const phaseLabel = usePhaseLabel()
  const openDetail = useOpenDetail()
  const tasksQuery = useProjectTasks(project.id)
  const [editando, setEditando] = useState(false)

  const tasks = tasksQuery.data ?? []
  const done = tasks.filter((task) => task.status === 'completed').length
  const phase = phaseLabel(project.current_phase)
  const percent = project.progress?.progress_percent ?? 0
  const taskFilter = useListFilter('tarefas', tasks, taskFilterConfig(phaseLabel))

  return (
    <>
      <WindowHeader
        title={<Sig>{privateName('project', project.id, project.name)}</Sig>}
        meta={
          <>
            <StatusBadge status={labelOf(PROJECT_STATUS, project.status as ProjectStatus)} />
            <Pill>Fase: {phase}</Pill>
            {project.client ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: 'cliente', id: project.client.id }}>{project.client.name}</EntityLink>
              </MetaItem>
            ) : null}
            <MutedText>{labelOf(PROJECT_TYPE, project.project_type)}</MutedText>
          </>
        }
      />
      <WindowBody>
        <Section title="Progresso">
          <ProgressLine
            percent={percent}
            note={
              <>
                Fase atual: <b>{phase}</b>
                {tasks.length ? ` · ${done} de ${plural(tasks.length, 'tarefa concluída', 'tarefas concluídas')}` : null}
              </>
            }
          />
        </Section>
        <Section title="Responsáveis">
          <People>
            {project.commercial_responsible ? (
              <Person
                initials={initialsOf(project.commercial_responsible.name)}
                name={project.commercial_responsible.name}
                role="Responsável comercial"
              />
            ) : null}
            {project.operational_responsible ? (
              <Person
                initials={initialsOf(project.operational_responsible.name)}
                name={project.operational_responsible.name}
                role="Responsável operacional"
              />
            ) : null}
          </People>
          {!project.commercial_responsible && !project.operational_responsible ? (
            <EmptyLine>Nenhum responsável definido.</EmptyLine>
          ) : null}
        </Section>
        <Section title="Datas e local">
          <Fields>
            <Field label="Início">{project.start_date ? formatDateBR(project.start_date) : null}</Field>
            <Field label="Prazos por etapa" wideMobile>
              {prazos(project)}
            </Field>
            <Field label="Área do projeto">
              {project.project_area_m2 != null ? `${nf0.format(project.project_area_m2)} m²` : null}
            </Field>
            <Field label="Endereço da obra" wide>
              {endereco(project)}
            </Field>
          </Fields>
        </Section>
        <Section title="Contrato vinculado">
          {project.contract ? (
            <EntityList card>
              <ContractEntityRow contract={project.contract} first />
            </EntityList>
          ) : (
            <EmptyLine>Sem contrato vinculado.</EmptyLine>
          )}
        </Section>
        <FilteredSection
          filter={taskFilter}
          label="Tarefas do fluxo"
          searchIn="tarefa, fase, responsável"
          subtitle={privateName('project', project.id, project.name)}
          aside={tasks.length ? `${done}/${tasks.length}` : undefined}
          fallback={
            tasksQuery.isLoading ? (
              <EmptyLine>Carregando tarefas…</EmptyLine>
            ) : tasksQuery.isError ? (
              <EmptyLine>Não foi possível carregar as tarefas.</EmptyLine>
            ) : tasks.length ? null : (
              <EmptyLine icon={ListChecks}>Nenhuma tarefa no fluxo ainda.</EmptyLine>
            )
          }
        >
          {(shown, highlight, noteOf) => (
            <EntityList>
              {shown.map((task, i) => (
                <TaskRow key={task.id} task={task} first={i === 0} highlight={highlight} note={noteOf(task)} />
              ))}
            </EntityList>
          )}
        </FilteredSection>
        <Financeiro project={project} />
      </WindowBody>
      <WindowFooter>
        <FooterButton data-ficha={`diario:${project.id}`} onClick={() => openDetail({ kind: 'diario', id: project.id })}>
          <BookOpen aria-hidden="true" />
          Abrir Diário do Projeto
        </FooterButton>
        {canEdit ? (
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
        ) : null}
      </WindowFooter>

      {editando ? <EditarProjeto project={project} onClose={() => setEditando(false)} /> : null}
    </>
  )
}

export default function ProjetoFicha({ id }: { id: string }) {
  const query = useProjectDetail(id)
  return <WindowQuery query={query}>{(project) => <Conteudo project={project} />}</WindowQuery>
}
