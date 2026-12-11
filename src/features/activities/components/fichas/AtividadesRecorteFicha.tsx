import { privateName } from '@/lib/privacy'
import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import { useLocation } from 'react-router'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredCut,
  FooterButton,
  MetaItem,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
  type FilterSort,
  type ListFilterConfig,
  type ScreenMap,
} from '@/components/shared/detail-window'
import { plural } from '@/features/financial/components/fichas/rows'
import { useProjectSummary } from '@/features/projects/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { PRIORITY_LEVEL, labelOf, type PriorityLevel } from '@/lib/enums'
import { formatDayMonth } from '@/lib/format'
import { cmpDate, cmpText } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useActivityRecorteRows } from '../../hooks'
import { isOverdue } from '../../list'
import {
  atvRecorteScreen,
  atvRecorteSubtitle,
  atvRecorteTitle,
  parseAtvRecorte,
  type AtvRecorteDef,
} from '../../recortes'
import type { ActivityRow } from '../../types'
import ActivityEntityRow from './ActivityEntityRow'

/*
  RECORTE DE ATIVIDADES — "a lista por trás de um número" (prototypes/
  janelas.html, `vRecorte`), no formato do recorte financeiro. Abre dos
  cartões de Minhas Atividades, do Relatório de Produtividade e do ladrilho
  "Atividades atrasadas" do Painel Executivo; o id é lido por
  src/features/activities/recortes.ts.

  O resumo mostra a quantidade e, nas concluídas, o tempo somado (a métrica que
  o Relatório mostra ao lado). Cada linha abre a ficha da atividade.

  FILTRO DA LISTA (prototypes/janelas-filtro-v2.html): com mais de 5 linhas, a
  barra com a busca (descrição, responsável, projeto) e os menus Status (com o
  interruptor "Só com prazo vencido") · Responsável · Projeto. Ordena por prazo
  (o mais próximo primeiro, padrão), prazo distante, prioridade e descrição;
  nas concluídas o padrão é a data da conclusão, a mais recente primeiro. O
  rodapé leva busca, status, responsável e projeto — o que Atividades (ou o
  Relatório de Produtividade) entende.
*/

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

const STATUS_PARAM: Record<string, string> = {
  not_started: 'nao-iniciadas',
  in_progress: 'em-andamento',
  completed: 'concluidas',
}

function filterConfig(byCompletion: boolean): ListFilterConfig<ActivityRow> {
  const prazo = (row: ActivityRow) => `prazo ${formatDayMonth(row.end_date)}`
  const sorts: FilterSort<ActivityRow>[] = [
    {
      key: 'prazo',
      label: 'Prazo',
      dir: 'mais próximo primeiro',
      cmp: (a, b) => cmpDate(a.end_date, b.end_date),
      note: byCompletion ? prazo : undefined,
    },
    {
      key: 'prazo-desc',
      label: 'Prazo',
      dir: 'mais distante primeiro',
      cmp: (a, b) => cmpDate(b.end_date, a.end_date),
      note: byCompletion ? prazo : undefined,
    },
    {
      key: 'prioridade',
      label: 'Prioridade',
      dir: 'urgente primeiro',
      cmp: (a, b) =>
        (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || cmpDate(a.end_date, b.end_date),
      note: (row) => `prioridade ${labelOf(PRIORITY_LEVEL, row.priority as PriorityLevel).toLowerCase()}`,
    },
    { key: 'descricao', label: 'Descrição', dir: 'A a Z', cmp: (a, b) => cmpText(a.description, b.description) },
  ]
  if (byCompletion) {
    sorts.unshift({
      key: 'concluida',
      label: 'Concluída em',
      dir: 'mais recente primeiro',
      cmp: (a, b) => cmpText(b.completed_at, a.completed_at),
    })
  }
  return {
    noun: ['atividade', 'atividades'],
    text: (row) => [row.description, row.collaborator?.name, row.project?.name],
    dims: [
      {
        key: 'status',
        label: 'Status',
        many: 'status',
        get: (row) => row.status,
        options: [
          { value: 'not_started', label: 'Não iniciada', tone: 'neutral' },
          { value: 'in_progress', label: 'Em andamento', tone: 'blue' },
          { value: 'completed', label: 'Concluída', tone: 'emerald' },
        ],
        toggle: { key: 'late', label: 'Só com prazo vencido', chip: 'Prazo vencido', test: (row) => isOverdue(row) },
      },
      {
        key: 'resp',
        label: 'Responsável',
        many: 'pessoas',
        get: (row) => (row.collaborator ? { value: row.collaborator.id, label: row.collaborator.name } : null),
      },
      {
        key: 'projeto',
        label: 'Projeto',
        many: 'projetos',
        none: 'projeto',
        get: (row) =>
          row.project ? { value: row.project.id, label: privateName('project', row.project.id, row.project.name) } : null,
      },
    ],
    sorts,
  }
}

/*
  O que cada tela de destino entende. Atividades: `status` (um só, ou
  "Atrasadas" com o interruptor sozinho), `responsavel` (com `todos=1`, senão a
  tela mostra só as de quem olha) e `projeto`. O Relatório: `colaborador` e
  `projeto`.
*/
function screenMap(href: string): ScreenMap {
  if (href.startsWith('/RelatorioProdutividade')) return { params: { resp: 'colaborador', projeto: 'projeto' } }
  /* O Painel Executivo não entende nenhum filtro da lista. */
  if (href.startsWith('/DashboardExecutivo')) return { q: false }
  return {
    params: {
      status: (values, toggle) => {
        if (toggle) return values.length ? null : { status: 'atrasadas' }
        return values.length === 1 && STATUS_PARAM[values[0]] ? { status: STATUS_PARAM[values[0]] } : null
      },
      resp: (values) => (values.length === 1 ? { responsavel: values[0], todos: '1' } : null),
      projeto: 'projeto',
    },
  }
}

function useScopeName(def: AtvRecorteDef | null): string | null {
  const { data: collaborators } = useCollaborators()
  const projectQuery = useProjectSummary(def?.projectId ?? null)
  if (!def) return null
  const names = [
    def.collaboratorId ? (collaborators?.find((c) => c.id === def.collaboratorId)?.name ?? null) : null,
    def.projectId && projectQuery.data ? privateName('project', projectQuery.data.id, projectQuery.data.name) : null,
  ].filter(Boolean)
  return names.length ? names.join(' · ') : null
}

export function useAtividadesRecorteLabel(id: string): DetailLabel | null {
  const def = useMemo(() => parseAtvRecorte(id), [id])
  const scope = useScopeName(def)
  if (!def) return null
  return atvRecorteTitle(def, todayLocal(), scope)
}

function hours(total: number): string {
  return `${Math.round((total / 60) * 10) / 10}h`
}

function Conteudo({ def, rows, today }: { def: AtvRecorteDef; rows: ActivityRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const { pathname } = useLocation()
  const scope = useScopeName(def)
  const title = atvRecorteTitle(def, today, scope)
  const screen = atvRecorteScreen(def, today)
  const byCompletion = def.kind === 'concluidas' || def.kind === 'executadas' || def.kind === 'executadas-atrasadas'
  const totalMinutes = rows.reduce((acc, row) => acc + (row.total_minutes ?? 0), 0)
  const ordered = byCompletion
    ? [...rows].sort((a, b) => ((b.completed_at ?? '') > (a.completed_at ?? '') ? 1 : -1))
    : rows
  const filter = useListFilter('lista', ordered, filterConfig(byCompletion))

  return (
    <>
      <WindowHeader title={title.title} meta={<MetaItem icon={Calendar}>{atvRecorteSubtitle(def, today)}</MetaItem>} />
      <FilteredCut
        filter={filter}
        label="Atividades"
        searchIn="descrição, responsável, projeto"
        subtitle={title.title}
        summary={
          <CutSummary>
            <CutNumber
              label={def.kind === 'atrasadas' ? <CritInline>Em atraso</CritInline> : 'Quantidade'}
              value={plural(rows.length, 'atividade', 'atividades')}
              dica={def.kind === 'atrasadas' ? 'jr-ativ-atraso' : undefined}
              dicaLabel="Em atraso"
            />
            {byCompletion ? <CutNumber small label="Tempo total" value={hours(totalMinutes)} dica="jr-ativ-tempo" /> : null}
          </CutSummary>
        }
        empty={<EmptyLine icon={Inbox}>Nenhuma atividade neste recorte.</EmptyLine>}
      >
        {(shown, highlight, noteOf) => (
          <EntityList>
            {shown.map((row, i) => (
              <ActivityEntityRow
                key={row.id}
                activity={row}
                first={i === 0}
                byCompletion={byCompletion}
                showPerson={!def.collaboratorId}
                highlight={highlight}
                note={noteOf(row)}
              />
            ))}
          </EntityList>
        )}
      </FilteredCut>
      {/* Omitido quando a janela já está sobre a tela de destino (o Painel
          Executivo não manda para o próprio Painel Executivo). */}
      {pathname === screen.href.split('?')[0] ? null : (
        <WindowFooter>
          <FooterButton onClick={() => goTo(filter.screenHref(screen.href, screenMap(screen.href)))}>
            {screen.label}
            <ArrowUpRight aria-hidden="true" />
          </FooterButton>
        </WindowFooter>
      )}
    </>
  )
}

export default function AtividadesRecorteFicha({ id }: { id: string }) {
  const today = todayLocal()
  const def = useMemo(() => parseAtvRecorte(id), [id])
  const query = useActivityRecorteRows(def, today)
  if (!def) return <WindowError onRetry={() => undefined} />
  return <WindowQuery query={query}>{(rows) => <Conteudo def={def} rows={rows} today={today} />}</WindowQuery>
}
