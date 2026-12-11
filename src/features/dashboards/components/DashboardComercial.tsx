import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { z } from 'zod'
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
import {
  ClickableStat,
  EntityLink,
  FICHA_ATTR,
  refKey,
  useOpenDetail,
  type DetailRef,
} from '@/components/shared/detail-window'
import { FilterBar, PeriodPicker, useFilterParams } from '@/components/shared/filter-bar'
import { InfoTip, TipLabel } from '@/components/shared/info-tip'
import { Skeleton } from '@/components/ui/skeleton'
import ClientLink from '@/features/crm/components/ClientLink'
import {
  STALLED_DEFAULT,
  serializeNegRecorte,
  type NegRecorteDef,
} from '@/features/pipeline/recortes'
import { FUNNEL_STAGE, labelOf } from '@/lib/enums'
import { presetToPeriod, todayLocal, type Period } from '@/lib/period'
import { privateName } from '@/lib/privacy'
import { cn } from '@/lib/utils'
import { Sig, nodeHasMask } from '@/components/shared/Sigilo'
import { useCommercialDashboard } from '../hooks'
import { STALLED_DAYS } from '../list'
import { deltaOrNoBase, NO_BASE, resultRecortePeriod, type WonLostPoint } from '../commercial'
import {
  formatBRL,
  formatBRLShort,
  monthKeyPeriod,
  resultTitle,
  sixMonthsCaption,
  type Delta,
} from '../overview'
import DeltaText from './DeltaText'
import WonLostChart from './WonLostChart'
import { ChartDataTable, ChartLegend, HeadTools, TableToggle } from './chart-parts'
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

  OS NÚMEROS ABREM A JANELA DE DETALHE (prototypes/janelas.html), no lugar da
  antiga gaveta NegociacoesDrillDown. Cada número abre o RECORTE de negociações
  (pipeline/recortes.ts) na mesma régua que o contou:

  - Funil agora: Ativas, Valor em negociação e Ticket médio → `ativas` (o
    ticket é a média dessa lista: valor ÷ quantidade COM valor, os dois no resumo da
    janela); Em risco → `risco` (previsão vencida, a régua de
    `useFunnelCounts`); cada etapa do funil → `etapa.<etapa>`; o contador das
    paradas → `paradas.30`, e cada linha delas, a ficha da negociação.
  - Resultado do período: Ganhas, Perdidas e Tempo médio → `ganhas`/`perdidas`
    do período; Taxa de conversão → `fechadas` (a base: ganhas + perdidas). O
    período é `resultRecortePeriod`, a mesma janela de `resultBetween`.
  - Ganho x perdido: cada barra → `ganhas`/`perdidas` daquele mês.

  O QUE NÃO CLICA: o "N% avançam" entre as etapas. A conta é a coorte do
  histórico de etapa dos últimos 12 meses (`stageConversion`), e a negociação
  que alcançou uma etapa não é uma lista que a tabela de negociações saiba
  recortar — uma janela feita da tabela desmentiria o percentual.

  OS TETOS: Ativas e Em risco são contagem exata do banco; a lista da janela é
  a de `useNegotiations` (teto de 500, o mesmo que já soma o Valor). Até 500
  ativas, número e lista são o mesmo conjunto.

  PERMISSÃO: esta tela não escreve nada. A RLS de `negotiations` e de
  `negotiation_stage_history` é leitura larga para colaborador ativo
  (migrations 0024 e 0142); quem tira Arquiteto e Estagiário desta página é o
  roteamento. A janela sempre tem destino, e o que a pessoa lê nela a RLS
  decide.
*/

/* O recorte dos painéis: sem busca, sem "Todo o período" e sem "Próximos";
   padrão "Este mês", na URL. */
const PANEL_PERIOD_OPTIONS = { future: false, all: false }
const NO_FIELDS = z.object({})
const NO_DEFAULTS = {}

const REF_30 = 'vs 30 dias atrás'

/* O recorte de negociações por trás de um número (pipeline/recortes.ts). */
function negCut(def: Pick<NegRecorteDef, 'kind'> & Partial<NegRecorteDef>): DetailRef {
  const full: NegRecorteDef = {
    period: { k: 'all' },
    stage: null,
    stalledDays: STALLED_DEFAULT,
    ownerId: null,
    ...def,
  }
  return { kind: 'recorte', id: serializeNegRecorte(full) }
}

/* A legenda do Ganho x perdido: quadrado reto, a marca é barra. */
const WON_LOST_LEGEND = [
  { label: 'Ganho', swatch: 'bg-chart-accent' },
  { label: 'Perdido', swatch: 'bg-chart-neutral' },
]

export default function DashboardComercial() {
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

  const {
    comparison,
    funnel,
    previousFunnel,
    stages,
    conversion,
    stalled,
    result,
    previousResult,
    wonLost,
    loading,
    isError,
    error,
  } = useCommercialDashboard(period)

  const openDetail = useOpenDetail()
  const { bind: bindFunnelTip, node: funnelTipNode } = usePanelTip()
  const [wonLostTable, setWonLostTable] = useState(false)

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

  /* Os recortes, cada um na régua do número que o abre (ver o cabeçalho). */
  const resultPeriod: Period = resultRecortePeriod(comparison)
  const activeRef = negCut({ kind: 'ativas' })
  const riskRef = negCut({ kind: 'risco' })
  const stalledRef = negCut({ kind: 'paradas', stalledDays: STALLED_DAYS })
  const wonRef = negCut({ kind: 'ganhas', period: resultPeriod })
  const lostRef = negCut({ kind: 'perdidas', period: resultPeriod })
  const closedRef = negCut({ kind: 'fechadas', period: resultPeriod })
  const barRef = (point: WonLostPoint, series: string) =>
    negCut({ kind: series === 'won' ? 'ganhas' : 'perdidas', period: monthKeyPeriod(point.key) })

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
                  label={<TipLabel dica="cm-ativas">Negociações ativas</TipLabel>}
                  value={funnel.activeCount}
                  delta={deltaOrNoBase(funnel.activeCount, previousFunnel?.active ?? null, { kind: 'abs' })}
                  reference={REF_30}
                  to={activeRef}
                  hint={`Negociações ativas ${funnel.activeCount}: ver as negociações ativas`}
                />
                <Kpi
                  loading={loading.funnel}
                  hero
                  label={<TipLabel dica="cm-valor">Valor em negociação</TipLabel>}
                  value={formatBRL(funnel.totalValue)}
                  delta={deltaOrNoBase(funnel.totalValue, previousFunnel?.value ?? null)}
                  reference={REF_30}
                  to={activeRef}
                  hint={`Valor em negociação ${formatBRL(funnel.totalValue)}: ver as negociações ativas`}
                />
                <Kpi
                  loading={loading.funnel}
                  label={<TipLabel dica="cm-ticket">Ticket médio</TipLabel>}
                  value={formatBRL(funnel.averageTicket)}
                  delta={deltaOrNoBase(funnel.averageTicket, previousFunnel?.ticket ?? null)}
                  reference={REF_30}
                  to={activeRef}
                  hint={`Ticket médio ${formatBRL(funnel.averageTicket)}: ver as negociações ativas que formam a média`}
                />
                <Kpi
                  loading={loading.funnel}
                  className="max-lg:col-span-2"
                  label={
                    <>
                      <TipLabel dica="cm-risco">Em risco</TipLabel>{' '}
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
                  to={riskRef}
                  hint={`Em risco ${funnel.atRiskCount}: ver as negociações com a previsão de fechamento vencida`}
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
                      <TipLabel dica="cm-funil">Funil por etapa</TipLabel>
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
                        const to = negCut({ kind: 'etapa', stage: s.stage })
                        const open = () => openDetail(to)
                        return (
                          <Fragment key={s.stage}>
                            <li
                              tabIndex={0}
                              {...{ [FICHA_ATTR]: refKey(to) }}
                              aria-label={`${s.label}: ${s.count} ${s.count === 1 ? 'negociação' : 'negociações'}, ${formatBRL(s.value)}. Ver as negociações da etapa`}
                              onClick={open}
                              onKeyDown={(event) => {
                                if (event.target !== event.currentTarget) return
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
                                    value={s.valuedCount ? formatBRL(Math.round(s.value / s.valuedCount)) : '—'}
                                  />
                                </>
                              ))}
                            >
                              <span className="text-[0.875rem] font-medium">{s.label}</span>
                              <span className="col-span-full row-start-2 flex h-3.5 items-center border-l border-faint md:col-span-1 md:row-start-auto md:h-6">
                                {s.count === 0 ? (
                                  <span className="block h-px w-3 bg-faint" />
                                ) : (
                                  <span
                                    className="block h-2.5 min-w-[2px] bg-chart-accent"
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
                      <TipLabel dica="cm-paradas">Negociações paradas +30 dias</TipLabel>
                      <span className="font-normal text-muted-foreground tabular-nums">
                        ·{' '}
                        {loading.negotiations ? (
                          stalled.length
                        ) : (
                          <EntityLink to={stalledRef}>
                            {stalled.length}
                            <span className="sr-only">
                              {' '}
                              {stalled.length === 1 ? 'negociação parada' : 'negociações paradas'}: ver a lista
                            </span>
                          </EntityLink>
                        )}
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
                          <th className={cn(TH, 'text-right')}>
                            <span className="inline-flex items-center gap-1">
                              <InfoTip dica="cm-parada-ha" size="sm" />
                              Parada há
                            </span>
                          </th>
                          <th className={cn(TH, 'text-right')}>Valor</th>
                        </tr>
                      </thead>
                      <tbody className="max-md:block">
                        {stalled.map(({ negotiation, daysStalled }, index) => {
                          const stage = labelOf(FUNNEL_STAGE, negotiation.funnel_stage)
                          const owner = negotiation.owner?.name ?? 'Sem responsável'
                          const client = negotiation.client?.name ?? null
                          const to: DetailRef = { kind: 'negociacao', id: negotiation.id }
                          const open = () => openDetail(to)
                          return (
                            <tr
                              key={negotiation.id}
                              tabIndex={0}
                              {...{ [FICHA_ATTR]: refKey(to) }}
                              aria-label={`Abrir negociação ${privateName('negotiation', negotiation.id, negotiation.name)}`}
                              onClick={open}
                              onKeyDown={(event) => {
                                /* Só o Enter nascido NA linha: o do nome do
                                   cliente, dentro dela, é do link. */
                                if (event.target !== event.currentTarget) return
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault()
                                  open()
                                }
                              }}
                              className="group cursor-pointer max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:gap-y-0.5 max-md:border-b max-md:py-2.5 max-md:last:border-b-0"
                            >
                              <td className={cn(TD, 'whitespace-normal max-md:col-start-1 max-md:font-medium')}>
                                <Sig>{privateName('negotiation', negotiation.id, negotiation.name)}</Sig>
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
                  label={<TipLabel dica="cm-ganhas">Ganhas</TipLabel>}
                  value={
                    <>
                      {result.won.count}
                      <Small>· {formatBRLShort(result.won.value)}</Small>
                    </>
                  }
                  delta={deltaOrNoBase(result.won.value, previousResult.won.value)}
                  reference={`em valor ${refPrev}`}
                  to={wonRef}
                  hint={`Ganhas ${result.won.count}, ${formatBRL(result.won.value)}: ver as negociações ganhas em ${periodShort}`}
                />
                <Kpi
                  loading={loading.negotiations}
                  label={<TipLabel dica="cm-perdidas">Perdidas</TipLabel>}
                  value={
                    <>
                      {result.lost.count}
                      <Small>· {formatBRLShort(result.lost.value)}</Small>
                    </>
                  }
                  delta={deltaOrNoBase(result.lost.value, previousResult.lost.value, { goodWhen: 'down' })}
                  reference={`em valor ${refPrev}`}
                  to={lostRef}
                  hint={`Perdidas ${result.lost.count}, ${formatBRL(result.lost.value)}: ver as negociações perdidas em ${periodShort}`}
                />
                <Kpi
                  loading={loading.negotiations}
                  label={<TipLabel dica="cm-conversao">Taxa de conversão</TipLabel>}
                  value={result.conversion == null ? '—' : `${result.conversion}%`}
                  delta={conversionDelta}
                  reference={refPrev}
                  to={closedRef}
                  hint={`Taxa de conversão ${result.conversion == null ? 'sem fechamento' : `${result.conversion}%`}: ver as ganhas e perdidas em ${periodShort}`}
                />
                <Kpi
                  loading={loading.negotiations}
                  label={<TipLabel dica="cm-tempo">Tempo médio de fechamento</TipLabel>}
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
                  to={wonRef}
                  hint={`Tempo médio de fechamento ${result.closeDays == null ? 'sem ganha' : `${result.closeDays} dias`}: ver as negociações ganhas em ${periodShort}`}
                />
              </div>

              <section aria-labelledby="h-hist" className={CARD} data-tour="commercial-history">
                <div className={CHART_HEAD}>
                  <div>
                    <h2 id="h-hist" className={CARD_TITLE}>
                      <ChartColumn className={CARD_TITLE_ICON} aria-hidden="true" />
                      <TipLabel dica="cm-ganho-perdido">Ganho x perdido</TipLabel>
                    </h2>
                    <p className={CARD_SUB}>
                      Valor por mês, {sixMonthsCaption(comparison.period).replace(/^Ú/, 'ú')} · ganho
                      acima da linha, perdido abaixo
                    </p>
                  </div>
                  <HeadTools>
                    <ChartLegend items={WON_LOST_LEGEND} money />
                    <TableToggle pressed={wonLostTable} onToggle={() => setWonLostTable((on) => !on)} />
                  </HeadTools>
                </div>
                <div className={CARD_BODY}>
                  {loading.negotiations ? (
                    <Skeleton className="h-[260px] w-full max-[500px]:h-[220px]" />
                  ) : wonLostTable ? (
                    <ChartDataTable
                      columns={['Mês', 'Ganho', 'Perdido']}
                      rows={wonLost.map((d) => [d.full, formatBRL(d.won), formatBRL(d.lost)])}
                    />
                  ) : (
                    <WonLostChart data={wonLost} open={barRef} />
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
/* `.card__head` de prototypes/graficos.html: a legenda e o botão "Tabela"
   quebram para baixo do título quando não cabem ao lado. */
const CHART_HEAD = 'flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pt-[1.125rem] pb-3'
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
  O `.kpi` do protótipo. Com `to` vira o `button.kpi` de prototypes/janelas.html
  (ClickableStat: chevron no canto, fundo e borda no hover), o mesmo da Visão
  Geral; carregando, é cartão parado.
*/
function Kpi({
  label,
  value,
  delta,
  reference,
  hero = false,
  loading,
  className,
  to,
  hint,
}: {
  label: ReactNode
  value: ReactNode
  delta: Delta
  reference: string
  hero?: boolean
  loading: boolean
  className?: string
  to?: DetailRef
  hint?: string
}) {
  const classes = cn(
    CARD,
    'flex flex-col gap-1 px-[1.125rem] py-4 text-left lg:px-6 lg:py-5',
    hero && 'bg-elevated max-lg:order-first max-lg:col-span-2',
    className,
  )
  const content = (
    <>
      <span
        className={cn(
          'm-0 flex flex-wrap items-center gap-1.5 text-[0.875rem] font-medium text-muted-foreground',
          to && !loading && 'pr-5',
        )}
      >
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
              nodeHasMask(value) && 'text-muted-foreground',
            )}
          >
            {value}
          </span>
          <span className="m-0 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-muted-foreground">
            <DeltaText delta={delta} reference={reference} masked={nodeHasMask(value)} />
          </span>
        </>
      )}
    </>
  )

  if (!to || loading) return <div className={classes}>{content}</div>
  return (
    <ClickableStat
      to={to}
      label={hint ?? ''}
      className={cn(classes, 'hit-focus:shadow-[0_0_0_1px_var(--color-ring)]')}
    >
      {content}
    </ClickableStat>
  )
}
