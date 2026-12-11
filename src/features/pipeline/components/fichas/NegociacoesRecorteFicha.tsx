import { useMemo } from 'react'
import { ArrowUpRight, Calendar, Inbox } from 'lucide-react'
import {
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
  type FilterDim,
  type ListFilterConfig,
  type ScreenMap,
} from '@/components/shared/detail-window'
import { plural } from '@/features/financial/components/fichas/rows'
import { useCollaborators } from '@/features/team/hooks'
import { FUNNEL_STAGE, LEAD_ORIGIN } from '@/lib/enums'
import { formatCurrencyWhole, formatDayMonth } from '@/lib/format'
import { cmpDate, cmpText, singleMapped } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useNegotiationRecorteRows } from '../../hooks'
import {
  daysStalled,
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

  FILTRO DA LISTA (prototypes/janelas-filtro-v2.html): com mais de 5 linhas, a
  barra com a busca (negociação, cliente, responsável) e os menus Etapa (nas
  fechadas, Resultado: Ganha · Perdida) · Responsável · Origem, e Tipo de
  serviço em "Mais". Ordena por valor (padrão), tempo parada, previsão de
  fechamento e nome — as duas do meio aparecem na linha quando escolhidas. O
  rodapé leva a busca, o responsável, a origem e o resultado (o que o Pipeline
  entende); etapa e tipo de serviço, não.
*/
const CLOSED = new Set(['ganhas', 'perdidas', 'fechadas'])

function filterConfig(def: NegRecorteDef, now: Date): ListFilterConfig<NegotiationRow> {
  const first: FilterDim<NegotiationRow> = CLOSED.has(def.kind)
    ? {
        key: 'resultado',
        label: 'Resultado',
        many: 'resultados',
        get: (row) => row.status,
        options: [
          { value: 'won', label: 'Ganha', tone: 'emerald' },
          { value: 'lost', label: 'Perdida', tone: 'rose' },
        ],
      }
    : {
        key: 'etapa',
        label: 'Etapa',
        many: 'etapas',
        get: (row) => row.funnel_stage,
        options: Object.entries(FUNNEL_STAGE).map(([value, label]) => ({ value, label })),
      }
  return {
    noun: ['negociação', 'negociações'],
    text: (row) => [row.name, row.client?.name, row.owner?.name],
    money: (row) => row.estimated_value ?? 0,
    dims: [
      first,
      {
        key: 'resp',
        label: 'Responsável',
        many: 'pessoas',
        get: (row) => (row.owner ? { value: row.owner.id, label: row.owner.name } : null),
      },
      {
        key: 'origem',
        label: 'Origem',
        many: 'origens',
        get: (row) => row.origin,
        options: Object.entries(LEAD_ORIGIN).map(([value, label]) => ({ value, label })),
      },
      {
        key: 'servico',
        label: 'Tipo de serviço',
        many: 'tipos',
        get: (row) => row.services.flatMap((service) => (service.type ? [{ value: service.type.key, label: service.type.label }] : [])),
      },
    ],
    sorts: [
      {
        key: 'valor',
        label: 'Valor',
        dir: 'maior primeiro',
        cmp: (a, b) => (b.estimated_value ?? 0) - (a.estimated_value ?? 0),
      },
      {
        key: 'parado',
        label: 'Parado há',
        dir: 'mais tempo primeiro',
        cmp: (a, b) => daysStalled(b, now) - daysStalled(a, now),
        note: (row) => `parada há ${plural(daysStalled(row, now), 'dia', 'dias')}`,
      },
      {
        key: 'previsao',
        label: 'Previsão de fechamento',
        dir: 'mais próxima primeiro',
        cmp: (a, b) => cmpDate(a.expected_close_date, b.expected_close_date),
        note: (row) => (row.expected_close_date ? `fecha em ${formatDayMonth(row.expected_close_date)}` : 'sem previsão'),
      },
      { key: 'nome', label: 'Nome', dir: 'A a Z', cmp: (a, b) => cmpText(a.name, b.name) },
    ],
  }
}

/* O Pipeline entende `responsavel`, `origem` e o `status` ganhas/perdidas. */
const SCREEN_MAP: ScreenMap = {
  params: {
    resp: 'responsavel',
    origem: 'origem',
    resultado: singleMapped('status', { won: 'ganhas', lost: 'perdidas' }),
  },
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
  const screen = negRecorteScreen(def, today)
  const mixed = def.kind === 'fechadas'
  const now = useMemo(() => new Date(), [])
  const filter = useListFilter('lista', rows, filterConfig(def, now))

  return (
    <>
      <WindowHeader title={title.title} meta={<MetaItem icon={Calendar}>{negRecorteSubtitle(def, today)}</MetaItem>} />
      <FilteredCut
        filter={filter}
        label="Negociações"
        searchIn="negociação, cliente, responsável"
        subtitle={title.title}
        summary={
          <CutSummary>
            <CutNumber
              label={negRecorteLabel(def)}
              value={formatCurrencyWhole(total)}
              dica={
                def.kind === 'ganhas' || def.kind === 'perdidas'
                  ? 'jr-neg-ganho'
                  : def.kind === 'fechadas'
                    ? 'jr-neg-fechado'
                    : 'jr-neg-ativas'
              }
            />
            <CutNumber small label="Quantidade" value={plural(rows.length, 'negociação', 'negociações')} />
          </CutSummary>
        }
        empty={<EmptyLine icon={Inbox}>Nenhuma negociação neste recorte.</EmptyLine>}
      >
        {(shown, highlight, noteOf) => (
          <EntityList>
            {shown.map((row, i) => (
              <NegotiationEntityRow
                key={row.id}
                negotiation={row}
                first={i === 0}
                showStatus={mixed}
                highlight={highlight}
                note={noteOf(row)}
              />
            ))}
          </EntityList>
        )}
      </FilteredCut>
      <WindowFooter>
        <FooterButton onClick={() => goTo(filter.screenHref(screen.href, SCREEN_MAP))}>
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
