import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
  CritInline,
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FooterButton,
  MetaItem,
  WindowBody,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { plural } from '@/features/financial/components/fichas/rows'
import { useProjectSummary } from '@/features/projects/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { todayLocal } from '@/lib/period'
import { useActivityRecorteRows } from '../../hooks'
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
*/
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
          <EntityList>
            {ordered.map((row, i) => (
              <ActivityEntityRow
                key={row.id}
                activity={row}
                first={i === 0}
                byCompletion={byCompletion}
                showPerson={!def.collaboratorId}
              />
            ))}
          </EntityList>
        )}
      </WindowBody>
      <WindowFooter>
        <FooterButton onClick={() => goTo(screen.href)}>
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
