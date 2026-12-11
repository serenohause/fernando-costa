import { useMemo, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CircleAlert,
  CircleCheck,
  Flame,
  Layers,
  OctagonX,
  Siren,
  Target,
  Users,
} from "lucide-react";
import { z } from "zod";
import ErrorState from "@/components/shared/ErrorState";
import {
  EntityLink,
  FICHA_ATTR,
  refKey,
  useOpenDetail,
  type DetailRef,
} from "@/components/shared/detail-window";
import {
  ActiveFilterChips,
  FilterBar,
  FiltersPopover,
  PeriodPicker,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from "@/components/shared/filter-bar";
import { InfoTip, TipLabel, type DicaId } from "@/components/shared/info-tip";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { useActivityReadScope } from "@/features/activities/hooks";
import { usePhaseLabel } from "@/features/kanban/hooks";
import { COLLABORATOR_ROLE, labelOf } from "@/lib/enums";
import { presetToPeriod, todayLocal } from "@/lib/period";
import { privateName } from "@/lib/privacy";
import { cn } from "@/lib/utils";
import { Sig, nodeHasMask } from "@/components/shared/Sigilo";
import { useExecutiveDashboard } from "../hooks";
import { OPERATIONAL_ROLES, unassignedProjects } from "../list";
import { computeDelta, plural, type Delta } from "../overview";
import { serializeProjetosRecorte, type ProjetosRecorte } from "../recortes";
import { serializeAtvRecorte } from "@/features/activities/recortes";
import type { ExecutiveFilters } from "../types";
import AttentionTile, {
  AttentionStrip,
  type AttentionStatus,
} from "./AttentionTile";
import DeltaText from "./DeltaText";
import { BarList, BarListRow, ChartLegend } from "./chart-parts";
import { TipRow, TipTitle, usePanelTip } from "./PanelTip";

/*
  "PAINEL EXECUTIVO" — o redesenho aprovado em prototypes/paineis.html (tela
  #executivo), que para esta tela substitui projeto-original/ como fonte da
  verdade visual. A pergunta do painel: "a entrega anda? o time aguenta?".

  Ordem dos blocos, a do protótipo: faixa de alerta, "Precisa de atenção",
  capacidade do time + distribuição por fase, progresso dos projetos e, pequena
  no fim, a produtividade das atividades. No celular (< 48rem) as tabelas viram
  cartões empilhados.

  NENHUMA CONTA MORA AQUI: os números vêm de `useExecutiveDashboard`; as contas
  novas estão em executive.ts e as antigas em list.ts. O QUE O MÊS ALCANÇA está
  escrito no cabeçalho de executive.ts — projeto é estado atual, atividade é a
  fotografia no fim do período.

  ESTE PAINEL NÃO ESCREVE NADA.

  OS NÚMEROS E AS LINHAS ABREM A JANELA DE DETALHE (prototypes/janelas.html),
  no lugar da antiga gaveta de projetos (ExecutiveDrilldownDialog) e da
  navegação para Projetos: cada ladrilho, cada barra de fase e os três números
  do progresso abrem o RECORTE de projetos (`projetos.<recorte>`, com os filtros
  da barra no id — o mesmo conjunto que o número contou); cada linha de projeto
  abre a ficha do projeto; o nome do cliente, a ficha do cliente. A janela
  sempre tem destino, e o que a pessoa lê nela a RLS decide.

  A CAPACIDADE DO TIME abre a FICHA DO COLABORADOR (no lugar da antiga gaveta
  CollaboratorProjectsDialog): dados, atividades abertas e em atraso (cada uma
  um recorte) e os projetos dele. O balde "Sem responsável no Fluxo do
  Projeto" não é pessoa: abre o recorte `projetos.sem-responsavel`, com os
  filtros da barra — o mesmo conjunto que a linha contou.
*/

/*
  O RECORTE E OS FILTROS (padrão de filtro, prototypes/filtros.html): o
  PeriodPicker dos painéis — sem busca, sem "Todo o período" e sem "Próximos",
  padrão "Este mês" — e Projeto e Colaborador dentro de "Filtros". Tudo na URL.
*/
const PANEL_PERIOD_OPTIONS = { future: false, all: false };
const FILTER_SCHEMA = z.object({ projeto: z.guid(), colaborador: z.guid() });
const FILTER_DEFAULTS = { projeto: "", colaborador: "" };

/*
  ═══ O RÓTULO DIZ DE QUEM É O NÚMERO ═══

  A leitura de `activities` é a única estreita do sistema (migrations 0038 e
  0059): quem não tem can_view nem can_edit no menu Atividades, e não é Diretor,
  lê só as próprias e as de quem coordena. O Financeiro abre este painel nessas
  condições. Com rótulo fixo ele leria "Atividades atrasadas: 0" — a carga dele —
  no lugar em que a diretoria lê o escritório.

  O número é o mesmo; muda a frase. Quem lê o escritório inteiro vê o microcopy
  do protótipo, palavra por palavra. Enquanto a policy da 0059 estiver de pé,
  tirar este condicional é pôr o número de uma pessoa com o nome do escritório.
*/
const ACTIVITY_LABELS = {
  office: {
    lateTile: "Atividades atrasadas",
    productivityTitle: "Produtividade das atividades",
    capacitySub: "Atividades abertas por pessoa",
  },
  personal: {
    lateTile: "Minhas atividades atrasadas",
    productivityTitle: "Produtividade das minhas atividades",
    capacitySub: "Só as atividades que você pode ver, por pessoa",
  },
} as const;

export default function DashboardExecutivo() {
  const queryClient = useQueryClient();
  const openDetail = useOpenDetail();
  const phaseLabel = usePhaseLabel();

  const today = todayLocal();
  const periodDefault = useMemo(
    () => presetToPeriod("este-mes", today),
    [today],
  );
  const periodConfig = useMemo(
    () => ({ default: periodDefault, options: PANEL_PERIOD_OPTIONS }),
    [periodDefault],
  );
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, periodConfig);
  const picked = filter.period ?? periodDefault;
  /* "Personalizado" ainda sem data não recorta: segue o padrão até o primeiro
     dia ser escolhido. */
  const period = picked.k === "custom" && !picked.from ? periodDefault : picked;

  const { readsAllActivities } = useActivityReadScope();
  const labels = ACTIVITY_LABELS[readsAllActivities ? "office" : "personal"];

  /* Memoizado porque `scopeProjects` recorta a lista a partir dele. */
  const filters = useMemo<ExecutiveFilters>(
    () => ({
      period,
      projectId: filter.values.projeto || null,
      collaboratorId: filter.values.colaborador || null,
    }),
    [period, filter.values.projeto, filter.values.colaborador],
  );

  const {
    windows,
    projects,
    allProjects,
    collaborators,
    activity,
    previousActivity,
    operational,
    phases,
    attention,
    capacity,
    progress,
    responsibleByProject,
    loading,
    isError,
    error,
  } = useExecutiveDashboard(filters);

  /* "Sem responsável" da faixa de alerta: a MESMA conta do recorte
     `projetos.sem-responsavel` e do balde do fim da Capacidade do time. */
  const unassigned = unassignedProjects(projects, responsibleByProject).length;

  /* O recorte de projetos com os filtros da barra, e a ficha do projeto. */
  const projectsCut = (kind: RecorteKind): DetailRef => ({
    kind: "recorte",
    id: serializeProjetosRecorte(
      {
        ...kind,
        scopeProjectId: filters.projectId,
        collaboratorId: filters.collaboratorId,
      } as ProjetosRecorte,
    ),
  });
  /* "Atividades atrasadas" abre as ATIVIDADES que o ladrilho contou (o mesmo
     WHERE de `useActivityCounts`, no fim do período), com os filtros da barra. */
  const lateActivitiesCut: DetailRef = {
    kind: "recorte",
    id: serializeAtvRecorte({
      kind: "atrasadas",
      period,
      collaboratorId: filters.collaboratorId,
      projectId: filters.projectId,
      priority: null,
    }),
  };
  const projectRef = (id: string): DetailRef => ({ kind: "projeto", id });

  /* Os colaboradores do terceiro filtro: ativos nas três funções que executam
     projeto — o mesmo conjunto da capacidade do time. */
  const operationalCollaborators = collaborators.filter(
    (collaborator) =>
      collaborator.status === "active" &&
      OPERATIONAL_ROLES.includes(collaborator.role),
  );

  const projectOptions = allProjects.map((project) => ({
    value: project.id,
    label: privateName("project", project.id, project.name),
  }));
  const collaboratorOptions = operationalCollaborators.map((collaborator) => ({
    value: collaborator.id,
    label: collaborator.name,
  }));
  const projectName =
    projectOptions.find((o) => o.value === filter.values.projeto)?.label ?? "";
  const collaboratorName =
    collaboratorOptions.find((o) => o.value === filter.values.colaborador)
      ?.label ?? "";
  const clearPopoverFilters = () =>
    filter.set({ projeto: "", colaborador: "" });

  const filterFields: FilterField[] = [
    {
      type: "combo",
      key: "projeto",
      label: "Projeto",
      all: "Todos projetos",
      /* Os projetos ativos SEM o recorte da própria barra: filtrar por um
         projeto não pode esvaziar a lista de opções. */
      options: projectOptions,
      value: filter.values.projeto,
      onChange: (projeto) => filter.set({ projeto }),
      emptyText: "Nenhum projeto com esse nome",
    },
    {
      type: "select",
      key: "colaborador",
      label: "Colaborador",
      all: "Todos colaboradores",
      options: collaboratorOptions,
      value: filter.values.colaborador,
      onChange: (colaborador) => filter.set({ colaborador }),
    },
  ];

  const activeFilters: ActiveFilter[] = [
    ...(filter.values.projeto
      ? [
          {
            key: "projeto",
            label: "Projeto",
            value: projectName,
            onRemove: () => filter.set({ projeto: "" }),
          },
        ]
      : []),
    ...(filter.values.colaborador
      ? [
          {
            key: "colaborador",
            label: "Colaborador",
            value: collaboratorName,
            onRemove: () => filter.set({ colaborador: "" }),
          },
        ]
      : []),
  ];

  /*
    A LEGENDA DO PERÍODO. Em recorte que chega a hoje o microcopy é o do
    protótipo, sem acréscimo: a fotografia é "agora". Num recorte que já
    terminou, o que é fotografia diz o dia dela ("em 30/11"), para ninguém ler
    o retrato de novembro como o de hoje.
  */
  const { comparison, current } = windows;
  const asOf = comparison.inProgress ? "" : ` em ${current.cutoffLabel}`;
  const ref = comparison.reference;

  const maxOpen = Math.max(0, ...capacity.map((row) => row.open));
  const maxPhase = Math.max(0, ...phases.bars.map((bar) => bar.count));
  const { bind: bindTip, node: tipNode } = usePanelTip();

  return (
    <div>
      {/* Cabeçalho: título à esquerda, período e Filtros à direita a partir de lg. */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-bold leading-8 tracking-tight text-foreground">
            Painel Executivo
          </h1>
          <p className="mt-1 text-muted-foreground">
            Consolidação em tempo real de projetos, fluxo e atividades
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 max-sm:flex-col max-sm:items-stretch">
          <FilterBar label="Filtrar Painel Executivo">
            <PeriodPicker
              value={picked}
              onChange={filter.setPeriod}
              options={PANEL_PERIOD_OPTIONS}
              maxMonth={{
                y: Number(today.slice(0, 4)),
                m: Number(today.slice(5, 7)),
              }}
              dateBy="por data da atividade"
              today={today}
              dataTour="executive-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Painel Executivo"
              resultCount={projects.length}
              onClear={clearPopoverFilters}
              dataTour="executive-filters"
            />
          </FilterBar>
        </div>
      </div>

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/*
        ERRO É ESTADO DA TELA INTEIRA, como na Visão Geral: "0 atrasadas" e
        "nenhum projeto em risco" porque a leitura falhou seria pior que um
        painel que não abre. Cabeçalho e filtros continuam de pé.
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
          {/* 1. FAIXA DE ALERTA */}
          <AttentionStrip
            label="Alertas"
            cols={5}
            loading={loading.alerts}
            dataTour="executive-projects"
          >
            <>
              <AttentionTile
                status={levelOf(operational.atRisk, "warn")}
                label="Em risco"
                dica="ex-risco"
                value={operational.atRisk}
                sub={`de ${operational.totalProjects} projetos ativos`}
                hint="Ver lista"
                to={projectsCut({ k: "risco" })}
              />
              <AttentionTile
                status={levelOf(operational.blocked, "crit")}
                label="Bloqueados"
                dica="ex-bloqueados"
                value={operational.blocked}
                sub={plural(operational.blocked, "projeto", "projetos")}
                hint="Ver lista"
                to={projectsCut({ k: "bloqueados" })}
              />
              <AttentionTile
                status={levelOf(operational.awaitingClient, "warn")}
                label="Aguardando cliente"
                dica="ex-aguardando"
                value={operational.awaitingClient}
                sub={plural(operational.awaitingClient, "projeto", "projetos")}
                hint="Ver lista"
                to={projectsCut({ k: "aguardando" })}
              />
              <AttentionTile
                status={levelOf(activity.overdue, "crit")}
                label={labels.lateTile}
                dica="ex-atrasadas"
                value={activity.overdue}
                sub={`prazo vencido${asOf}`}
                hint="Ver lista"
                to={lateActivitiesCut}
              />
              <AttentionTile
                status={levelOf(unassigned, "warn")}
                label="Sem responsável"
                dica="ex-sem-resp"
                value={unassigned}
                sub="definir no Fluxo"
                hint="Ver lista"
                to={projectsCut({ k: "sem-responsavel" })}
              />
            </>
          </AttentionStrip>

          {/* 2. PRECISA DE ATENÇÃO */}
          <section
            aria-labelledby="h-need"
            data-tour="executive-attention"
            className={CARD}
          >
            <div className={CARD_HEAD}>
              <div>
                <h2 id="h-need" className={CARD_TITLE}>
                  <Siren className={CARD_TITLE_ICON} aria-hidden="true" />
                  <TipLabel dica="ex-atencao">Precisa de atenção</TipLabel>
                  <span className="font-normal text-muted-foreground tabular-nums">
                    · {attention.length}
                  </span>
                </h2>
                <p className={CARD_SUB}>
                  Projetos em risco ou bloqueados, mais tempo parado primeiro
                </p>
              </div>
            </div>
            <div className={cn(CARD_BODY, "overflow-x-auto")}>
              {loading.attention ? (
                <RowsSkeleton />
              ) : attention.length === 0 ? (
                <EmptyLine>Nenhum projeto em risco ou bloqueado.</EmptyLine>
              ) : (
                <table className="w-full border-collapse text-[0.875rem] max-md:block">
                  <thead className="max-md:hidden">
                    <tr>
                      {[
                        "Projeto",
                        "Fase",
                        "Situação",
                        "Motivo",
                        "Responsável",
                      ].map((label) => (
                        <th key={label} className={TH}>
                          {label}
                        </th>
                      ))}
                      <th className={cn(TH, "text-right")}>
                        <span className="inline-flex items-center gap-1">
                          <InfoTip dica="ex-parado-ha" size="sm" />
                          Parado há
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="max-md:block">
                    {attention.map((row) => {
                      const blocked = row.status === "blocked";
                      const phase = phaseLabel(row.project.current_phase);
                      const responsible =
                        row.responsible?.name ?? "Sem responsável";
                      const idle = plural(row.idleDays, "dia", "dias");
                      return (
                        <tr
                          key={row.project.id}
                          {...rowLink(projectRef(row.project.id), openDetail)}
                          aria-label={`Abrir projeto ${privateName("project", row.project.id, row.project.name)}`}
                          className="group/row cursor-pointer focus-visible:outline-none max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:border-b max-md:py-3 max-md:last:border-b-0"
                        >
                          <td className={cn(TD, "max-md:col-start-1")}>
                            <span className="font-medium">
                              <Sig>{privateName("project", row.project.id, row.project.name)}</Sig>
                            </span>
                            <span className="block text-[0.75rem] text-muted-foreground">
                              <ClientName client={row.project.client} />
                            </span>
                          </td>
                          <td className={cn(TD, "max-md:hidden")}>{phase}</td>
                          <td
                            className={cn(
                              TD,
                              "max-md:col-start-2 max-md:row-start-1 max-md:text-right",
                            )}
                          >
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-px text-[0.75rem] font-medium whitespace-nowrap",
                                blocked
                                  ? "border-status-crit-border bg-status-crit-surface text-status-crit-ink"
                                  : "border-status-warn-border bg-status-warn-surface text-status-warn-ink",
                              )}
                            >
                              {blocked ? (
                                <OctagonX
                                  className="size-[0.8125rem] shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Flame
                                  className="size-[0.8125rem] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              {blocked ? "Bloqueado" : "Em risco"}
                            </span>
                          </td>
                          <td
                            className={cn(
                              TD,
                              "max-md:col-span-full max-md:text-[0.8125rem] max-md:text-soft",
                            )}
                          >
                            {row.reason}
                          </td>
                          <td className={cn(TD, "max-md:hidden")}>
                            {responsible}
                          </td>
                          <td
                            className={cn(
                              TD,
                              "text-right whitespace-nowrap tabular-nums max-md:hidden",
                            )}
                          >
                            {idle}
                          </td>
                          <td className="hidden max-md:col-span-full max-md:block max-md:text-[0.75rem] max-md:text-muted-foreground">
                            {phase} · {responsible} · parado há {idle}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* 3 e 4. CAPACIDADE DO TIME + DISTRIBUIÇÃO POR FASE */}
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            <section
              aria-labelledby="h-cap"
              data-tour="executive-team"
              className={cn(CARD, "flex flex-col")}
            >
              <div className={CHART_HEAD}>
                <div>
                  <h2 id="h-cap" className={CARD_TITLE}>
                    <Users className={CARD_TITLE_ICON} aria-hidden="true" />
                    <TipLabel dica="ex-capacidade">Capacidade do time</TipLabel>
                  </h2>
                  <p className={CARD_SUB}>
                    {labels.capacitySub}
                    {asOf}, mais carregado primeiro
                  </p>
                </div>
                <ChartLegend
                  items={[
                    { label: "Em dia", swatch: "bg-chart-neutral" },
                    { label: "Atrasadas", swatch: "bg-status-crit-ink" },
                  ]}
                />
              </div>
              <div className={cn(CARD_BODY, "flex-1")}>
                {loading.capacity ? (
                  <RowsSkeleton />
                ) : capacity.length === 0 ? (
                  <EmptyLine>
                    Ninguém com projeto ativo ou atividade aberta.
                  </EmptyLine>
                ) : (
                  capacity.map(({ load, open, late }) => {
                    const to: DetailRef = load.needsAction
                      ? projectsCut({ k: "sem-responsavel" })
                      : { kind: "colaborador", id: load.id };
                    return (
                      <div
                        key={load.id}
                        {...rowLink(to, openDetail)}
                        {...bindTip(() => (
                          <>
                            <TipTitle>{load.name}</TipTitle>
                            <TipRow
                              label="Projetos ativos"
                              value={load.projectCount}
                            />
                            {load.needsAction ? null : (
                              <>
                                <TipRow
                                  swatch="bg-chart-neutral"
                                  label="Em dia"
                                  value={open - late}
                                />
                                <TipRow
                                  swatch="bg-status-crit-ink"
                                  label="Atrasadas"
                                  value={late}
                                />
                              </>
                            )}
                          </>
                        ))}
                        className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 rounded-md border-t px-2 py-2.5 first:border-t-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none max-sm:grid-cols-1"
                      >
                        <span className="truncate text-[0.875rem] font-medium">
                          {load.name}
                          {load.role ? (
                            <small className="ml-1.5 font-normal text-muted-foreground">
                              {labelOf(COLLABORATOR_ROLE, load.role)}
                            </small>
                          ) : null}
                        </span>
                        <span className="inline-flex items-center justify-end gap-2.5 text-right text-[0.75rem] whitespace-nowrap text-soft tabular-nums max-sm:justify-start">
                          <span>
                            <b className="font-semibold text-foreground">
                              {load.projectCount}
                            </b>{" "}
                            {load.projectCount === 1 ? "projeto" : "projetos"}
                          </span>
                          {load.needsAction ? (
                            /* O balde sem responsável não é pessoa: não tem
                               atividade. O que ele pede é uma ação no Fluxo. */
                            <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-status-warn-ink">
                              <CircleAlert
                                className="size-[0.8125rem] shrink-0"
                                aria-hidden="true"
                              />
                              Definir no Fluxo do Projeto
                            </span>
                          ) : (
                            <>
                              <span>
                                <b className="font-semibold text-foreground">
                                  {open}
                                </b>{" "}
                                {open === 1 ? "aberta" : "abertas"}
                              </span>
                              {late > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-status-crit-ink">
                                  <CircleAlert
                                    className="size-[0.8125rem] shrink-0"
                                    aria-hidden="true"
                                  />
                                  {late} {late === 1 ? "atrasada" : "atrasadas"}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  0 atrasadas
                                </span>
                              )}
                            </>
                          )}
                        </span>
                        {load.needsAction ? null : (
                          <div
                            className="col-span-full flex h-1.5 gap-[2px]"
                            aria-hidden="true"
                          >
                            {open - late > 0 && maxOpen > 0 ? (
                              <span
                                className="block h-full bg-chart-neutral"
                                style={{
                                  width: `${((open - late) / maxOpen) * 100}%`,
                                }}
                              />
                            ) : null}
                            {late > 0 && maxOpen > 0 ? (
                              <span
                                className="block h-full bg-status-crit-ink"
                                style={{ width: `${(late / maxOpen) * 100}%` }}
                              />
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <section
              aria-labelledby="h-phase"
              data-tour="executive-phases"
              className={cn(CARD, "flex flex-col")}
            >
              <div className={CARD_HEAD}>
                <div>
                  <h2 id="h-phase" className={CARD_TITLE}>
                    <Layers className={CARD_TITLE_ICON} aria-hidden="true" />
                    <TipLabel dica="ex-fases">Distribuição por fase</TipLabel>
                  </h2>
                  <p className={CARD_SUB}>Projetos ativos por fase atual</p>
                </div>
              </div>
              <div className={cn(CARD_BODY, "flex-1")}>
                {loading.phases ? (
                  <RowsSkeleton />
                ) : phases.bars.length === 0 ? (
                  <EmptyLine>Nenhum projeto ativo.</EmptyLine>
                ) : (
                  <>
                    {/* `.blist` (prototypes/graficos.html): lavado do acento
                        com o fio de 2px na base; a linha abre o recorte da
                        fase. */}
                    <BarList>
                      {phases.bars.map((bar) => (
                        <BarListRow
                          key={bar.phase}
                          label={bar.label}
                          value={bar.count}
                          ratio={maxPhase > 0 ? bar.count / maxPhase : 0}
                          {...rowLink(
                            projectsCut({ k: "fase", phase: bar.phase }),
                            openDetail,
                          )}
                          aria-label={`${bar.label}: ${plural(bar.count, "projeto", "projetos")}. Ver os projetos`}
                          {...bindTip(() => (
                            <>
                              <TipTitle>{bar.label}</TipTitle>
                              <TipRow
                                swatch="bg-chart-accent"
                                label="Projetos"
                                value={bar.count}
                              />
                            </>
                          ))}
                        />
                      ))}
                    </BarList>
                    {phases.empty.length > 0 ? (
                      <p
                        className="mt-2 text-[0.75rem] text-muted-foreground"
                        title={phases.empty.join(", ")}
                      >
                        {plural(
                          phases.empty.length,
                          "fase sem projeto",
                          "fases sem projeto",
                        )}
                        : {phases.empty.join(", ")}.
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </section>
          </div>

          {/* 5. PROGRESSO DOS PROJETOS */}
          <section
            aria-labelledby="h-prog"
            data-tour="executive-progress"
            className={CARD}
          >
            <div className={CHART_HEAD}>
              <div>
                <h2 id="h-prog" className={CARD_TITLE}>
                  <Target className={CARD_TITLE_ICON} aria-hidden="true" />
                  <TipLabel dica="ex-progresso">Progresso dos projetos</TipLabel>
                </h2>
                <p className={CARD_SUB}>Menor progresso primeiro</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-soft">
                <i className="h-3 w-px bg-faint" aria-hidden="true" />
                marcas em 30% e 80%
              </span>
            </div>
            <div className={CARD_BODY}>
              {loading.progress ? (
                <RowsSkeleton />
              ) : progress.sorted.length === 0 ? (
                <EmptyLine>Nenhum projeto ativo.</EmptyLine>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2 rounded-md border bg-elevated px-4 py-3 text-[0.875rem] text-soft">
                    <SummaryButton
                      to={projectsCut({ k: "progresso", band: "todos" })}
                      label={`Progresso médio ${progress.averageProgress}%: ver o progresso dos projetos`}
                    >
                      Progresso médio{" "}
                      <b className="text-[1rem] text-foreground tabular-nums">
                        {progress.averageProgress}%
                      </b>
                    </SummaryButton>
                    <SummaryButton
                      to={projectsCut({ k: "progresso", band: "abaixo30" })}
                      label={`${progress.below30} abaixo de 30%: ver os projetos`}
                    >
                      <b className="text-[1rem] text-foreground tabular-nums">
                        {progress.below30}
                      </b>{" "}
                      abaixo de 30%
                    </SummaryButton>
                    <SummaryButton
                      to={projectsCut({ k: "progresso", band: "acima80" })}
                      label={`${progress.above80} acima de 80%: ver os projetos`}
                    >
                      <b className="text-[1rem] text-foreground tabular-nums">
                        {progress.above80}
                      </b>{" "}
                      acima de 80%
                    </SummaryButton>
                  </div>
                  <div role="list">
                    {progress.sorted.map((row, index) => (
                      <div
                        key={row.project.id}
                        role="listitem"
                        data-tour={index === 0 ? "executive-list" : undefined}
                        {...rowLink(projectRef(row.project.id), openDetail)}
                        aria-label={`Abrir projeto ${privateName("project", row.project.id, row.project.name)}`}
                        className="grid cursor-pointer grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(6rem,1.4fr)_2.75rem] items-center gap-4 rounded-md border-t p-2 text-[0.8125rem] first:border-t-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none max-md:grid-cols-[1fr_2.75rem] max-md:gap-x-3 max-md:gap-y-1"
                      >
                        <span className="min-w-0">
                          <b className="block truncate text-[0.875rem] font-medium">
                            <Sig>{privateName("project", row.project.id, row.project.name)}</Sig>
                          </b>
                          <span className="block truncate text-[0.75rem] text-muted-foreground">
                            <ClientName client={row.project.client} />
                          </span>
                        </span>
                        <span className="block truncate text-soft max-md:hidden">
                          {phaseLabel(row.project.current_phase)}
                        </span>
                        <span className="block truncate text-soft max-md:hidden">
                          {row.responsible?.name ?? "Sem responsável"}
                        </span>
                        <Meter
                          value={row.progressPercent}
                          ticks={PROGRESS_TICKS}
                          className="max-md:col-span-full max-md:row-start-2"
                        />
                        <span className="text-right font-semibold tabular-nums max-md:col-start-2 max-md:row-start-1">
                          {row.progressPercent}%
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 6. PRODUTIVIDADE DAS ATIVIDADES — pequena, no fim */}
          <section
            aria-label={labels.productivityTitle}
            data-tour="executive-activities"
            className={cn(
              CARD,
              "flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3.5",
            )}
          >
            <p className="m-0 flex basis-full items-center gap-1.5 text-[0.8125rem] font-semibold text-soft lg:mr-2 lg:flex-none lg:basis-auto">
              <Activity className="size-3.5 shrink-0" aria-hidden="true" />
              {labels.productivityTitle} · {comparison.periodLabel}
            </p>
            {loading.productivity ? (
              <Skeleton className="h-6 w-80" />
            ) : (
              <>
                <ProdItem
                  label="Em andamento"
                  dica="ex-prod-andamento"
                  value={activity.inProgress}
                  delta={computeDelta(
                    activity.inProgress,
                    previousActivity.inProgress,
                    { kind: "abs" },
                  )}
                />
                <ProdItem
                  label="Concluídas"
                  dica="ex-prod-concluidas"
                  value={activity.completed}
                  delta={computeDelta(
                    activity.completed,
                    previousActivity.completed,
                    { kind: "abs" },
                  )}
                />
                <ProdItem
                  label="Produtividade"
                  dica="ex-prod-pct"
                  value={`${activity.productivity}%`}
                  delta={computeDelta(
                    activity.productivity,
                    previousActivity.productivity,
                    { kind: "pp" },
                  )}
                  reference={ref}
                />
              </>
            )}
          </section>
        </div>
      )}

      {tipNode}
    </div>
  );
}

/* Zero é "Em dia"; acima de zero, o nível que a decisão do usuário deu ao item. */
function levelOf(count: number, level: "crit" | "warn"): AttentionStatus {
  return count > 0 ? level : "ok";
}

/* Os recortes de projeto sem os filtros da barra (que `projectsCut` põe). */
type RecorteKind = ProjetosRecorte extends infer R
  ? R extends ProjetosRecorte
    ? Omit<R, "scopeProjectId" | "collaboratorId">
    : never
  : never;

/* Linha clicável por mouse e teclado (Enter/Espaço). O teclado só vale na
   própria linha: Enter no link do cliente, dentro dela, é do link. */
function rowLinkFn(onOpen: () => void) {
  return {
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onOpen();
      }
    },
  };
}

/* A linha que abre a janela de detalhe: a mesma, com a marca `data-ficha` que
   devolve o foco a ela quando a janela fecha. */
function rowLink(to: DetailRef, open: (ref: DetailRef) => void) {
  return { ...rowLinkFn(() => open(to)), [FICHA_ATTR]: refKey(to) };
}

/* O nome do cliente abre a ficha dele, por cima da linha (o `EntityLink` não
   deixa o clique virar clique da linha). */
function ClientName({
  client,
}: {
  client: { id: string; name: string } | null;
}) {
  if (!client) return <>Sem cliente</>;
  return (
    <EntityLink to={{ kind: "cliente", id: client.id }}>
      {client.name}
    </EntityLink>
  );
}

/* As classes do `.card` do protótipo — as mesmas da Visão Geral. */
const CARD = "min-w-0 rounded-xl border bg-card shadow-xs";
const CARD_HEAD =
  "flex items-start justify-between gap-3 px-5 pt-[1.125rem] pb-3";
const CARD_TITLE = "m-0 flex items-center gap-2 text-[0.9375rem] font-semibold";
const CARD_TITLE_ICON = "size-4 shrink-0 text-soft";
const CARD_SUB = "mt-0.5 text-[0.75rem] text-muted-foreground";
const CARD_BODY = "px-5 pb-5";
/* `.card__head` de prototypes/graficos.html: a legenda quebra para baixo do
   título quando não cabe ao lado. */
const CHART_HEAD =
  "flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pt-[1.125rem] pb-3";
/* As marcas de referência do Progresso dos projetos: as mesmas faixas do
   resumo (abaixo de 30%, acima de 80%). */
const PROGRESS_TICKS = [30, 80];

/* `.table th` / `.table td` do protótipo. */
const TH =
  "border-b px-3 py-2 text-left text-[0.75rem] font-medium whitespace-nowrap text-muted-foreground";
const TD =
  "border-b p-3 align-top group-last/row:border-b-0 group-hover/row:bg-elevated max-md:block max-md:border-0 max-md:p-0 max-md:group-hover/row:bg-transparent";

function SummaryButton({
  to,
  label,
  children,
}: {
  to: DetailRef;
  label: string;
  children: ReactNode;
}) {
  const openDetail = useOpenDetail();
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={label}
      onClick={() => openDetail(to)}
      className="inline-flex cursor-pointer items-baseline gap-1.5 rounded-[4px] border-0 bg-transparent p-0 text-inherit underline-offset-[3px] hover:underline focus-visible:shadow-[0_0_0_1px_var(--color-ring)] focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

function ProdItem({
  label,
  dica,
  value,
  delta,
  reference,
}: {
  label: string;
  dica: DicaId;
  value: ReactNode;
  delta: Delta;
  reference?: string;
}) {
  return (
    <span className="flex items-baseline gap-2 text-[0.8125rem] text-muted-foreground">
      <TipLabel dica={dica}>{label}</TipLabel>{" "}
      <b className={cn("text-[1.125rem] text-foreground tabular-nums", nodeHasMask(value) && "text-muted-foreground")}>
        {value}
      </b>
      <span className="inline-flex items-baseline gap-2 text-[0.75rem]">
        <DeltaText delta={delta} reference={reference} masked={nodeHasMask(value)} />
      </span>
    </span>
  );
}

function RowsSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

function EmptyLine({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 flex items-center gap-2 py-1 text-[0.875rem] text-muted-foreground">
      <CircleCheck className="size-4 shrink-0 text-faint" aria-hidden="true" />
      {children}
    </p>
  );
}
