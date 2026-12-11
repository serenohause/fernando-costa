import { FUNNEL_STAGE, LEAD_ORIGIN, LOSS_REASON, labelOf } from "@/lib/enums";
import { formatCurrencyWhole, formatDateBR } from "@/lib/format";
import type { NegotiationHistory, NegotiationStageEvent } from "./hooks";
import type { NegotiationRow } from "./types";

/*
  A LINHA DO TEMPO ÚNICA DA FICHA DA NEGOCIAÇÃO (prototypes/historico-lead.html).

  Junta o que o banco já registra sozinho, mais recente em cima:
  - negotiation_stage_history: entrada, etapa, valor, previsão, ganha/perdida,
    volta ao funil. Uma linha do registro vira UMA linha da linha do tempo; o
    título é a mudança mais importante (status > etapa > valor > previsão) e as
    outras descem como linhas cinzas. Registro sem mudança visível some.
    Valor e previsão anteriores vêm do registro anterior da mesma negociação.
  - negotiation_owner_history: trocas de responsável (a atribuição inicial, sem
    responsável anterior, não é troca).
  - client_intakes: briefing enviado (created_at) e preenchido (submitted_at).
  - contracts: contrato gerado (created_at) e assinado (signature_date).
*/
export type LeadHistoryIcon =
  | "entry"
  | "stage"
  | "value"
  | "due"
  | "owner"
  | "won"
  | "lost"
  | "reopen"
  | "intake-sent"
  | "intake-filled"
  | "contract-created"
  | "contract-signed";

export type LeadHistoryItem = {
  id: string;
  at: number;
  when: string;
  icon: LeadHistoryIcon;
  tone: "neutral" | "ok" | "crit";
  title: string;
  contract?: { id: string; label: string };
  lines: string[];
};

type NegotiationContext = Pick<
  NegotiationRow,
  "status" | "origin" | "referrer_name" | "loss_reason"
>;

const pad = (n: number) => String(n).padStart(2, "0");

function instantWhen(instant: string): string {
  const at = new Date(instant);
  return `${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()}`;
}

function dateOnlyInstant(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

const stage = (value: NegotiationStageEvent["funnel_stage"]) =>
  FUNNEL_STAGE[value];
const num = (value: number | null) => (value == null ? null : Number(value));
const money = (value: number | null) =>
  value == null ? "—" : formatCurrencyWhole(Number(value));
const day = (value: string | null) => (value ? formatDateBR(value) : "—");
const by = (person: { name: string } | null) =>
  person ? `por ${person.name}` : null;

function originLine(negotiation: NegotiationContext): string | null {
  if (!negotiation.origin) return null;
  const origin = labelOf(LEAD_ORIGIN, negotiation.origin);
  return negotiation.referrer_name?.trim()
    ? `${origin} de ${negotiation.referrer_name.trim()}`
    : origin;
}

function stageItems(
  stages: NegotiationStageEvent[],
  negotiation: NegotiationContext,
): LeadHistoryItem[] {
  const ascending = [...stages].sort((a, b) =>
    a.changed_at.localeCompare(b.changed_at),
  );
  const lastLostId = [...ascending]
    .reverse()
    .find((e) => e.status === "lost" && e.previous_status !== "lost")?.id;
  const items: LeadHistoryItem[] = [];
  let prev: NegotiationStageEvent | null = null;

  for (const event of ascending) {
    const base = {
      id: `stage-${event.id}`,
      at: new Date(event.changed_at).getTime(),
      when: instantWhen(event.changed_at),
    };
    const author = by(event.changed_by);

    if (
      event.is_backfill ||
      (!event.previous_funnel_stage && !event.previous_status)
    ) {
      const lines = event.is_backfill
        ? ["Reconstruído pela data de entrada no funil"]
        : [
            [originLine(negotiation), author].filter(Boolean).join(" · "),
          ].filter(Boolean);
      items.push({
        ...base,
        icon: "entry",
        tone: "neutral",
        title: `Entrou no funil em ${stage(event.funnel_stage)}`,
        lines,
      });
      prev = event;
      continue;
    }

    const statusChanged = Boolean(
      event.previous_status && event.status !== event.previous_status,
    );
    const stageChanged = Boolean(
      event.previous_funnel_stage &&
      event.funnel_stage !== event.previous_funnel_stage,
    );
    const valueChanged =
      prev !== null && num(prev.estimated_value) !== num(event.estimated_value);
    const dueChanged =
      prev !== null &&
      (prev.expected_close_date ?? null) !==
        (event.expected_close_date ?? null);
    const stageText = stageChanged
      ? `${stage(event.previous_funnel_stage!)} → ${stage(event.funnel_stage)}`
      : "";
    const valueText = valueChanged
      ? `${money(prev!.estimated_value)} → ${money(event.estimated_value)}`
      : "";
    const dueText = dueChanged
      ? `${day(prev!.expected_close_date)} → ${day(event.expected_close_date)}`
      : "";

    let head: Pick<LeadHistoryItem, "icon" | "tone" | "title"> | null = null;
    const lines: string[] = [];
    let used: "stage" | "value" | "due" | null = null;

    if (statusChanged && event.status === "won")
      head = { icon: "won", tone: "ok", title: "Marcada como ganha" };
    else if (statusChanged && event.status === "lost") {
      head = { icon: "lost", tone: "crit", title: "Marcada como perdida" };
      if (
        event.id === lastLostId &&
        negotiation.status === "lost" &&
        negotiation.loss_reason
      ) {
        lines.push(`Motivo: ${labelOf(LOSS_REASON, negotiation.loss_reason)}`);
      }
    } else if (statusChanged) {
      head = {
        icon: "reopen",
        tone: "neutral",
        title: `Voltou ao funil em ${stage(event.funnel_stage)}`,
      };
      used = "stage";
    } else if (stageChanged) {
      head = { icon: "stage", tone: "neutral", title: stageText };
      used = "stage";
    } else if (valueChanged) {
      head = {
        icon: "value",
        tone: "neutral",
        title: `Valor alterado: ${valueText}`,
      };
      used = "value";
    } else if (dueChanged) {
      head = {
        icon: "due",
        tone: "neutral",
        title: `Previsão alterada: ${dueText}`,
      };
      used = "due";
    }

    prev = event;
    if (!head) continue;
    if (stageChanged && used !== "stage") lines.push(`Etapa: ${stageText}`);
    if (valueChanged && used !== "value") lines.push(`Valor: ${valueText}`);
    if (dueChanged && used !== "due") lines.push(`Previsão: ${dueText}`);
    if (author) lines.push(author);
    items.push({ ...base, ...head, lines });
  }
  return items;
}

export function buildLeadHistory(
  history: NegotiationHistory,
  negotiation: NegotiationContext,
): LeadHistoryItem[] {
  const items: LeadHistoryItem[] = [...stageItems(history.stages, negotiation)];

  for (const event of history.owners) {
    if (!event.previous_owner) continue;
    items.push({
      id: `owner-${event.id}`,
      at: new Date(event.changed_at).getTime(),
      when: instantWhen(event.changed_at),
      icon: "owner",
      tone: "neutral",
      title: `Responsável: ${event.previous_owner.name} → ${event.new_owner?.name ?? "—"}`,
      lines: [by(event.changed_by)].filter((l): l is string => Boolean(l)),
    });
  }

  for (const intake of history.intakes) {
    items.push({
      id: `intake-sent-${intake.id}`,
      at: new Date(intake.created_at).getTime(),
      when: instantWhen(intake.created_at),
      icon: "intake-sent",
      tone: "neutral",
      title: "Briefing enviado ao cliente",
      lines: [],
    });
    if (intake.submitted_at) {
      const who = intake.filled_by_name?.trim() || intake.full_name?.trim();
      items.push({
        id: `intake-filled-${intake.id}`,
        at: new Date(intake.submitted_at).getTime(),
        when: instantWhen(intake.submitted_at),
        icon: "intake-filled",
        tone: "neutral",
        title: "Briefing preenchido pelo cliente",
        lines: who ? [`Respondido por ${who} pelo link`] : [],
      });
    }
  }

  for (const contract of history.contracts) {
    const ref = {
      id: contract.id,
      label: contract.contract_number
        ? `Contrato ${contract.contract_number}`
        : "Contrato",
    };
    items.push({
      id: `contract-created-${contract.id}`,
      at: new Date(contract.created_at).getTime(),
      when: instantWhen(contract.created_at),
      icon: "contract-created",
      tone: "neutral",
      title: "gerado",
      contract: ref,
      lines: [],
    });
    if (contract.signature_date) {
      items.push({
        id: `contract-signed-${contract.id}`,
        at: dateOnlyInstant(contract.signature_date),
        when: formatDateBR(contract.signature_date),
        icon: "contract-signed",
        tone: "neutral",
        title: "assinado",
        contract: ref,
        lines: [],
      });
    }
  }

  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => b.item.at - a.item.at || b.i - a.i)
    .map(({ item }) => item);
}
