import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredSection,
  FooterButton,
  MetaItem,
  WindowBody,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
  type ListFilterConfig,
} from '@/components/shared/detail-window'
import { plural } from '@/features/financial/components/fichas/rows'
import { useProjectSummary } from '@/features/projects/hooks'
import { useCollaborators } from '@/features/team/hooks'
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
  cartões de Minhas Atividades e do Relatório de Produtividade; o id é lido por
  src/features/activities/recortes.ts.

  O resumo mostra a quantidade e, nas concluídas, o tempo somado (a métrica que
  o Relatório mostra ao lado). Cada linha abre a ficha da atividade.

  FILTRO DA LISTA (prototypes/janelas-filtro.html): com mais de 5 linhas, a
  faixa com a busca (descrição, responsável, projeto); em "abertas", também os
  chips Abertas · Não iniciadas · Em andamento · Atrasadas, com as chaves do
  `status` de Atividades — o rodapé leva busca e chip para a tela.
*/

function filterConfig(def: AtvRecorteDef): ListFilterConfig<ActivityRow> {
  return {
    text: (row) => [row.description, row.collaborator?.name, row.project?.name],
    chips:
      def.kind === 'abertas'
        ? [
            { key: 'abertas', label: 'Abertas', test: () => true },
            { key: 'nao-iniciadas', label: 'Não iniciadas', tone: 'neutral', test: (row) => row.status === 'not_started' },
            { key: 'em-andamento', label: 'Em andamento', tone: 'blue', test: (row) => row.status === 'in_progress' },
            { key: 'atrasadas', label: 'Atrasadas', tone: 'rose', test: (row) => isOverdue(row) },
          ]
        : undefined,
  }
}
function useScopeName(def: AtvRecorteDef | null): string | null {
  const { data: collaborators } = useCollaborators()
  const projectQuery = useProjectSummary(def?.projectId ?? null)
  if (!def) return null
  const names = [
    def.collaboratorId ? (collaborators?.find((c) => c.id === def.collaboratorId)?.name ?? null) : null,
    def.projectId ? (projectQuery.data?.name ?? null) : null,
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
  const scope = useScopeName(def)
  const title = atvRecorteTitle(def, today, scope)
  const screen = atvRecorteScreen(def, today)
  const byCompletion = def.kind === 'concluidas' || def.kind === 'executadas' || def.kind === 'executadas-atrasadas'
  const totalMinutes = rows.reduce((acc, row) => acc + (row.total_minutes ?? 0), 0)
  const ordered = byCompletion
    ? [...rows].sort((a, b) => ((b.completed_at ?? '') > (a.completed_at ?? '') ? 1 : -1))
    : rows
  const filter = useListFilter('lista', ordered, filterConfig(def))

  return (
    <>
      <WindowHeader title={title.title} meta={<MetaItem icon={Calendar}>{atvRecorteSubtitle(def, today)}</MetaItem>} />
      <WindowBody>
        <CutSummary>
          <CutNumber
            label={def.kind === 'atrasadas' ? <CritInline>Em atraso</CritInline> : 'Quantidade'}
            value={plural(rows.length, 'atividade', 'atividades')}
          />
          {byCompletion ? <CutNumber small label="Tempo total" value={hours(totalMinutes)} /> : null}
        </CutSummary>
        {rows.length === 0 ? (
          <EmptyLine icon={Inbox}>Nenhuma atividade neste recorte.</EmptyLine>
        ) : (
          <FilteredSection
            filter={filter}
            label="Atividades"
            searchIn="descrição, responsável, projeto"
            noun={['atividade', 'atividades']}
          >
            {(shown, highlight) => (
              <EntityList>
                {shown.map((row, i) => (
                  <ActivityEntityRow
                    key={row.id}
                    activity={row}
                    first={i === 0}
                    byCompletion={byCompletion}
                    showPerson={!def.collaboratorId}
                    highlight={highlight}
                  />
                ))}
              </EntityList>
            )}
          </FilteredSection>
        )}
      </WindowBody>
      <WindowFooter>
        <FooterButton
          onClick={() => goTo(filter.screenHref(screen.href, { withStatus: screen.href.startsWith('/Atividades') }))}
        >
          {screen.label}
          <ArrowUpRight aria-hidden="true" />
        </FooterButton>
      </WindowFooter>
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
