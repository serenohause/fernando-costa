import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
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
  type ListFilterChip,
  type ListFilterConfig,
} from '@/components/shared/detail-window'
import { plural } from '@/features/financial/components/fichas/rows'
import { useCollaborators } from '@/features/team/hooks'
import { FUNNEL_STAGE } from '@/lib/enums'
import { formatCurrencyWhole } from '@/lib/format'
import { todayLocal } from '@/lib/period'
import { useNegotiationRecorteRows } from '../../hooks'
import {
  negRecorteLabel,
  negRecorteScreen,
  negRecorteSubtitle,
  negRecorteTitle,
  parseNegRecorte,
  type NegRecorteDef,
} from '../../recortes'
import type { NegotiationRow } from '../../types'
import NegotiationEntityRow from './NegotiationEntityRow'

/*
  RECORTE DE NEGOCIAÇÕES — "a lista por trás de um número" (prototypes/
  janelas.html, `vRecorte`), no formato do recorte financeiro: título e
  subtítulo, o total e a quantidade, as linhas (cada uma abre a ficha da
  negociação na mesma janela) e a saída para o Pipeline.

  O id é lido por src/features/pipeline/recortes.ts. O Painel Comercial e os
  cartões do topo do Pipeline abrem daqui.

  FILTRO DA LISTA (prototypes/janelas-filtro.html): com mais de 5 linhas, a
  faixa com a busca (negociação, cliente, responsável); nas ativas, paradas e
  em risco, chips por etapa do funil; nas fechadas, Todas · Ganhas · Perdidas.
  O Pipeline não tem chip por etapa, então o rodapé leva só a busca.
*/
function chipsFor(def: NegRecorteDef): ListFilterChip<NegotiationRow>[] | undefined {
  if (def.kind === 'ativas' || def.kind === 'paradas' || def.kind === 'risco') {
    return [
      { key: 'todas', label: 'Todas', test: () => true },
      ...(Object.entries(FUNNEL_STAGE) as [string, string][]).map(([stage, label]) => ({
        key: stage,
        label,
        test: (row: NegotiationRow) => row.funnel_stage === stage,
      })),
    ]
  }
  if (def.kind === 'fechadas') {
    return [
      { key: 'todas', label: 'Todas', test: () => true },
      { key: 'ganhas', label: 'Ganhas', tone: 'emerald', test: (row) => row.status === 'won' },
      { key: 'perdidas', label: 'Perdidas', tone: 'rose', test: (row) => row.status === 'lost' },
    ]
  }
  return undefined
}

function filterConfig(def: NegRecorteDef): ListFilterConfig<NegotiationRow> {
  return {
    text: (row) => [row.name, row.client?.name, row.owner?.name],
    money: (row) => row.estimated_value ?? 0,
    chips: chipsFor(def),
  }
}
function useOwnerName(def: NegRecorteDef | null): string | null {
  const { data } = useCollaborators()
  if (!def?.ownerId) return null
  return data?.find((c) => c.id === def.ownerId)?.name ?? null
}

export function useNegociacoesRecorteLabel(id: string): DetailLabel | null {
  const def = useMemo(() => parseNegRecorte(id), [id])
  const owner = useOwnerName(def)
  if (!def) return null
  return negRecorteTitle(def, todayLocal(), owner)
}

function Conteudo({ def, rows, today }: { def: NegRecorteDef; rows: NegotiationRow[]; today: string }) {
  const { goTo } = useDetailWindow()
  const owner = useOwnerName(def)
  const title = negRecorteTitle(def, today, owner)
  const total = rows.reduce((acc, row) => acc + (row.estimated_value ?? 0), 0)
  const screen = negRecorteScreen(def)
  const mixed = def.kind === 'fechadas'
  const filter = useListFilter('lista', rows, filterConfig(def))

  return (
    <>
      <WindowHeader title={title.title} meta={<MetaItem icon={Calendar}>{negRecorteSubtitle(def, today)}</MetaItem>} />
      <WindowBody>
        <CutSummary>
          <CutNumber label={negRecorteLabel(def)} value={formatCurrencyWhole(total)} />
          <CutNumber small label="Quantidade" value={plural(rows.length, 'negociação', 'negociações')} />
        </CutSummary>
        {rows.length === 0 ? (
          <EmptyLine icon={Inbox}>Nenhuma negociação neste recorte.</EmptyLine>
        ) : (
          <FilteredSection
            filter={filter}
            label="Negociações"
            searchIn="negociação, cliente, responsável"
            noun={['negociação', 'negociações']}
          >
            {(shown, highlight) => (
              <EntityList>
                {shown.map((row, i) => (
                  <NegotiationEntityRow
                    key={row.id}
                    negotiation={row}
                    first={i === 0}
                    showStatus={mixed}
                    highlight={highlight}
                  />
                ))}
              </EntityList>
            )}
          </FilteredSection>
        )}
      </WindowBody>
      <WindowFooter>
        <FooterButton onClick={() => goTo(filter.screenHref(screen.href))}>
          {screen.label}
          <ArrowUpRight aria-hidden="true" />
        </FooterButton>
      </WindowFooter>
    </>
  )
}

export default function NegociacoesRecorteFicha({ id }: { id: string }) {
  const today = todayLocal()
  const def = useMemo(() => parseNegRecorte(id), [id])
  const query = useNegotiationRecorteRows(def, today)
  if (!def) return <WindowError onRetry={() => undefined} />
  return <WindowQuery query={query}>{(rows) => <Conteudo def={def} rows={rows} today={today} />}</WindowQuery>
}
