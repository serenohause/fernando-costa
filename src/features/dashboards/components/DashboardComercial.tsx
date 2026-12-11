import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown,
  Award,
  ChartColumn,
  CircleCheck,
  Filter,
  Hourglass,
  TriangleAlert,
} from 'lucide-react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import ErrorState from '@/components/shared/ErrorState'
import { FilterBar, PeriodPicker, useFilterParams } from '@/components/shared/filter-bar'
import { Skeleton } from '@/components/ui/skeleton'
import { useMenuPermissions } from '@/features/auth/hooks'
import ClientLink from '@/features/crm/components/ClientLink'
import { FUNNEL_STAGE, labelOf } from '@/lib/enums'
import { createPageUrl } from '@/lib/page-url'
import { presetToPeriod, todayLocal } from '@/lib/period'
import { cn } from '@/lib/utils'
import type { NegotiationRow } from '@/features/pipeline/types'
import { useCommercialDashboard } from '../hooks'
import { commercialDrilldown } from '../list'
import { deltaOrNoBase, NO_BASE, type WonLostPoint } from '../commercial'
import { formatBRL, formatBRLShort, resultTitle, sixMonthsCaption, type Delta } from '../overview'
import type { CommercialDrilldown } from '../types'
import DeltaText from './DeltaText'
import GroupedBarChart, { type BarSeries } from './GroupedBarChart'
import NegociacoesDrillDown from './NegociacoesDrillDown'
import { TipRow, TipTitle, usePanelTip } from './PanelTip'

/*
  "PAINEL COMERCIAL" — o redesenho aprovado em prototypes/paineis.html (tela
  #comercial), que para esta tela substitui projeto-original/ como fonte da
  verdade visual.

  DOIS BLOCOS, separados por uma linha, cada um dizendo o que o filtro alcança:

  A. "Funil agora" — independe do período. KPIs com "vs 30 dias atrás" (o funil
     reconstruído do histórico de etapa), funil por etapa com o "% avançam"
     entre as barras, e a lista de paradas +30 dias.
  B. "Resultado de <período>" — segue o PeriodPicker. Ganhas, perdidas,
     conversão e tempo de fechamento comparados pela `comparisonWindow` (mesmo
     período do mês anterior em Este mês; período anterior de mesmo tamanho
     nos outros recortes), e o gráfico "Ganho x perdido" dos seis meses que
     terminam no mês do período.

  No celular (< 48rem) listas antes de gráficos: a lista de paradas sobe para
  antes do funil (`order` do protótipo: m-late = 10), e a tabela vira cartões.

  NENHUMA CONTA MORA AQUI: tudo sai de `useCommercialDashboard`, e as contas
  novas de commercial.ts, cada uma com a decisão escrita ao lado.

  AS GAVETAS DO ORIGINAL CONTINUAM nos KPIs que são conjunto de negociações
  (ativas, valor em negociação, em risco, ganhas, perdidas) e em cada barra do
  funil (as ativas daquela etapa). Ticket médio, conversão e tempo são médias —
  não têm lista para abrir.

  PERMISSÃO: esta tela não escreve nada. A RLS de `negotiations` e de
  `negotiation_stage_history` é leitura larga para colaborador ativo
  (migrations 0024 e 0142); quem tira Arquiteto e Estagiário desta página é o
  roteamento. A linha da lista de paradas só vira porta para a tela de
  Negociações quando a pessoa tem o menu do pipeline — mesmo critério de
  ClientLink.tsx.
*/

/* O recorte dos painéis: sem busca, sem "Todo o período" e sem "Próximos";
   padrão "Este mês", na URL. */
const PANEL_PERIOD_OPTIONS = { future: false, all: false }
const NO_FIELDS = z.object({})
const NO_DEFAULTS = {}

const REF_30 = 'vs 30 dias atrás'

/* Os títulos da gaveta, um por KPI clicável. */
const DRILLDOWN_TITLES: Partial<Record<CommercialDrilldown, string>> = {
  ativas: 'Negociações Ativas',
  valor_em_negociacao: 'Valor Total em Negociação',
  em_risco: 'Negociações em Risco',
  ganhas: 'Negociações Ganhas',
  perdidas: 'Negociações Perdidas',
}

const MONTH_SCOPED = new Set<CommercialDrilldown>(['ganhas', 'perdidas'])
const FUNNEL_NOW_SUBTITLE = 'Exibindo o funil atual — independe do período selecionado'

type DrillDownState = {
  isOpen: boolean
  negotiations: NegotiationRow[]
  title: string
  subtitle: string
}

const CLOSED_DRILLDOWN: DrillDownState = { isOpen: false, negotiations: [], title: '', subtitle: '' }

const WON_LOST_SERIES: BarSeries<WonLostPoint>[] = [
  { key: 'won', label: 'Ganho', fill: 'var(--color-chart-sky)', swatch: 'bg-chart-sky', value: (d) => d.won },
  { key: 'lost', label: 'Perdido', fill: 'var(--color-chart-slate)', swatch: 'bg-chart-slate', value: (d) => d.lost },
]

export default function DashboardComercial() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const today = todayLocal()
  const periodDefault = useMemo(() => presetToPeriod('este-mes', today), [today])
  const periodConfig = useMemo(
    () => ({ default: periodDefault, options: PANEL_PERIOD_OPTIONS }),
    [periodDefault],
  )
  const filter = useFilterParams(NO_FIELDS, NO_DEFAULTS, periodConfig)
  const picked = filter.period ?? periodDefault
  /* "Personalizado" ainda sem data não recorta: segue o padrão até o primeiro
     dia ser escolhido. */
  const period = picked.k === 'custom' && !picked.from ? periodDefault : picked
  const [drillDown, setDrillDown] = useState<DrillDownState>(CLOSED_DRILLDOWN)

  const {
    comparison,
    negotiations,
    funnel,
    previousFunnel,
    stages,
    conversion,
    stalled,
    closing,
    result,
    previousResult,
    wonLost,
    loading,
    isError,
    error,
  } = useCommercialDashboard(period)

  const canPipeline = useMenuPermissions('pipeline').canView
  const { bind: bindFunnelTip, node: funnelTipNode } = usePanelTip()

  /* "dezembro/2026", "últimos 7 dias" — o título do bloco B e o subtítulo das
     gavetas do período. */
  const periodShort = comparison.periodName
  const monthName = format(
    new Date(comparison.period.year, comparison.period.month, 1),
    'MMMM',
    { locale: ptBR },
  )
  const resultScope =
    comparison.kind !== 'month'
      ? comparison.rangeLabel
      : comparison.inProgress
        ? `${monthName} até ${comparison.cutoffLabel}`
        : `${monthName} inteiro`
  const resultSubtitle = `Segue o período selecionado · ${resultScope}, ${comparison.comparedLong}`
  const refPrev = comparison.reference
  const inProgressMonth = wonLost.find((point) => point.inProgress)

  const openDrillDown = (kind: CommercialDrilldown) => {
    setDrillDown({
      isOpen: true,
      negotiations: commercialDrilldown(kind, negotiations, closing),
      title: DRILLDOWN_TITLES[kind] ?? '',
      subtitle: MONTH_SCOPED.has(kind) ? `Exibindo negociações de ${periodShort}` : FUNNEL_NOW_SUBTITLE,
    })
  }

  const openStage = (stage: NegotiationRow['funnel_stage'], label: string) => {
    setDrillDown({
      isOpen: true,
      negotiations: negotiations.filter(
        (negotiation) => negotiation.status === 'active' && negotiation.funnel_stage === stage,
      ),
      title: `Negociações Ativas · ${label}`,
      subtitle: FUNNEL_NOW_SUBTITLE,
    })
  }

  const maxStage = Math.max(0, ...stages.map((s) => s.count))
  const atRisk = funnel.atRiskCount > 0

  /* Conversão e tempo sem fechamento são "—": sem número, não há delta. */
  const conversionDelta: Delta =
    result.conversion == null
      ? NO_BASE
      : deltaOrNoBase(result.conversion, previousResult.conversion, { kind: 'pp' })
  const closeDaysDelta: Delta =
    result.closeDays == null
      ? NO_BASE
      : deltaOrNoBase(result.closeDays, previousResult.closeDays, { kind: 'days', goodWhen: 'down' })

  return (
    <div>
      {/* Cabeçalho: título à esquerda, o período à direita a partir de lg. */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-bold leading-8 tracking-tight text-foreground">
            Painel Comercial
          </h1>
          <p className="mt-1 text-muted-foreground">Pipeline, conversão e performance de vendas</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 max-sm:flex-col max-sm:items-stretch">
          <FilterBar label="Período do Painel Comercial">
            <PeriodPicker
              value={picked}
              onChange={filter.setPeriod}
              options={PANEL_PERIOD_OPTIONS}
              maxMonth={{ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }}
              dateBy="por data de fechamento"
              today={today}
              dataTour="commercial-period"
            />
          </FilterBar>
        </div>
      </div>

      {isError ? (
        <ErrorState
          title="Não foi possível carregar o painel"
          description="Os números do painel comercial não puderam ser lidos agora."
          error={error}
          onRetry={() => {
            void queryClient.invalidateQueries()
          }}
        />
      ) : (
        <div>
          {/* ── A. FUNIL AGORA ─────────────────────────────────────────── */}
          <section aria-labelledby="z-a">
            <ZoneHead
              id="z-a"
              icon={<Filter className={ZONE_ICON} aria-hidden="true" />}
              title="Funil agora"
              subtitle="Posição atual do funil — independe do período selecionado"
            />
            <div className={STACK}>
              <div
                data-tour="commercial-funnel"
                className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1.5fr_1fr_1fr] lg:gap-4"
              >
                <Kpi
                  loading={loading.funnel}
                  label="Negociações ativas"
                  value={funnel.activeCount}
                  delta={deltaOrNoBase(funnel.activeCount, previousFunnel?.active ?? null, { kind: 'abs' })}
                  reference={REF_30}
                  onClick={() => openDrillDown('ativas')}
                />
                <Kpi
                  loading={loading.funnel}
                  hero
                  label="Valor em negociação"
                  value={formatBRL(funnel.totalValue)}
                  delta={deltaOrNoBase(funnel.totalValue, previousFunnel?.value ?? null)}
                  reference={REF_30}
                  onClick={() => openDrillDown('valor_em_negociacao')}
                />
                <Kpi
                  loading={loading.funnel}
                  label="Ticket médio"
                  value={formatBRL(funnel.averageTicket)}
                  delta={deltaOrNoBase(funnel.averageTicket, previousFunnel?.ticket ?? null)}
                  reference={REF_30}
                />
                <Kpi
                  loading={loading.funnel}
                  className="max-lg:col-span-2"
                  label={
                    <>
                      Em risco{' '}
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 text-[0.6875rem] font-semibold tracking-wider uppercase',
                          atRisk ? 'text-status-warn-ink' : 'text-status-ok-ink',
                        )}
                      >
                        {atRisk ? (
                          <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <CircleCheck className="size-3 shrink-0" aria-hidden="true" />
                        )}
                        {atRisk ? 'Atenção' : 'Em dia'}
                      </span>
                    </>
                  }
                  value={
                    <>
                      {funnel.atRiskCount}
                      <Small>prazo vencido</Small>
                    </>
                  }
                  delta={deltaOrNoBase(funnel.atRiskCount, previousFunnel?.atRisk ?? null, {
                    kind: 'abs',
                    goodWhen: 'down',
                  })}
                  reference={REF_30}
                  onClick={() => openDrillDown('em_risco')}
                />
              </div>

              {/* FUNIL POR ETAPA — último no celular */}
              <section
                aria-labelledby="h-funnel"
                className={cn(CARD, 'max-md:order-10')}
                data-tour="commercial-stages"
              >
                <div className={CARD_HEAD}>
                  <div>
                    <h2 id="h-funnel" className={CARD_TITLE}>
                      <Filter className={CARD_TITLE_ICON} aria-hidden="true" />
                      Funil por etapa
                    </h2>
                    <p className={CARD_SUB}>
                      Quantidade e valor em cada etapa; entre as barras, quanto avança para a etapa
                      seguinte (últimos 12 meses)
                    </p>
                  </div>
                </div>
                <div className={CARD_BODY}>
                  {loading.stages ? (
                    <div className="space-y-3">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                      ))}
                    </div>
                  ) : (
                    <ol className="m-0 list-none p-0">
                      {stages.map((s, i) => {
                        const conv = conversion[i]
                        const next = stages[i + 1]
                        const open = () => openStage(s.stage, s.label)
                        return (
                          <Fragment key={s.stage}>
                            <li
                              tabIndex={0}
                              onClick={open}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault()
                                  open()
                                }
                              }}
                              className="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-md p-2 hover:bg-muted focus-visible:bg-muted md:grid-cols-[9.5rem_1fr_11rem] md:gap-4"
                              {...bindFunnelTip(() => (
                                <>
                                  <TipTitle>{s.label}</TipTitle>
                                  <TipRow label="Negociações" value={s.count} />
                                  <TipRow label="Valor" value={formatBRL(s.value)} />
                                  <TipRow
                                    label="Ticket médio"
                                    value={s.count ? formatBRL(Math.round(s.value / s.count)) : '—'}
                                  />
                                </>
                              ))}
                            >
                              <span className="text-[0.875rem] font-medium">{s.label}</span>
                              <span className="col-span-full row-start-2 flex h-4 items-center md:col-span-1 md:row-start-auto md:h-6">
                                {s.count === 0 ? (
                                  <span className="block h-full w-6 rounded-[4px] border border-dashed border-faint" />
                                ) : (
                                  <span
                                    className="block h-full min-w-1 rounded-[4px] bg-chart-sky"
                                    style={{ width: `${(s.count / maxStage) * 100}%` }}
                                  />
                                )}
                              </span>
                              <span className="flex items-baseline justify-end gap-3 whitespace-nowrap tabular-nums">
                                <b className="text-[1rem]">{s.count}</b>
                                <span className="text-right text-[0.8125rem] text-soft md:min-w-[5.5rem]">
                                  {s.count === 0 ? '—' : formatBRLShort(s.value)}
                                </span>
                              </span>
                            </li>
                            {conv && next ? (
                              <li
                                className="grid grid-cols-1 px-2 text-[0.75rem] text-muted-foreground md:grid-cols-[9.5rem_1fr_11rem] md:gap-4"
                                aria-label={
                                  conv.percent == null
                                    ? `Amostra pequena para medir quem avança para ${next.label}`
                                    : `${conv.percent}% avançam para ${next.label}`
                                }
                                title={
                                  conv.percent == null
                                    ? `${conv.reached === 1 ? '1 negociação chegou' : `${conv.reached} negociações chegaram`} a ${s.label} nos últimos 12 meses — poucas para um percentual`
                                    : `${conv.advanced} de ${conv.reached} nos últimos 12 meses`
                                }
                              >
                                <span className="inline-flex items-center gap-1 leading-5 md:col-start-2">
                                  <ArrowDown className="size-[0.8125rem] shrink-0 text-faint" aria-hidden="true" />
                                  {conv.percent == null ? (
                                    <>
                                      <b className="text-foreground">amostra pequena</b> para medir quem
                                      avança para {next.label}
                                    </>
                                  ) : (
                                    <>
                                      <b className="text-foreground tabular-nums">{conv.percent}%</b> avançam
                                      para {next.label}
                                    </>
                                  )}
                                </span>
                              </li>
                            ) : null}
                          </Fragment>
                        )
                      })}
                    </ol>
                  )}
                </div>
              </section>

              {/* NEGOCIAÇÕES PARADAS +30 DIAS */}
              <section aria-labelledby="h-stalled" className={CARD} data-tour="commercial-stalled">
                <div className={CARD_HEAD}>
                  <div>
                    <h2 id="h-stalled" className={CARD_TITLE}>
                      <Hourglass className={CARD_TITLE_ICON} aria-hidden="true" />
                      Negociações paradas +30 dias{' '}
                      <span className="font-normal text-muted-foreground tabular-nums">
                        · {stalled.length}
                      </span>
                    </h2>
                    <p className={CARD_SUB}>Sem movimentação há mais de 30 dias</p>
                  </div>
                </div>
                <div className={cn(CARD_BODY, 'overflow-x-auto')}>
                  {loading.negotiations ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                      ))}
                    </div>
                  ) : stalled.length === 0 ? (
                    <p className="m-0 flex items-center gap-2 py-1 text-[0.875rem] text-muted-foreground">
                      <CircleCheck className="size-4 shrink-0 text-faint" aria-hidden="true" />
                      Nenhuma negociação parada há mais de 30 dias.
                    </p>
                  ) : (
                    <table className="w-full border-collapse text-[0.875rem] max-md:block">
                      <thead className="max-md:hidden">
                        <tr>
                          <th className={TH}>Negociação</th>
                          <th className={TH}>Cliente</th>
                          <th className={TH}>Responsável</th>
                          <th className={TH}>Etapa</th>
                          <th className={cn(TH, 'text-right')}>Parada há</th>
                          <th className={cn(TH, 'text-right')}>Valor</th>
                        </tr>
                      </thead>
                      <tbody className="max-md:block">
                        {stalled.map(({ negotiation, daysStalled }, index) => {
                          const stage = labelOf(FUNNEL_STAGE, negotiation.funnel_stage)
                          const owner = negotiation.owner?.name ?? 'Sem responsável'
                          const client = negotiation.client?.name ?? null
                          const open = canPipeline
                            ? () => navigate(createPageUrl('Negociacoes'))
                            : undefined
                          return (
                            <tr
                              key={negotiation.id}
                              tabIndex={open ? 0 : undefined}
                              onClick={open}
                              onKeyDown={
                                open
                                  ? (event) => {
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault()
                                        open()
                                      }
                                    }
                                  : undefined
                              }
                              className={cn(
                                'group max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:gap-y-0.5 max-md:border-b max-md:py-2.5 max-md:last:border-b-0',
                                open && 'cursor-pointer',
                              )}
                            >
                              <td className={cn(TD, 'whitespace-normal max-md:col-start-1 max-md:font-medium')}>
                                {negotiation.name}
                              </td>
                              <td className={cn(TD, 'max-md:hidden', !client && 'text-muted-foreground')}>
                                <ClientLink
                                  clientId={negotiation.client?.id}
                                  name={client}
                                  dataTour={index === 0 ? 'commercial-client' : undefined}
                                />
                              </td>
                              <td className={cn(TD, 'max-md:hidden')}>{owner}</td>
                              <td className={cn(TD, 'max-md:hidden')}>{stage}</td>
                              <td className={cn(TD, 'text-right tabular-nums max-md:col-start-2 max-md:row-start-1')}>
                                <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-status-warn-ink">
                                  <TriangleAlert className="size-[0.8125rem] shrink-0" aria-hidden="true" />
                                  {daysStalled} dias
                                </span>
                              </td>
                              <td
                                className={cn(
                                  TD,
                                  'text-right tabular-nums max-md:col-start-2 max-md:row-start-2 max-md:text-[0.8125rem]',
                                )}
                              >
                                {negotiation.estimated_value ? (
                                  formatBRLShort(negotiation.estimated_value)
                                ) : (
                                  <span className="text-muted-foreground">sem valor</span>
                                )}
                              </td>
                              <td
                                className={cn(
                                  TD,
                                  'hidden max-md:col-start-1 max-md:row-start-2 max-md:block max-md:text-[0.75rem] max-md:text-muted-foreground',
                                )}
                              >
                                {client ?? 'Sem cliente'} · {stage} · {owner}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            </div>
          </section>

          {/* ── B. RESULTADO DO PERÍODO ────────────────────────────────── */}
          <section aria-labelledby="z-b" className="mt-2 border-t pt-7">
            <ZoneHead
              id="z-b"
              icon={<Award className={ZONE_ICON} aria-hidden="true" />}
              title={<span>{resultTitle(period, comparison)}</span>}
              subtitle={resultSubtitle}
            />
            <div className={STACK}>
              <div data-tour="commercial-result" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                <Kpi
                  loading={loading.negotiations}
                  label="Ganhas"
                  value={
                    <>
                      {result.won.count}
                      <Small>· {formatBRLShort(result.won.value)}</Small>
                    </>
                  }
                  delta={deltaOrNoBase(result.won.value, previousResult.won.value)}
                  reference={`em valor ${refPrev}`}
                  onClick={() => openDrillDown('ganhas')}
                />
                <Kpi
                  loading={loading.negotiations}
                  label="Perdidas"
                  value={
                    <>
                      {result.lost.count}
                      <Small>· {formatBRLShort(result.lost.value)}</Small>
                    </>
                  }
                  delta={deltaOrNoBase(result.lost.value, previousResult.lost.value, { goodWhen: 'down' })}
                  reference={`em valor ${refPrev}`}
                  onClick={() => openDrillDown('perdidas')}
                />
                <Kpi
                  loading={loading.negotiations}
                  label="Taxa de conversão"
                  value={result.conversion == null ? '—' : `${result.conversion}%`}
                  delta={conversionDelta}
                  reference={refPrev}
                />
                <Kpi
                  loading={loading.negotiations}
                  label="Tempo médio de fechamento"
                  value={
                    result.closeDays == null ? (
                      '—'
                    ) : (
                      <>
                        {result.closeDays}
                        <Small>dias</Small>
                      </>
                    )
                  }
                  delta={closeDaysDelta}
                  reference={refPrev}
                />
              </div>

              <section aria-labelledby="h-hist" className={CARD} data-tour="commercial-history">
                <div className={CARD_HEAD}>
                  <div>
                    <h2 id="h-hist" className={CARD_TITLE}>
                      <ChartColumn className={CARD_TITLE_ICON} aria-hidden="true" />
                      Ganho x perdido
                    </h2>
                    <p className={CARD_SUB}>Valor por mês, {sixMonthsCaption(comparison.period).replace(/^Ú/, 'ú')}</p>
                  </div>
                  <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[0.75rem] text-soft">
                    {WON_LOST_SERIES.map((s) => (
                      <li key={s.key} className="inline-flex items-center gap-1.5">
                        <span className={cn('size-2.5 shrink-0 rounded-[2px]', s.swatch)} />
                        {s.label}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={CARD_BODY}>
                  {loading.negotiations ? (
                    <Skeleton className="h-[240px] w-full max-[500px]:h-[200px]" />
                  ) : (
                    <GroupedBarChart data={wonLost} series={WON_LOST_SERIES} />
                  )}
                  {inProgressMonth ? (
                    <p className="mt-2 text-[0.75rem] text-muted-foreground">
                      * {inProgressMonth.full.split(' ')[0]} em andamento, até {comparison.todayLabel}.
                    </p>
                  ) : null}
                </div>
              </section>
            </div>
          </section>
        </div>
      )}

      {funnelTipNode}
      <NegociacoesDrillDown
        isOpen={drillDown.isOpen}
        onClose={() => setDrillDown({ ...drillDown, isOpen: false })}
        negotiations={drillDown.negotiations}
        title={drillDown.title}
        subtitle={drillDown.subtitle}
      />
    </div>
  )
}

/* As classes do `.card` do protótipo — as mesmas da Visão Geral. */
const CARD = 'min-w-0 rounded-xl border bg-card shadow-xs'
const CARD_HEAD = 'flex items-start justify-between gap-3 px-5 pt-[1.125rem] pb-3'
const CARD_TITLE = 'm-0 flex items-center gap-2 text-[0.9375rem] font-semibold'
const CARD_TITLE_ICON = 'size-4 shrink-0 text-soft'
const CARD_SUB = 'mt-0.5 text-[0.75rem] text-muted-foreground'
const CARD_BODY = 'px-5 pb-5'
/* `.stack` do protótipo. */
const STACK = 'flex flex-col gap-6 lg:gap-8 [&>*]:min-w-0'
const ZONE_ICON = 'size-5 shrink-0 text-soft'
/* `.stalled th` / `.stalled td`, e no celular a linha vira cartão. */
const TH = 'border-b px-3 py-2 text-left text-[0.75rem] font-medium whitespace-nowrap text-muted-foreground'
const TD =
  'border-b px-3 py-2.5 whitespace-nowrap group-last:border-b-0 group-hover:bg-elevated max-md:block max-md:border-0 max-md:p-0 max-md:whitespace-normal max-md:group-hover:bg-transparent'

function ZoneHead({
  id,
  icon,
  title,
  subtitle,
}: {
  id: string
  icon: ReactNode
  title: ReactNode
  subtitle: string
}) {
  return (
    <div className="mb-4">
      <h2 id={id} className="m-0 flex items-center gap-2 text-[1.125rem] font-bold tracking-[-0.015em]">
        {icon}
        {title}
      </h2>
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">{subtitle}</p>
    </div>
  )
}

function Small({ children }: { children: ReactNode }) {
  return (
    <small className="ml-1 text-[0.875rem] font-medium tracking-normal text-soft">{children}</small>
  )
}

/*
  O `.kpi` do protótipo. Com `onClick` vira botão (a gaveta do original), com o
  mesmo desenho e só a borda reagindo ao mouse — o protótipo não desenha estado
  de hover para o KPI, e a borda é a mesma reação do ladrilho de atenção.
*/
function Kpi({
  label,
  value,
  delta,
  reference,
  hero = false,
  loading,
  className,
  onClick,
}: {
  label: ReactNode
  value: ReactNode
  delta: Delta
  reference: string
  hero?: boolean
  loading: boolean
  className?: string
  onClick?: () => void
}) {
  const classes = cn(
    CARD,
    'flex flex-col gap-1 px-[1.125rem] py-4 text-left lg:px-6 lg:py-5',
    hero && 'bg-elevated max-lg:order-first max-lg:col-span-2',
    onClick &&
      'cursor-pointer transition-[border-color] duration-150 hover:border-faint focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none',
    className,
  )
  const content = (
    <>
      <span className="m-0 flex flex-wrap items-center gap-1.5 text-[0.875rem] font-medium text-muted-foreground">
        {label}
      </span>
      {loading ? (
        <>
          <Skeleton className={cn('w-32', hero ? 'h-10' : 'h-8')} />
          <Skeleton className="h-[1.125rem] w-20" />
        </>
      ) : (
        <>
          <span
            className={cn(
              'm-0 block font-bold tracking-tight whitespace-nowrap text-foreground tabular-nums',
              hero ? 'text-[2rem] leading-10 lg:text-[2.25rem]' : 'text-2xl leading-8',
            )}
          >
            {value}
          </span>
          <span className="m-0 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-muted-foreground">
            <DeltaText delta={delta} reference={reference} />
          </span>
        </>
      )}
    </>
  )

  if (!onClick) return <div className={classes}>{content}</div>
  return (
    <button type="button" onClick={onClick} className={classes}>
      {content}
    </button>
  )
}
