import { useState } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  Banknote,
  CalendarClock,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleX,
  ClipboardCheck,
  FilePenLine,
  FileText,
  History,
  LogIn,
  Pencil,
  RotateCcw,
  RotateCw,
  Send,
  Trophy,
  User,
  UserRound,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import StatusBadge, {
  type StatusBadgeTone,
} from "@/components/shared/StatusBadge";
import {
  EmptyLine,
  EntityLink,
  EntityList,
  Field,
  Fields,
  FooterButton,
  LateText,
  MetaItem,
  Money,
  MutedText,
  People,
  Person,
  Pill,
  Section,
  DescText,
  Timeline,
  TimelineStep,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  initialsOf,
  type DetailLabel,
} from "@/components/shared/detail-window";
import { useMenuPermissions } from "@/features/auth/hooks";
import { useNegotiationContracts } from "@/features/contracts/hooks";
import ContractEntityRow from "@/features/contracts/components/fichas/ContractEntityRow";
import { useContractProjectSummaries } from "@/features/projects/hooks";
import ProjectEntityRow from "@/features/projects/components/fichas/ProjectEntityRow";
import {
  FUNNEL_STAGE,
  LEAD_ORIGIN,
  LOSS_REASON,
  NEGOTIATION_STATUS,
  labelOf,
  type NegotiationStatus,
} from "@/lib/enums";
import { formatCurrencyWhole, formatDateBR } from "@/lib/format";
import { todayLocal } from "@/lib/period";
import { useNegotiationDetail, useNegotiationHistory } from "../../hooks";
import { buildLeadHistory, type LeadHistoryIcon } from "../../history";
import type { NegotiationRow } from "../../types";
import EditarNegociacao from "../EditarNegociacao";
import { useGanharNegociacao } from "../useGanharNegociacao";

/*
  FICHA DA NEGOCIAÇÃO — no molde das fichas do protótipo (prototypes/janelas.html:
  cabeçalho com tipo, título e crachás; seções; ações no rodapé). O protótipo
  não desenha esta ficha; ela usa as mesmas peças da ficha do contrato.

  Resumo (valor, probabilidade, previsão, etapa, entrada, origem, fechamento e,
  se perdida, o motivo) · Serviços · Responsável (com as trocas, de
  `negotiation_owner_history`) · Contrato gerado e o projeto dele (a ligação é
  `contracts.negotiation_id`) · Histórico de etapas (`negotiation_stage_history`).

  RODAPÉ, para quem edita o Pipeline (a regra da tela): Editar (o
  NegociacaoForm); e, enquanto ATIVA, os dois gestos da aba Ativas — Marcar como
  perdida (o formulário já com status Perdida e a data de hoje) e Marcar como
  ganha (encerra, cria o briefing e copia o link, com "Desfazer").
*/
export function useNegociacaoLabel(id: string): DetailLabel | null {
  const { data } = useNegotiationDetail(id);
  return data ? { crumb: data.name, title: data.name } : null;
}

const STATUS_TONE: Record<NegotiationStatus, StatusBadgeTone> = {
  active: "blue",
  won: "emerald",
  lost: "rose",
};

function ContratoGerado({ negotiationId }: { negotiationId: string }) {
  const contractsQuery = useNegotiationContracts(negotiationId);
  const contracts = contractsQuery.data ?? [];
  const first = contracts[0] ?? null;
  const projectsQuery = useContractProjectSummaries(first?.id);
  const projects = projectsQuery.data ?? [];

  if (contractsQuery.isLoading)
    return <EmptyLine>Carregando contrato…</EmptyLine>;
  if (contractsQuery.isError)
    return <EmptyLine>Não foi possível carregar o contrato.</EmptyLine>;
  if (contracts.length === 0)
    return (
      <EmptyLine>Nenhum contrato gerado a partir desta negociação.</EmptyLine>
    );
  return (
    <EntityList card>
      {contracts.map((contract, i) => (
        <ContractEntityRow
          key={contract.id}
          contract={contract}
          first={i === 0}
        />
      ))}
      {projects.map((project) => (
        <ProjectEntityRow key={project.id} project={project} />
      ))}
    </EntityList>
  );
}

const HISTORY_ICON: Record<LeadHistoryIcon, LucideIcon> = {
  entry: LogIn,
  stage: ArrowRight,
  value: Banknote,
  due: CalendarClock,
  owner: ArrowRightLeft,
  won: Trophy,
  lost: CircleX,
  reopen: RotateCcw,
  "intake-sent": Send,
  "intake-filled": ClipboardCheck,
  "contract-created": FileText,
  "contract-signed": FilePenLine,
};

const HISTORY_LIMIT = 8;

const ghostSmall =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent px-3 text-[0.8125rem] font-medium text-soft transition-colors duration-150 hover:bg-accent hover:text-foreground [&_svg]:size-4";

function HistSk({ className }: { className?: string }) {
  return (
    <span
      className={`block animate-[pulse_1.6s_ease-in-out_infinite] rounded-md bg-muted ${className ?? ""}`}
    />
  );
}

function Historico({ negotiation }: { negotiation: NegotiationRow }) {
  const historyQuery = useNegotiationHistory(negotiation.id);
  const [all, setAll] = useState(false);
  const items = historyQuery.data
    ? buildLeadHistory(historyQuery.data, negotiation)
    : [];
  const shown = all ? items : items.slice(0, HISTORY_LIMIT);
  return (
    <Section
      title="Histórico"
      aside={historyQuery.data && items.length ? items.length : undefined}
    >
      {historyQuery.isLoading ? (
        <>
          <p className="sr-only" role="status">
            Carregando histórico…
          </p>
          <ol className="m-0 list-none p-0" aria-hidden="true">
            {["55%", "42%", "63%"].map((w) => (
              <li
                key={w}
                className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2.5 pb-3.5 last:pb-0"
              >
                <HistSk className="size-6 rounded-full" />
                <span>
                  <span
                    className="mt-[0.1875rem] mb-1.5 block h-3.5"
                    style={{ width: w }}
                  >
                    <HistSk className="h-full" />
                  </span>
                  <HistSk className="h-2.5 w-[30%]" />
                </span>
                <HistSk className="mt-1 h-2.5 w-[4.25rem]" />
              </li>
            ))}
          </ol>
        </>
      ) : historyQuery.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <EmptyLine icon={CircleAlert}>
            Não foi possível carregar o histórico.
          </EmptyLine>
          <button
            type="button"
            className={ghostSmall}
            onClick={() => void historyQuery.refetch()}
          >
            <RotateCw aria-hidden="true" />
            Tentar de novo
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyLine icon={History}>
          Nenhum evento registrado para esta negociação.
        </EmptyLine>
      ) : (
        <>
          <div id="negociacao-historico">
            <Timeline>
              {shown.map((item) => (
                <TimelineStep
                  key={item.id}
                  icon={HISTORY_ICON[item.icon]}
                  tone={item.tone}
                  title={
                    item.contract ? (
                      <>
                        <EntityLink
                          to={{ kind: "contrato", id: item.contract.id }}
                        >
                          {item.contract.label}
                        </EntityLink>{" "}
                        {item.title}
                      </>
                    ) : (
                      item.title
                    )
                  }
                  sub={
                    item.lines.length ? (
                      <>
                        {item.lines.map((line) => (
                          <span key={line} className="block">
                            {line}
                          </span>
                        ))}
                      </>
                    ) : undefined
                  }
                  when={item.when}
                />
              ))}
            </Timeline>
          </div>
          {items.length > HISTORY_LIMIT ? (
            <button
              type="button"
              className={`${ghostSmall} mt-2 ml-[calc(2.125rem-0.75rem)]`}
              aria-expanded={all}
              aria-controls="negociacao-historico"
              onClick={() => setAll((v) => !v)}
            >
              {all ? (
                <ChevronUp aria-hidden="true" />
              ) : (
                <ChevronDown aria-hidden="true" />
              )}
              {all ? "Mostrar menos" : `Ver tudo (${items.length})`}
            </button>
          ) : null}
        </>
      )}
    </Section>
  );
}

function Responsavel({ negotiation }: { negotiation: NegotiationRow }) {
  return (
    <Section title="Responsável">
      {negotiation.owner ? (
        <People>
          <Person
            initials={initialsOf(negotiation.owner.name)}
            name={
              <EntityLink
                to={{ kind: "colaborador", id: negotiation.owner.id }}
              >
                {negotiation.owner.name}
              </EntityLink>
            }
            role="Responsável comercial"
          />
        </People>
      ) : (
        <EmptyLine icon={UserRound}>Sem responsável cadastrado.</EmptyLine>
      )}
    </Section>
  );
}

function Conteudo({ negotiation }: { negotiation: NegotiationRow }) {
  const { canEdit } = useMenuPermissions("pipeline");
  const [editando, setEditando] = useState<"edit" | "lost" | "value" | null>(
    null,
  );
  const ganhar = useGanharNegociacao(() => setEditando("value"));
  const today = todayLocal();
  const previsaoVencida =
    negotiation.status === "active" &&
    Boolean(
      negotiation.expected_close_date &&
      negotiation.expected_close_date < today,
    );

  return (
    <>
      <WindowHeader
        title={negotiation.name}
        meta={
          <>
            <StatusBadge
              status={labelOf(NEGOTIATION_STATUS, negotiation.status)}
              tone={STATUS_TONE[negotiation.status]}
            />
            <Pill>
              Etapa: {labelOf(FUNNEL_STAGE, negotiation.funnel_stage)}
            </Pill>
            {negotiation.client ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: "cliente", id: negotiation.client.id }}>
                  {negotiation.client.name}
                </EntityLink>
              </MetaItem>
            ) : (
              <MutedText>Sem cliente vinculado</MutedText>
            )}
          </>
        }
      />
      <WindowBody>
        <Section title="Resumo">
          <Fields>
            <Field label="Valor estimado">
              {negotiation.estimated_value != null ? (
                <Money large>
                  {formatCurrencyWhole(negotiation.estimated_value)}
                </Money>
              ) : null}
            </Field>
            <Field label="Probabilidade">
              {negotiation.close_probability != null
                ? `${negotiation.close_probability}%`
                : null}
            </Field>
            <Field label="Previsão de fechamento">
              {negotiation.expected_close_date ? (
                previsaoVencida ? (
                  <LateText>
                    {formatDateBR(negotiation.expected_close_date)} · vencida
                  </LateText>
                ) : (
                  formatDateBR(negotiation.expected_close_date)
                )
              ) : null}
            </Field>
            <Field label="Etapa">
              {labelOf(FUNNEL_STAGE, negotiation.funnel_stage)}
            </Field>
            <Field label="Entrada no funil">
              {negotiation.funnel_entry_date
                ? formatDateBR(negotiation.funnel_entry_date)
                : null}
            </Field>
            <Field label="Origem">
              {negotiation.origin ? (
                <>
                  {labelOf(LEAD_ORIGIN, negotiation.origin)}
                  {negotiation.origin === "referral" &&
                  negotiation.referrer_name ? (
                    <small>por {negotiation.referrer_name}</small>
                  ) : null}
                </>
              ) : null}
            </Field>
            {negotiation.status !== "active" ? (
              <Field label="Data de fechamento">
                {negotiation.closed_at
                  ? formatDateBR(negotiation.closed_at)
                  : null}
              </Field>
            ) : null}
            {negotiation.status === "lost" ? (
              <Field label="Motivo da perda">
                {negotiation.loss_reason
                  ? labelOf(LOSS_REASON, negotiation.loss_reason)
                  : null}
              </Field>
            ) : null}
            <Field label="Gera contrato">
              {negotiation.generates_contract ? "Sim" : "Não"}
            </Field>
          </Fields>
          {negotiation.status === "lost" && negotiation.loss_notes?.trim() ? (
            <div className="mt-4">
              <DescText>{negotiation.loss_notes}</DescText>
            </div>
          ) : null}
        </Section>
        <Historico negotiation={negotiation} />
        <Section title="Serviços">
          {negotiation.services.length ? (
            <div className="flex flex-wrap gap-1.5">
              {negotiation.services.map((service) => (
                <Pill key={service.service_type_id}>
                  {service.type?.label ?? "—"}
                </Pill>
              ))}
            </div>
          ) : (
            <EmptyLine>Nenhum serviço marcado.</EmptyLine>
          )}
        </Section>
        <Responsavel negotiation={negotiation} />
        <Section title="Contrato gerado">
          <ContratoGerado negotiationId={negotiation.id} />
        </Section>
      </WindowBody>
      {canEdit ? (
        <WindowFooter>
          <FooterButton onClick={() => setEditando("edit")}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
          {negotiation.status === "active" ? (
            <>
              <FooterButton onClick={() => setEditando("lost")}>
                <XCircle aria-hidden="true" />
                Marcar como perdida
              </FooterButton>
              <FooterButton primary onClick={() => ganhar(negotiation)}>
                <CheckCircle aria-hidden="true" />
                Marcar como ganha
              </FooterButton>
            </>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? (
        <EditarNegociacao
          negotiation={negotiation}
          lost={editando === "lost"}
          askValue={editando === "value"}
          onClose={() => setEditando(null)}
        />
      ) : null}
    </>
  );
}

export default function NegociacaoFicha({ id }: { id: string }) {
  const query = useNegotiationDetail(id);
  return (
    <WindowQuery query={query}>
      {(negotiation) => <Conteudo negotiation={negotiation} />}
    </WindowQuery>
  );
}
