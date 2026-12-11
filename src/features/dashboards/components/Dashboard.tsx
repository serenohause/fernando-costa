import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Briefcase,
  CalendarCheck,
  ChartLine,
  ChevronRight,
  Clock,
  FolderKanban,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { z } from "zod";
import ErrorState from "@/components/shared/ErrorState";
import {
  ClickableStat,
  EntityLink,
  FICHA_ATTR,
  refKey,
  useOpenDetail,
  type DetailRef,
} from "@/components/shared/detail-window";
import {
  FilterBar,
  PeriodPicker,
  useFilterParams,
} from "@/components/shared/filter-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useMenuPermissions } from "@/features/auth/hooks";
import { recorteId } from "@/features/financial/recortes";
import {
  STALLED_DEFAULT,
  serializeNegRecorte,
} from "@/features/pipeline/recortes";
import { TASK_PRIORITY, labelOf, type TaskPriority } from "@/lib/enums";
import { createPageUrl } from "@/lib/page-url";
import { presetToPeriod, todayLocal } from "@/lib/period";
import { cn } from "@/lib/utils";
import { useOverviewDashboard } from "../hooks";
import { NO_BASE, deltaOrNoBase, resultRecortePeriod } from "../commercial";
import {
  comparisonRecortePeriod,
  computeDelta,
  formatBRL,
  formatBRLShort,
  monthKeyPeriod,
  percentShares,
  plural,
  sixMonthsCaption,
  weekdayShort,
  type Delta,
} from "../overview";
import { STALLED_DAYS } from "../list";
import { serializeContratosRecorte, type ProjectStageKey } from "../recortes";
import AttentionTile, {
  AttentionStrip,
  type AttentionStatus,
} from "./AttentionTile";
import CashFlowChart from "./CashFlowChart";
import {
  ChartDataTable,
  ChartLegend,
  HeadTools,
  TableToggle,
} from "./chart-parts";
import DeltaText from "./DeltaText";
import { ChartKey, TipHint, TipRow, TipTitle, usePanelTip } from "./PanelTip";

/*
  "VISÃO GERAL" — o redesenho aprovado em prototypes/paineis.html (tela #geral),
  que para esta tela substitui projeto-original/ como fonte da verdade visual.
  A pergunta do painel: "como está o escritório hoje?".

  Ordem dos blocos, a do protótipo: faixa de atenção, dinheiro do mês, fluxo de
  caixa, comercial do mês + projetos por etapa, próximas entregas. No celular
  (< 48rem) listas antes de gráficos: as entregas sobem e o fluxo de caixa vai
  para o fim (`order` do protótipo: m-mid = 5, m-late = 10).

  NENHUMA CONTA MORA AQUI: os números vêm de `useOverviewDashboard`, as contas
  novas de overview.ts e as antigas de list.ts, cada uma com a decisão escrita
  ao lado.

  PERMISSÃO: esta tela não escreve nada. Os links do rodapé dos cartões só
  viram porta quando a pessoa tem o menu da tela de destino — a mesma coerência com a barra lateral de
  ClientLink.tsx. O bloco financeiro tem LEITURA LARGA por decisão registrada na
  migration 0042.

  OS NÚMEROS ABREM A JANELA DE DETALHE (prototypes/janelas.html): cada número
  com uma lista por trás abre o RECORTE dela, na mesma régua que o contou —
  "Contas em atraso" (`atraso`), "Projetos em risco" (`projetos.risco`), o
  Recebido, o Vencendo no mês e o Pago do período, cada ponto do fluxo de caixa, os
  contratos fechados, a Conversão, "Negociações paradas" e cada etapa de
  projeto; a entrega abre a ficha da tarefa.
  A janela sempre tem destino, e o que a pessoa lê nela a RLS decide.

  A RÉGUA É A DO PAINEL. Recebido e Pago contam pela DATA DE PAGAMENTO
  (decisão do usuário em 2026-12-11, regra e caso da parcela paga sem data em
  overview.ts, `isPaidBetween`): abrem `recebido.<período>`/`pago.<período>`,
  sem modificador, que somam a mesma coisa e levam `?por=pagamento` para a tela
  de destino; cada ponto do fluxo de caixa é o mês do PAGAMENTO e abre o mesmo
  recorte daquele mês. O Vencendo no mês é tudo o que VENCE no período
  (`todas.<período>`). A Conversão (ganhas ÷ fechadas pela data de
  fechamento, `resultBetween` sobre a janela do Painel Comercial — até hoje
  no mês em andamento; "—" quando nada fechou) abre a BASE dela,
  `negociacoes.fechadas.<resultRecortePeriod>`: as ganhas e as perdidas, com o crachá de
  cada uma. "Negociações paradas +30 dias" abre `negociacoes.paradas.30`, a
  régua de `velocityMetrics`.

  O QUE NÃO CLICA: "Resultado" é conta (recebido − pago), não lista — regra do
  protótipo.
*/

/*
  O RECORTE DOS PAINÉIS (padrão de filtro, prototypes/filtros.html): o
  PeriodPicker sem busca, sem "Todo o período" e sem "Próximos" — painel olha o
  que já aconteceu. Padrão "Este mês"; o recorte vive na URL.
*/
const PANEL_PERIOD_OPTIONS = { future: false, all: false };
const NO_FIELDS = z.object({});
const NO_DEFAULTS = {};

/* As três etapas na rampa ORDINAL do acento (prototypes/graficos.html):
   soft → accent → strong. */
const STAGES: {
  key: "notStarted" | "inProgress" | "completed";
  label: string;
  swatch: string;
  recorte: ProjectStageKey;
}[] = [
  {
    key: "notStarted",
    label: "Não iniciado",
    swatch: "bg-chart-accent-soft",
    recorte: "nao-iniciado",
  },
  {
    key: "inProgress",
    label: "Em andamento",
    swatch: "bg-chart-accent",
    recorte: "andamento",
  },
  {
    key: "completed",
    label: "Finalizado",
    swatch: "bg-chart-accent-strong",
    recorte: "finalizado",
  },
];

const recorte = (id: string): DetailRef => ({ kind: "recorte", id });

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = todayLocal();
  const periodDefault = useMemo(
    () => presetToPeriod("este-mes", today),
    [today],
  );
  const periodConfig = useMemo(
    () => ({ default: periodDefault, options: PANEL_PERIOD_OPTIONS }),
    [periodDefault],
  );
  const filter = useFilterParams(NO_FIELDS, NO_DEFAULTS, periodConfig);
  const picked = filter.period ?? periodDefault;
  /* "Personalizado" ainda sem data não recorta nada: os números seguem o
     padrão até o primeiro dia ser escolhido. */
  const period = picked.k === "custom" && !picked.from ? periodDefault : picked;

  const {
    comparison,
    attention,
    money,
    cashFlow,
    commercial,
    projectStages,
    upcomingDeliveries,
    upcomingDeliveriesCount,
    loading,
    isError,
    error,
  } = useOverviewDashboard(period);

  const canExecutive = useMenuPermissions("dashboard_executive").canView;
  const canCommercial = useMenuPermissions("dashboard_commercial").canView;
  const openDetail = useOpenDetail();

  const go = (page: string) => () => navigate(createPageUrl(page));

  /* Os recortes do período escolhido, na régua de cada número (ver o
     cabeçalho): Recebido e Pago pelo pagamento, Vencendo pelo vencimento. */
  const cut = comparisonRecortePeriod(comparison);
  const receivedRef = recorte(
    recorteId({ side: "receber", status: "paid", period: cut }, today),
  );
  const forecastRef = recorte(
    recorteId({ side: "receber", status: "all", period: cut }, today),
  );
  const paidRef = recorte(
    recorteId({ side: "pagar", status: "paid", period: cut }, today),
  );
  const closedRef = recorte(
    serializeContratosRecorte({ k: "fechados", period: cut }, today),
  );
  const negBase = {
    period: cut,
    stage: null,
    stalledDays: STALLED_DEFAULT,
    ownerId: null,
  };
  /* A Conversão abre a MESMA janela que ela contou (`comparison.current`,
     até hoje no mês em andamento), como no Painel Comercial. */
  const conversionRef = recorte(
    serializeNegRecorte({
      ...negBase,
      period: resultRecortePeriod(comparison),
      kind: "fechadas",
    }),
  );
  const stalledRef = recorte(
    serializeNegRecorte({
      ...negBase,
      kind: "paradas",
      stalledDays: STALLED_DAYS,
    }),
  );
  const cashRef = (key: string, series: "received" | "paid") =>
    recorte(
      recorteId(
        {
          side: series === "received" ? "receber" : "pagar",
          status: "paid",
          period: monthKeyPeriod(key),
        },
        today,
      ),
    );
  const inPeriod = comparison.periodName;

  /* "vs nov" / "vs. os 7 dias anteriores" — a referência curta do delta de
     cada KPI (a regra de comparação mora em `comparisonWindow`). */
  const ref = comparison.reference;
  const isMonth = comparison.kind === "month";
  const moneyScope = !isMonth
    ? comparison.rangeLabel
    : comparison.inProgress
      ? `Até ${comparison.cutoffLabel}`
      : "Mês inteiro";
  const moneySubtitle = `${moneyScope} · ${comparison.comparedLong}`;
  const commercialSubtitle = `${comparison.periodLabel} · ${comparison.comparedTo}`;
  const scopeWord = isMonth ? "do mês" : "do período";
  /* "Vencendo no mês", e não "Previsto": o número é TUDO o que vence no
     período, pago ou não, e "Previsto" em Recebíveis é outra conta (só o não
     pago e ainda não vencido). Decisão do usuário em 2026-12-11. */
  const dueLabel = isMonth ? "Vencendo no mês" : "Vencendo no período";
  const inProgressMonth = cashFlow.find((point) => point.inProgress);

  const stageTotal =
    projectStages.notStarted +
    projectStages.inProgress +
    projectStages.completed;
  /* Maior resto: as três somam 100 (1/1/1 dava 33+33+33 = 99). */
  const stageShares = percentShares(STAGES.map((s) => projectStages[s.key]));
  const { bind: bindStageTip, node: stageTipNode } = usePanelTip();
  const [cashTable, setCashTable] = useState(false);

  return (
    <div>
      {/* Cabeçalho: título à esquerda, o período à direita a partir de lg. */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-bold leading-8 tracking-tight text-foreground">
            Visão Geral
          </h1>
          <p className="mt-1 text-muted-foreground">
            Visão executiva consolidada
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 max-sm:flex-col max-sm:items-stretch">
          <FilterBar label="Período da Visão Geral">
            <PeriodPicker
              value={picked}
              onChange={filter.setPeriod}
              options={PANEL_PERIOD_OPTIONS}
              maxMonth={{
                y: Number(today.slice(0, 4)),
                m: Number(today.slice(5, 7)),
              }}
              dateBy="por pagamento, vencimento e fechamento"
              today={today}
              dataTour="overview-period"
            />
          </FilterBar>
        </div>
      </div>

      {/*
        ERRO É ESTADO DA TELA INTEIRA, como antes: um painel que mostra "R$ 0" e
        "nenhuma conta em atraso" porque a leitura falhou é pior que um painel que
        não abre. `invalidateQueries()` sem chave porque o painel cruza consultas
        de cinco módulos.
      */}
      {isError ? (
        <ErrorState
          title="Não foi possível carregar o painel"
          description="Os números do painel não puderam ser lidos agora."
          error={error}
          onRetry={() => {
            void queryClient.invalidateQueries();
          }}
        />
      ) : (
        <div className="flex flex-col gap-6 lg:gap-8 [&>*]:min-w-0">
          {/* FAIXA DE ATENÇÃO */}
          <AttentionStrip
            label="Precisa de atenção"
            cols={3}
            loading={loading.attention}
          >
            <>
              <AttentionTile
                status={attentionStatus(attention.overdueCount, "crit")}
                label="Contas em atraso"
                value={attention.overdueCount}
                sub={`${formatBRLShort(attention.overdueValue)} a receber`}
                hint="Ver recebíveis em atraso"
                to={recorte("atraso")}
                dataTour="overview-overdue"
              />
              <AttentionTile
                status={attentionStatus(attention.atRiskCount, "warn")}
                label="Projetos em risco"
                value={attention.atRiskCount}
                sub={`de ${attention.activeProjectsCount} ativos`}
                hint="Ver os projetos em risco"
                to={recorte("projetos.risco")}
              />
              <AttentionTile
                status={attentionStatus(attention.stalledCount, "warn")}
                label="Negociações paradas +30 dias"
                value={attention.stalledCount}
                sub={`${formatBRLShort(attention.stalledValue)} parados`}
                hint="Ver as negociações paradas"
                to={stalledRef}
              />
            </>
          </AttentionStrip>

          {/* DINHEIRO DO MÊS */}
          <section aria-labelledby="h-money" data-tour="overview-finance">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id="h-money"
                className="flex items-center gap-2 text-base font-semibold"
              >
                <Wallet
                  className="size-[1.125rem] shrink-0 text-soft"
                  aria-hidden="true"
                />
                Dinheiro {scopeWord}
              </h2>
              <p className="text-[0.75rem] text-muted-foreground">
                {moneySubtitle}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_1fr_1.35fr] lg:gap-4">
              <Kpi
                loading={loading.money}
                label="Recebido"
                value={formatBRL(money.received.value)}
                delta={computeDelta(
                  money.received.value,
                  money.received.previous,
                )}
                reference={ref}
                to={receivedRef}
                hint={`Recebido ${formatBRL(money.received.value)}: ver as parcelas recebidas em ${inPeriod}`}
              />
              <Kpi
                loading={loading.money}
                label={dueLabel}
                value={formatBRL(money.forecast.value)}
                delta={computeDelta(
                  money.forecast.value,
                  money.forecast.previous,
                )}
                reference={ref}
                to={forecastRef}
                hint={`${dueLabel} ${formatBRL(money.forecast.value)}: ver as parcelas que vencem em ${inPeriod}`}
              />
              <Kpi
                loading={loading.money}
                className="max-lg:col-span-2"
                label="Pago"
                value={formatBRL(money.paid.value)}
                delta={computeDelta(money.paid.value, money.paid.previous, {
                  goodWhen: "down",
                })}
                reference={ref}
                to={paidRef}
                hint={`Pago ${formatBRL(money.paid.value)}: ver as contas pagas em ${inPeriod}`}
              />
              <Kpi
                loading={loading.money}
                hero
                label={
                  <>
                    Resultado{" "}
                    <span className="font-normal">(recebido − pago)</span>
                  </>
                }
                value={formatBRL(money.result.value)}
                delta={computeDelta(money.result.value, money.result.previous)}
                reference={ref}
              />
            </div>
          </section>

          {/* FLUXO DE CAIXA — último no celular */}
          <section
            aria-labelledby="h-cash"
            className={cn(CARD, "max-md:order-10")}
          >
            <div className={CHART_HEAD}>
              <div>
                <h2 id="h-cash" className={CARD_TITLE}>
                  <ChartLine className={CARD_TITLE_ICON} aria-hidden="true" />
                  Fluxo de caixa
                </h2>
                <p className={CARD_SUB}>
                  {sixMonthsCaption(comparison.period)} · clique num ponto para
                  ver as contas
                </p>
              </div>
              <HeadTools>
                <ChartLegend items={CASH_LEGEND} />
                <TableToggle
                  pressed={cashTable}
                  onToggle={() => setCashTable((on) => !on)}
                />
              </HeadTools>
            </div>
            <div className={CARD_BODY}>
              {loading.cashFlow ? (
                <Skeleton className="h-[240px] w-full max-[500px]:h-[200px]" />
              ) : cashTable ? (
                <ChartDataTable
                  columns={["Mês", "Recebido", "Pago", "Resultado"]}
                  rows={cashFlow.map((d) => [
                    d.full,
                    formatBRL(d.received),
                    formatBRL(d.paid),
                    formatBRL(d.received - d.paid),
                  ])}
                />
              ) : (
                <CashFlowChart
                  data={cashFlow}
                  open={(point, series) => cashRef(point.key, series)}
                />
              )}
              {inProgressMonth ? (
                <p className="mt-2 text-[0.75rem] text-muted-foreground">
                  * {inProgressMonth.full.split(" ")[0]} em andamento, até{" "}
                  {comparison.todayLabel}. Trecho tracejado = mês parcial.
                </p>
              ) : null}
            </div>
          </section>

          {/* COMERCIAL DO MÊS + PROJETOS POR ETAPA — depois das entregas no celular */}
          <div className="grid gap-6 max-md:order-5 lg:grid-cols-2">
            <section
              aria-labelledby="h-com"
              className={cn(CARD, "flex flex-col")}
              data-tour="overview-commercial"
            >
              <div className={CARD_HEAD}>
                <div>
                  <h2 id="h-com" className={CARD_TITLE}>
                    <Briefcase className={CARD_TITLE_ICON} aria-hidden="true" />
                    Comercial {scopeWord}
                  </h2>
                  <p className={CARD_SUB}>{commercialSubtitle}</p>
                </div>
              </div>
              <div className={cn(CARD_BODY, "flex-1")}>
                {loading.commercial ? (
                  <Skeleton className="h-[4.5rem] w-full" />
                ) : (
                  <div className="grid grid-cols-3 gap-3">
                    <MiniKpi
                      label="Contratos fechados"
                      value={commercial.contractsCount.value}
                      delta={computeDelta(
                        commercial.contractsCount.value,
                        commercial.contractsCount.previous,
                        { kind: "abs" },
                      )}
                      to={closedRef}
                      hint={`Contratos fechados ${commercial.contractsCount.value}: ver os contratos fechados em ${inPeriod}`}
                    />
                    <MiniKpi
                      label="Valor fechado"
                      value={formatBRLShort(commercial.contractsValue.value)}
                      delta={computeDelta(
                        commercial.contractsValue.value,
                        commercial.contractsValue.previous,
                      )}
                      to={closedRef}
                      hint={`Valor fechado ${formatBRL(commercial.contractsValue.value)}: ver os contratos fechados em ${inPeriod}`}
                    />
                    <MiniKpi
                      label="Conversão"
                      value={
                        commercial.conversion.value == null
                          ? "—"
                          : `${commercial.conversion.value}%`
                      }
                      delta={
                        commercial.conversion.value == null
                          ? NO_BASE
                          : deltaOrNoBase(
                              commercial.conversion.value,
                              commercial.conversion.previous,
                              { kind: "pp" },
                            )
                      }
                      to={conversionRef}
                      hint={`Conversão ${commercial.conversion.value == null ? "sem fechamento" : `${commercial.conversion.value}%`}: ver as negociações ganhas e perdidas em ${inPeriod}`}
                    />
                  </div>
                )}
              </div>
              {canCommercial ? (
                <CardFoot onClick={go("DashboardComercial")}>
                  Ver painel comercial
                </CardFoot>
              ) : null}
            </section>

            <section
              aria-labelledby="h-stage"
              className={cn(CARD, "flex flex-col")}
              data-tour="overview-stages"
            >
              <div className={CARD_HEAD}>
                <div>
                  <h2 id="h-stage" className={CARD_TITLE}>
                    <FolderKanban
                      className={CARD_TITLE_ICON}
                      aria-hidden="true"
                    />
                    Projetos por etapa{" "}
                    <span className="font-normal text-muted-foreground tabular-nums">
                      · {stageTotal}
                    </span>
                  </h2>
                  <p className={CARD_SUB}>Cada projeto em uma etapa só</p>
                </div>
              </div>
              <div className={cn(CARD_BODY, "flex-1")}>
                {loading.stages ? (
                  <Skeleton className="h-[4.5rem] w-full" />
                ) : (
                  <>
                    {/* Cada segmento e cada número da legenda abrem o recorte
                        da etapa. O segmento é estreito (8px, reto): é a legenda
                        que leva o foco do teclado, e o segmento é atalho de
                        mouse. */}
                    <div
                      className="mt-1 mb-4 flex h-2 gap-[2px]"
                      role="img"
                      aria-label={STAGES.map(
                        (s) => `${s.label} ${projectStages[s.key]}`,
                      ).join(", ")}
                    >
                      {stageTotal === 0 ? (
                        <span className="block h-full flex-1 bg-chart-wash" />
                      ) : (
                        STAGES.filter((s) => projectStages[s.key] > 0).map(
                          (s) => (
                            <span
                              key={s.key}
                              className={cn(
                                "block h-full cursor-pointer hover:brightness-[1.08]",
                                s.swatch,
                              )}
                              style={{ flex: projectStages[s.key] }}
                              onClick={() =>
                                openDetail(
                                  recorte(`projetos.etapa.${s.recorte}`),
                                )
                              }
                              {...bindStageTip(() => (
                                <>
                                  <TipTitle>{s.label}</TipTitle>
                                  <TipRow
                                    swatch={s.swatch}
                                    label="Projetos"
                                    value={`${projectStages[s.key]} de ${stageTotal}`}
                                  />
                                  <TipHint>Clique para ver os projetos</TipHint>
                                </>
                              ))}
                            />
                          ),
                        )
                      )}
                    </div>
                    <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0">
                      {STAGES.map((s, stageIndex) => {
                        const to = recorte(`projetos.etapa.${s.recorte}`);
                        return (
                          <li key={s.key} className="min-w-0">
                            <button
                              type="button"
                              {...{ [FICHA_ATTR]: refKey(to) }}
                              aria-label={`${s.label}: ${plural(projectStages[s.key], "projeto", "projetos")}. Ver os projetos`}
                              onClick={() => openDetail(to)}
                              className="group -m-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer flex-col gap-0.5 rounded-md border border-transparent p-1.5 text-left [font:inherit] text-inherit transition-colors hover:border-faint hover:bg-elevated focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none"
                            >
                              <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-soft">
                                <ChartKey className={s.swatch} />
                                {s.label}
                                <ChevronRight
                                  className="ml-auto size-3.5 shrink-0 text-faint group-hover:text-foreground"
                                  aria-hidden="true"
                                />
                              </span>
                              <strong className="text-[1.25rem] font-bold tabular-nums">
                                {projectStages[s.key]}
                                <small className="ml-1 text-[0.75rem] font-medium text-muted-foreground">
                                  {stageShares[stageIndex]}%
                                </small>
                              </strong>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
              {canExecutive ? (
                <CardFoot onClick={go("DashboardExecutivo")}>
                  Ver painel executivo
                </CardFoot>
              ) : null}
            </section>
          </div>

          {/* PRÓXIMAS ENTREGAS */}
          <section
            aria-labelledby="h-del"
            className={CARD}
            data-tour="overview-deliveries"
          >
            <div className={CARD_HEAD}>
              <div>
                <h2 id="h-del" className={CARD_TITLE}>
                  <Clock className={CARD_TITLE_ICON} aria-hidden="true" />
                  Próximas entregas · 15 dias{" "}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    · {upcomingDeliveriesCount}
                  </span>
                </h2>
              </div>
            </div>
            <div className={CARD_BODY}>
              {loading.deliveries ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : upcomingDeliveries.length === 0 ? (
                <p className="m-0 flex items-center gap-2 py-1 text-[0.875rem] text-muted-foreground">
                  <CalendarCheck
                    className="size-4 shrink-0 text-faint"
                    aria-hidden="true"
                  />
                  Nenhuma entrega nos próximos 15 dias.
                </p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {upcomingDeliveries.map(({ task, daysRemaining }) => {
                    const due = parseISO(task.due_date!);
                    /* A linha inteira abre a ficha da tarefa (botão esticado
                       por baixo, `.hit-btn` do protótipo); o nome do projeto
                       fica por cima e abre a ficha do projeto. */
                    const to: DetailRef = { kind: "tarefa", id: task.id };
                    return (
                      <li
                        key={task.id}
                        className="relative grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3.5 rounded-md border-t px-2 py-2.5 first:border-t-0 hover:bg-muted [&:has(>button[data-hit]:focus-visible)]:shadow-[0_0_0_1px_var(--color-ring)]"
                      >
                        <span className="w-11 rounded-md bg-muted py-1 text-center leading-[1.1]">
                          <b className="block text-[1rem] tabular-nums">
                            {format(due, "dd")}
                          </b>
                          <span className="text-[0.6875rem] text-muted-foreground lowercase">
                            {weekdayShort(due)}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[0.875rem] font-medium">
                            {task.project ? (
                              <EntityLink
                                to={{ kind: "projeto", id: task.project.id }}
                                className="relative z-[1]"
                              >
                                {task.project.name}
                              </EntityLink>
                            ) : (
                              "Sem projeto"
                            )}
                          </span>
                          <span className="block truncate text-[0.75rem] text-muted-foreground">
                            {task.title} ·{" "}
                            {task.responsible?.name ?? "Sem responsável"} ·
                            Prioridade{" "}
                            {labelOf(
                              TASK_PRIORITY,
                              task.priority as TaskPriority,
                            )}
                          </span>
                        </span>
                        <span className="text-right text-[0.8125rem] whitespace-nowrap tabular-nums">
                          {daysRemaining <= 3 ? (
                            <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-status-warn-ink">
                              <TriangleAlert
                                className="size-[0.8125rem] shrink-0"
                                aria-hidden="true"
                              />
                              em {plural(daysRemaining, "dia", "dias")}
                            </span>
                          ) : (
                            `em ${plural(daysRemaining, "dia", "dias")}`
                          )}
                        </span>
                        <button
                          type="button"
                          data-hit=""
                          {...{ [FICHA_ATTR]: refKey(to) }}
                          aria-label={`Abrir tarefa ${task.title}`}
                          onClick={() => openDetail(to)}
                          className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none"
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
      {stageTipNode}
    </div>
  );
}

/* Zero é "Em dia"; acima de zero, o nível que a decisão do usuário deu ao item. */
function attentionStatus(
  count: number,
  level: "crit" | "warn",
): AttentionStatus {
  return count > 0 ? level : "ok";
}

/* As classes do `.card` do protótipo — shadow-xs é o `0 1px 2px` de lá. */
const CARD = "min-w-0 rounded-xl border bg-card shadow-xs";
const CARD_HEAD =
  "flex items-start justify-between gap-3 px-5 pt-[1.125rem] pb-3";
/* `.card__head` de prototypes/graficos.html: quebra a legenda e o botão
   "Tabela" para baixo do título quando não cabem ao lado. */
const CHART_HEAD =
  "flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pt-[1.125rem] pb-3";

/* A legenda do Fluxo de caixa: traço para as linhas, quadrado lavado (com o
   contorno do acento a 35%) para a faixa do resultado. */
const CASH_LEGEND = [
  { label: "Recebido", swatch: "bg-chart-accent", line: true },
  { label: "Pago", swatch: "bg-chart-neutral", line: true },
  {
    label: "Resultado",
    swatch: "bg-chart-wash",
    keyClassName: "inset-ring inset-ring-chart-accent/35",
  },
];
const CARD_TITLE = "m-0 flex items-center gap-2 text-[0.9375rem] font-semibold";
const CARD_TITLE_ICON = "size-4 shrink-0 text-soft";
const CARD_SUB = "mt-0.5 text-[0.75rem] text-muted-foreground";
const CARD_BODY = "px-5 pb-5";

function CardFoot({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex justify-end border-t px-5 py-2.5">
      <button
        type="button"
        onClick={onClick}
        className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-1 py-0.5 text-[0.8125rem] font-medium text-soft underline-offset-[3px] hover:text-foreground hover:underline focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none"
      >
        {children}
        <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
}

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
  label: ReactNode;
  value: string;
  delta: Delta;
  reference: string;
  hero?: boolean;
  loading: boolean;
  className?: string;
  /* O recorte por trás do número (`button.kpi` do protótipo): o cartão vira
     botão com chevron. Carregando, é cartão parado. */
  to?: DetailRef;
  hint?: string;
}) {
  const classes = cn(
    CARD,
    "flex flex-col gap-1 px-[1.125rem] py-4 lg:px-6 lg:py-5",
    hero && "bg-elevated max-lg:order-first max-lg:col-span-2",
    className,
  );
  /* `span` com display de bloco, e não `p`: dentro de um <button> só cabe
     conteúdo de frase. */
  const body = (
    <>
      <span
        className={cn(
          "m-0 flex flex-wrap items-center gap-1.5 text-[0.875rem] font-medium text-muted-foreground",
          to && !loading && "pr-5",
        )}
      >
        {label}
      </span>
      {loading ? (
        <>
          <Skeleton className={cn("w-32", hero ? "h-10" : "h-8")} />
          <Skeleton className="h-[1.125rem] w-20" />
        </>
      ) : (
        <>
          <span
            className={cn(
              "m-0 block font-bold tracking-tight whitespace-nowrap text-foreground tabular-nums",
              hero
                ? "text-[2rem] leading-10 lg:text-[2.25rem]"
                : "text-2xl leading-8",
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
  );
  if (to && !loading) {
    return (
      <ClickableStat
        to={to}
        label={hint ?? ""}
        className={cn(
          classes,
          "focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none",
        )}
      >
        {body}
      </ClickableStat>
    );
  }
  return <div className={classes}>{body}</div>;
}

/*
  O MINI-KPI do Comercial do mês. Clicável (`to`), ganha a mesma affordance do
  KPI — fundo e borda no hover, chevron — em escala de mini: o chevron vai ao
  lado do rótulo, e a margem negativa mantém o número no lugar de sempre.
*/
function MiniKpi({
  label,
  value,
  delta,
  to,
  hint,
}: {
  label: string;
  value: ReactNode;
  delta: Delta;
  to?: DetailRef;
  hint?: string;
}) {
  const openDetail = useOpenDetail();
  const body = (
    <>
      <span className="m-0 flex items-center gap-1 text-[0.75rem] text-muted-foreground">
        {label}
        {to ? (
          <ChevronRight
            className="ml-auto size-3.5 shrink-0 text-faint group-hover:text-foreground"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="my-0.5 block text-[1.25rem] leading-7 font-bold tracking-[-0.02em] whitespace-nowrap tabular-nums">
        {value}
      </span>
      <span className="text-[0.75rem]">
        <DeltaText delta={delta} />
      </span>
    </>
  );
  if (!to) return <div>{body}</div>;
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={hint}
      onClick={() => openDetail(to)}
      className="group -m-2 block w-[calc(100%+1rem)] cursor-pointer rounded-md border border-transparent p-2 text-left [font:inherit] text-inherit transition-colors hover:border-faint hover:bg-elevated focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none"
    >
      {body}
    </button>
  );
}
