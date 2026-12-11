import { useEffect, useMemo, useState } from "react";
import { differenceInDays } from "date-fns";
import { z } from "zod";
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  FileText,
  MapPin,
  Plus,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/shared/PageHeader";
import { N, countPhrase, joinCount } from "@/components/shared/CountLine";
import { formatBRLShort } from "@/features/dashboards/overview";
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from "@/components/shared/filter-bar";
import DataTable, { type Column } from "@/components/shared/DataTable";
import { useFocusParam } from "@/components/shared/useFocusParam";
import EmptyState from "@/components/shared/EmptyState";
import ErrorState from "@/components/shared/ErrorState";
import StatusBadge from "@/components/shared/StatusBadge";
import { useNavigation } from "@/components/shared/useNavigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useMenuPermissions } from "@/features/auth/hooks";
import { useClients, useClientsByIds } from "@/features/crm/hooks";
import { buildBriefingDiff } from "../briefing-diff";
import { useCollaborators } from "@/features/team/hooks";
import {
  FUNNEL_STAGE,
  LEAD_ORIGIN,
  LOSS_REASON,
  labelOf,
  optionsOf,
  type LeadOrigin,
} from "@/lib/enums";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { describeActiveFilters, periodBit, searchBit } from "@/lib/filter-text";
import { periodLabel, rangeOf, type Period } from "@/lib/period";
import {
  VALUE_RANGES,
  inNegotiationPeriod,
  needsValueToWin,
  type ValueRangeKey,
} from "../filters";
import {
  describeDatabaseError,
  useClientIntakes,
  useCreateNegotiation,
  useDeleteLostNegotiations,
  useDeleteNegotiation,
  useMarkNegotiationWon,
  useUndoMarkNegotiationWon,
  useMoveNegotiationStage,
  useNegotiationMatches,
  useNegotiations,
  useUpdateNegotiation,
  type NegotiationListFilters,
} from "../hooks";
import BriefingReview from "./BriefingReview";
import IntakeLinkButton from "./IntakeLinkButton";
import NegociacaoForm, {
  toFormValues,
  type NegotiationFormValues,
} from "./NegociacaoForm";
import NegociacaoKanban from "./NegociacaoKanban";
import PipelineHeader from "./PipelineHeader";
import { NEEDS_VALUE_MESSAGE } from "./useGanharNegociacao";
import { useOpenDetail } from "@/components/shared/detail-window";
import ClientLink from "@/features/crm/components/ClientLink";
import type { NegotiationInput, NegotiationRow } from "../types";

/*
  Porta de projeto-original/src/pages/Negociacoes.jsx.

  O cabeçalho, o aviso âmbar de negociações paradas, os cinco cartões de total, a
  busca, as quatro abas (Funil / Ativas / Ganhas / Perdidas), as colunas de cada
  tabela, os três cartões de resumo da aba Ganhas, o botão de exclusão em massa
  das perdidas e os dois diálogos de confirmação são os do original, na mesma
  ordem.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete (migration 0024):

  - Leitura é larga (`negotiations_select_active_collaborator`): qualquer
    colaborador ativo do escritório lê. O original também não fecha esta página.
  - Escrita é `can_edit` no menu `pipeline` OU ser Diretor — `can_edit_menu()`,
    migration 0019. Sem isso os botões de ação somem, o quadro não arrasta, e o
    banco recusa de qualquer forma.

  O QUE NÃO FOI PORTADO, E O MÓDULO QUE TRAZ DE VOLTA:

  - A criação automática de `Contract` quando a negociação vira Ganha
    (Negociacoes.jsx:99-179, `handleCreateContractOnly`) → MÓDULO 4. A
    preferência já é gravada em `generates_contract`.
  - As colunas "Projeto" e "Contrato" da aba Ganhas liam
    `projeto_vinculado_name` e `contrato_vinculado_number`, que não existem: a
    ligação foi invertida e quem aponta para a negociação é `contracts` (MÓDULO
    4) e `projects` (MÓDULO 5), ver migration 0022, item 4. As colunas ficam na
    tela, vazias, até aqueles módulos existirem.
  - `NegociacaoDashboard.jsx` é importado pela página do original e nunca
    renderizado (a aba que o exibia foi removida e sobrou o import). Ele repete
    as mesmas cinco contas de PipelineHeader, então não foi portado.

  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu a busca solta e as
  abas: busca em negociação, cliente e responsável; período, padrão "Todo o
  período", que recorta a ativa pela ENTRADA NO FUNIL (`funnel_entry_date`, ou a
  criação na linha importada sem ela) e a ganha e a perdida pelo FECHAMENTO
  (`closed_at`) — ver `negotiationPeriodDay`; a legenda do seletor diz qual
  data vale na visão aberta; Filtros com Responsável, Origem e Faixa de valor (as faixas do
  PipelineFilters do original, que nunca foi montado — ver `VALUE_RANGES`); e
  chips Funil / Ativas / Ganhas / Perdidas no lugar das quatro abas, com Funil
  sendo o quadro. Tudo na URL.

  OS CINCO CARTÕES DE PipelineHeader SEGUEM O RECORTE (busca, período,
  Responsável, Origem, Faixa) — no original eram o funil inteiro; decisão do
  usuário na revisão de somas, porque "R$ 3 mi em negociação" ao lado de uma
  lista filtrada por um responsável lia como sendo dele. O chip de status NÃO
  entra: cada cartão já escolhe o próprio status (ativas, ganhas, fechadas), e a
  regra de período é a da linha (entrada para ativa, fechamento para ganha e
  perdida). "Ganho (30 dias)" tem a janela no nome e não cruza com o período do
  seletor — segue os outros filtros. Os cartões da visão Ganhas seguem o mesmo
  recorte — o "Total Ganhas (30d)" fixo virou o total do período escolhido.
*/

const STATUS_PARAMS = ["funil", "ativas", "ganhas", "perdidas"] as const;
type StatusParam = (typeof STATUS_PARAMS)[number];

/* A linha de contagem: o chip muda a frase, e não ganha "de M". Funil e Ativas
   são as mesmas negociações (as ativas). */
const STATUS_OF_PARAM: Record<StatusParam, NegotiationRow["status"]> = {
  funil: "active",
  ativas: "active",
  ganhas: "won",
  perdidas: "lost",
};
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  funil: ["negociação no funil", "negociações no funil"],
  ativas: ["negociação ativa", "negociações ativas"],
  ganhas: ["negociação ganha", "negociações ganhas"],
  perdidas: ["negociação perdida", "negociações perdidas"],
};

const STATUS_LABEL: Record<StatusParam, string> = {
  funil: "Funil",
  ativas: "Ativas",
  ganhas: "Ganhas",
  perdidas: "Perdidas",
};

const ORIGIN_KEYS = Object.keys(LEAD_ORIGIN) as [LeadOrigin, ...LeadOrigin[]];
const VALUE_KEYS = Object.keys(VALUE_RANGES) as [
  ValueRangeKey,
  ...ValueRangeKey[],
];

const FILTER_SCHEMA = z.object({
  q: z.string(),
  responsavel: z.guid(),
  origem: z.enum(ORIGIN_KEYS),
  valor: z.enum(VALUE_KEYS),
  status: z.enum(STATUS_PARAMS),
});

const FILTER_DEFAULTS = {
  q: "",
  responsavel: "",
  origem: "" as string,
  valor: "" as string,
  status: "funil" as string,
};

const PERIOD_DEFAULT: Period = { k: "all" };
const PERIOD_OPTIONS = { future: false, all: true };
const PERIOD_CONFIG = { default: PERIOD_DEFAULT, options: PERIOD_OPTIONS };

export default function Negociacoes() {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<NegotiationRow | null>(null);
  /* Pré-carga do formulário ao marcar como perdida: o original monta um objeto
     "negociação" que não está no banco e abre o formulário com ele. */
  const [formOverride, setFormOverride] =
    useState<NegotiationFormValues | null>(null);
  /* O formulário aberto por "Marcar como ganha" sem valor (`needsValueToWin`). */
  const [askValue, setAskValue] = useState(false);
  const [deleting, setDeleting] = useState<NegotiationRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [briefingsOpen, setBriefingsOpen] = useState(false);

  const { saveOrigin } = useNavigation();
  const { canEdit } = useMenuPermissions("pipeline");
  /* Chegada da busca global. */
  const { registerFocusRef, focusClassName } = useFocusParam();

  useEffect(() => {
    saveOrigin();
  }, [saveOrigin]);

  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, PERIOD_CONFIG);
  const today = filter.today;
  const period = filter.period ?? PERIOD_DEFAULT;
  const statusParam = filter.values.status as StatusParam;
  const search = filter.values.q;

  const listFilters = useMemo<NegotiationListFilters>(
    () => ({
      search: search.trim(),
      ownerId: filter.values.responsavel,
      origin: filter.values.origem,
      valueRange: filter.values.valor,
    }),
    [
      search,
      filter.values.responsavel,
      filter.values.origem,
      filter.values.valor,
    ],
  );
  const range = useMemo(() => rangeOf(period, today), [period, today]);
  /* Os filtros que rodam no banco (`useNegotiationMatches`); o período é
     aplicado sobre a lista, pela data de cada status. */
  const matchesInDb = Boolean(
    listFilters.search ||
    listFilters.ownerId ||
    listFilters.origin ||
    listFilters.valueRange,
  );
  const narrows = matchesInDb || Boolean(range);

  const negotiationsQuery = useNegotiations();
  const matchesQuery = useNegotiationMatches(listFilters, matchesInDb);

  /*
    O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html): busca e Filtros
    estreitam; período e chip não. M é o mesmo período, sem busca e sem Filtros.
    O período roda sobre a lista em memória (pela data de cada status), então M
    sai da lista inteira, sem consulta extra.
  */
  const narrowed = matchesInDb;
  const intakesQuery = useClientIntakes();
  const clientsQuery = useClients("");
  const collaboratorsQuery = useCollaborators();

  const negotiations = useMemo(
    () => negotiationsQuery.data ?? [],
    [negotiationsQuery.data],
  );
  const negotiationNames = useMemo(
    () =>
      new Map(
        negotiations.map((negotiation) => [negotiation.id, negotiation.name]),
      ),
    [negotiations],
  );
  const intakes = useMemo(() => intakesQuery.data ?? [], [intakesQuery.data]);

  const createMutation = useCreateNegotiation();
  const updateMutation = useUpdateNegotiation();
  const moveNegotiationStage = useMoveNegotiationStage();
  const deleteMutation = useDeleteNegotiation();
  const bulkDeleteMutation = useDeleteLostNegotiations();
  const markWon = useMarkNegotiationWon();
  const undoMarkWonMutation = useUndoMarkNegotiationWon();

  const formInitialData = useMemo(
    () => formOverride ?? (editing ? toFormValues(editing) : null),
    [formOverride, editing],
  );

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setFormOverride(null);
    setAskValue(false);
  };

  const handleSubmit = (data: NegotiationInput) => {
    if (editing) {
      updateMutation.mutate(
        {
          id: editing.id,
          input: data,
          previousOwnerId: editing.commercial_owner_id,
        },
        {
          onSuccess: () => {
            closeForm();
            toast.success("Negociação atualizada com sucesso");
          },
          onError: (error) =>
            toast.error("Erro ao atualizar: " + describeDatabaseError(error)),
        },
      );
      return;
    }

    createMutation.mutate(data, {
      onSuccess: () => {
        closeForm();
        toast.success("Negociação criada com sucesso");
      },
      onError: (error) =>
        toast.error("Erro ao criar: " + describeDatabaseError(error)),
    });
  };

  /* A linha e o cartão abrem a FICHA da negociação (janela de detalhe); o
     formulário fica no "Editar" do menu e no rodapé da ficha. */
  const openDetail = useOpenDetail();
  const openNegotiation = (negotiation: NegotiationRow) =>
    openDetail({ kind: "negociacao", id: negotiation.id });

  const handleEdit = (negotiation: NegotiationRow) => {
    setFormOverride(null);
    setAskValue(false);
    setEditing(negotiation);
    setShowForm(true);
  };

  /*
    ARRASTAR SÓ MUDA A ETAPA — inclusive para "Fechamento".

    Por um tempo soltar em "Fechamento" encerrava o negócio: status Ganha,
    briefing criado e link copiado. O efeito na tela era o cartão DESAPARECER no
    meio do gesto, porque o quadro mostra só as ativas — e quem estava
    organizando o funil via o cartão sumir sem ter pedido nada disso. Arrastar é
    um gesto de arrumar a mesa, não de fechar contrato.

    Quem encerra é a ação explícita "marcar como ganha", na aba Ativas (e no
    menu do cartão): um clique que a pessoa dá sabendo o que ele faz — e que
    continua criando o briefing e copiando o link, com o "Desfazer" do aviso.

    Isto é também a volta ao comportamento do original, que ao arrastar só muda
    a etapa.
  */
  const handleStageChange = (
    id: string,
    funnelStage: NegotiationRow["funnel_stage"],
  ) => {
    moveNegotiationStage(
      { id, funnelStage },
      {
        onError: (error) =>
          toast.error("Erro ao mover: " + describeDatabaseError(error)),
      },
    );
  };

  /*
    "Marcar como ganha": encerra a negociação, cria o briefing e copia o link,
    como no original. O que mudou (token gerado pelo banco, validade no banco)
    está no comentário de useMarkNegotiationWon.
  */
  const winNegotiation = (negotiation: NegotiationRow) => {
    /*
      A conferência do cliente acontece AQUI, e não só dentro da mutação, porque
      pelo arraste ela precisa acontecer antes de o cartão sair do lugar. Deixar
      o banco recusar faria o cartão sumir do quadro e voltar — e a pessoa leria
      o erro sem relacionar com o cartão que piscou.
    */
    if (!negotiation.client_id) {
      toast.error(
        "Vincule um cliente à negociação antes de marcá-la como Ganha. " +
          "O formulário de briefing é enviado para ele.",
      );
      return;
    }

    /* Gera contrato e está sem valor: não chama o banco, abre a edição com o
       campo do valor marcado (`needsValueToWin`, useGanharNegociacao). */
    if (needsValueToWin(negotiation)) {
      toast.error(NEEDS_VALUE_MESSAGE);
      handleEdit(negotiation);
      setAskValue(true);
      return;
    }

    markWon(
      { negotiation },
      {
        onSuccess: (result) => {
          void navigator.clipboard.writeText(result.link);
          toast.success(`Link copiado! Envie ao cliente: ${result.link}`, {
            duration: 10_000,
            action: {
              label: "Desfazer",
              onClick: () =>
                undoMarkWonMutation.mutate(result, {
                  onSuccess: () =>
                    toast.success(
                      "Negociação devolvida ao funil e link do formulário cancelado.",
                    ),
                  onError: (error) =>
                    toast.error(
                      "Não deu para desfazer: " + describeDatabaseError(error),
                    ),
                }),
            },
          });
        },
        onError: (error) => toast.error(describeDatabaseError(error)),
      },
    );
  };

  const handleMarkWon = (negotiation: NegotiationRow) =>
    winNegotiation(negotiation);

  /* A ETAPA NÃO É TOCADA AO MARCAR COMO GANHA, como no original: quem move a
     negociação no funil é quem arrasta. Encerrar é sobre o status. */

  /* O original abre o formulário já com status Perdida e a data de hoje. */
  const handleMarkLost = (negotiation: NegotiationRow) => {
    setEditing(negotiation);
    setFormOverride({
      ...toFormValues(negotiation),
      status: "lost",
      closed_at: new Date().toISOString().split("T")[0],
    });
    setShowForm(true);
  };

  const confirmDelete = () => {
    if (!deleting) return;
    deleteMutation.mutate(deleting.id, {
      onSuccess: () => {
        setDeleting(null);
        toast.success("Negociação excluída com sucesso");
      },
      onError: (error) =>
        toast.error("Erro ao excluir: " + describeDatabaseError(error)),
    });
  };

  /* O recorte de busca e Filtros, sem período e sem o chip — a base do cartão
     "Ganho (30 dias)", que tem a janela própria. */
  const matched = useMemo(() => {
    if (!matchesInDb) return negotiations;
    const ids = matchesQuery.data;
    return ids
      ? negotiations.filter((negotiation) => ids.has(negotiation.id))
      : [];
  }, [negotiations, matchesInDb, matchesQuery.data]);
  /* + o período, pela data de cada status. É o que a lista e os cartões contam. */
  const visible = useMemo(
    () =>
      range
        ? matched.filter((negotiation) =>
            inNegotiationPeriod(negotiation, range),
          )
        : matched,
    [matched, range],
  );
  const activeNegotiations = visible.filter((n) => n.status === "active");
  const wonNegotiations = visible.filter((n) => n.status === "won");
  const lostNegotiations = visible.filter((n) => n.status === "lost");

  const confirmBulkDelete = () => {
    bulkDeleteMutation.mutate(
      lostNegotiations.map((n) => n.id),
      {
        onSuccess: (count) => {
          setBulkDeleteOpen(false);
          toast.success(`${count} negociações perdidas excluídas com sucesso`);
        },
        onError: (error) =>
          toast.error("Erro ao excluir: " + describeDatabaseError(error)),
      },
    );
  };

  /* Negociações paradas há mais de 5 dias, conta do original. */
  const stalled = activeNegotiations.filter(
    (n) =>
      differenceInDays(new Date(), new Date(n.updated_at ?? n.created_at)) > 5,
  );

  const submittedIntakes = intakes.filter(
    (intake) => intake.status === "submitted",
  );

  /*
    O AVISO CONTA O QUE FALTA APLICAR, e não quantos briefings chegaram.

    Antes ele aparecia enquanto existisse briefing com status `submitted` — o
    que nunca deixa de ser verdade, porque aplicar campo não muda o status do
    briefing. Depois de aplicar tudo, a faixa continuava na tela dizendo "Nada
    foi gravado no cadastro", que a essa altura já era falso, e mandando
    conferir uma lista sem nada para conferir.

    Agora o aviso pergunta a mesma coisa que a tela de conferência responde:
    `buildBriefingDiff` sobre o cadastro ATUAL. Zerou, some.

    Os cadastros vêm de `useClientsByIds` e não de `clientsQuery`: aquele é um
    `Pick` de oito colunas para a listagem, e comparar contra ele acusaria
    divergência em CPF, nascimento e endereço só porque não foram carregados.
  */
  const intakeClientIds = submittedIntakes
    .map((intake) => intake.client_id)
    .filter((id): id is string => Boolean(id));
  const intakeClientsQuery = useClientsByIds(intakeClientIds);

  const pendingIntakes = useMemo(() => {
    const porId = new Map(
      (intakeClientsQuery.data ?? []).map((c) => [c.id, c]),
    );
    return submittedIntakes.filter((intake) => {
      const cliente = intake.client_id
        ? porId.get(intake.client_id)
        : undefined;
      /*
        Sem cadastro do outro lado não há o que aplicar — é o caso dos briefings
        cujo cliente saiu do CRM (migration 0064), que a tela de conferência já
        trata com estado próprio.
      */
      if (!cliente) return false;
      return buildBriefingDiff(intake, cliente).length > 0;
    });
  }, [submittedIntakes, intakeClientsQuery.data]);

  /* Quem pode ser responsável pela negociação: a regra do PipelineFilters do
     original — área comercial ou Diretor. */
  const ownerOptions = useMemo(
    () =>
      (collaboratorsQuery.data ?? [])
        .filter((c) => c.area === "commercial" || c.role === "director")
        .map((c) => ({ value: c.id, label: c.name })),
    [collaboratorsQuery.data],
  );
  const ownerName =
    ownerOptions.find((o) => o.value === filter.values.responsavel)?.label ??
    (collaboratorsQuery.data ?? []).find(
      (c) => c.id === filter.values.responsavel,
    )?.name ??
    "";
  const originLabel = filter.values.origem
    ? labelOf(LEAD_ORIGIN, filter.values.origem as LeadOrigin)
    : "";
  const valueLabel = filter.values.valor
    ? VALUE_RANGES[filter.values.valor as ValueRangeKey].label
    : "";

  const clearPopoverFilters = () =>
    filter.set({ responsavel: "", origem: "", valor: "" });

  const statusRows: Record<StatusParam, NegotiationRow[]> = {
    funil: activeNegotiations,
    ativas: activeNegotiations,
    ganhas: wonNegotiations,
    perdidas: lostNegotiations,
  };
  const shownRows = statusRows[statusParam];

  const baseCount = useMemo(() => {
    if (!narrowed) return null;
    const scoped = range
      ? negotiations.filter((negotiation) =>
          inNegotiationPeriod(negotiation, range),
        )
      : negotiations;
    return scoped.filter(
      (negotiation) => negotiation.status === STATUS_OF_PARAM[statusParam],
    ).length;
  }, [narrowed, range, negotiations, statusParam]);

  const filterFields: FilterField[] = [
    {
      type: "select",
      key: "responsavel",
      label: "Responsável",
      all: "Todos os responsáveis",
      options: ownerOptions,
      value: filter.values.responsavel,
      onChange: (responsavel) => filter.set({ responsavel }),
    },
    {
      type: "select",
      key: "origem",
      label: "Origem",
      all: "Todas as origens",
      options: optionsOf(LEAD_ORIGIN),
      value: filter.values.origem,
      onChange: (origem) => filter.set({ origem }),
    },
    {
      type: "select",
      key: "valor",
      label: "Faixa de valor",
      all: "Todos os valores",
      options: VALUE_KEYS.map((key) => ({
        value: key,
        label: VALUE_RANGES[key].label,
      })),
      value: filter.values.valor,
      onChange: (valor) => filter.set({ valor }),
    },
  ];

  const activeFilters = (
    [
      filter.values.responsavel
        ? {
            key: "responsavel",
            label: "Responsável",
            value: ownerName,
            onRemove: () => filter.set({ responsavel: "" }),
          }
        : null,
      filter.values.origem
        ? {
            key: "origem",
            label: "Origem",
            value: originLabel,
            onRemove: () => filter.set({ origem: "" }),
          }
        : null,
      filter.values.valor
        ? {
            key: "valor",
            label: "Valor",
            value: valueLabel,
            onRemove: () => filter.set({ valor: "" }),
          }
        : null,
    ] as (ActiveFilter | null)[]
  ).filter((item): item is ActiveFilter => item !== null);

  const isPrevisaoVencida = (row: NegotiationRow) =>
    Boolean(
      row.expected_close_date && new Date(row.expected_close_date) < new Date(),
    );

  const originCell = (row: NegotiationRow) => (
    <div className="flex flex-col gap-1">
      {row.origin ? (
        <Badge variant="outline" className="text-xs bg-elevated">
          {labelOf(LEAD_ORIGIN, row.origin)}
        </Badge>
      ) : (
        <span className="text-faint">-</span>
      )}
      {row.origin === "referral" && row.referrer_name && (
        <span className="text-xs text-soft">por {row.referrer_name}</span>
      )}
    </div>
  );

  const cityCell = (row: NegotiationRow) =>
    row.client?.address_city || row.client?.address_state ? (
      <div className="flex items-center gap-2 text-sm text-soft">
        <MapPin className="w-3 h-3 text-faint" />
        {row.client?.address_city && row.client?.address_state
          ? `${row.client.address_city} / ${row.client.address_state}`
          : (row.client?.address_city ?? row.client?.address_state)}
      </div>
    ) : (
      <span className="text-faint">-</span>
    );

  const servicesCell = (row: NegotiationRow) => (
    <div className="flex flex-col gap-1">
      {row.services.map((service) => (
        <Badge
          key={service.service_type_id}
          variant="outline"
          className="text-xs"
        >
          {service.type?.label ?? "—"}
        </Badge>
      ))}
    </div>
  );

  const clientCell = (row: NegotiationRow) =>
    row.client?.name ? (
      <ClientLink
        clientId={row.client.id}
        name={row.client.name}
        highlight={search}
      />
    ) : (
      <span className="text-faint">-</span>
    );

  const ownerCell = (row: NegotiationRow) =>
    row.owner?.name ? (
      <Highlight text={row.owner.name} query={search} />
    ) : (
      <span className="text-faint">-</span>
    );

  const activeColumns: Column<NegotiationRow>[] = [
    {
      header: "Negociação",
      cell: (row) => {
        const daysStalled = differenceInDays(
          new Date(),
          new Date(row.updated_at ?? row.created_at),
        );
        const atRisk = daysStalled > 5 || isPrevisaoVencida(row);

        return (
          <div className="flex items-center gap-2">
            {atRisk && (
              <div className="flex items-center">
                <AlertTriangle
                  className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0"
                  aria-label={
                    isPrevisaoVencida(row)
                      ? "Previsão vencida"
                      : `Parada há ${daysStalled} dias`
                  }
                />
                <Badge
                  variant="outline"
                  className="ml-1 text-xs bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900"
                >
                  Em risco
                </Badge>
              </div>
            )}
            <span className="font-medium">
              <Highlight text={row.name} query={search} />
            </span>
          </div>
        );
      },
    },
    { header: "Cliente", cell: clientCell },
    { header: "Origem", cell: originCell },
    { header: "Cidade / Estado", cell: cityCell },
    { header: "Tipo", cell: servicesCell },
    {
      header: "Valor",
      cell: (row) => (
        <span className="text-lg font-bold text-foreground">
          {formatCurrencyBRL(row.estimated_value)}
        </span>
      ),
    },
    /*
      "-" e nao "0%" quando nao ha valor. O campo de probabilidade saiu do
      formulario, entao negociacao nova nasce sem ele — e "0%" leria como "chance
      zero de fechar", que e um juizo que ninguem fez. A coluna Previsao logo
      abaixo ja usa "-" para o mesmo caso.
    */
    {
      header: "Prob.",
      cell: (row) => (
        <span>
          {row.close_probability == null ? "-" : `${row.close_probability}%`}
        </span>
      ),
    },
    {
      header: "Etapa",
      cell: (row) => (
        <StatusBadge status={labelOf(FUNNEL_STAGE, row.funnel_stage)} />
      ),
    },
    { header: "Responsável", cell: ownerCell },
    {
      header: "Previsão",
      cell: (row) =>
        row.expected_close_date ? formatDateBR(row.expected_close_date) : "-",
    },
    {
      header: "Ações",
      cell: (row) =>
        canEdit ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
              onClick={(event) => {
                event.stopPropagation();
                handleMarkWon(row);
              }}
            >
              <CheckCircle className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
              onClick={(event) => {
                event.stopPropagation();
                handleMarkLost(row);
              }}
            >
              <XCircle className="h-4 w-4" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const wonColumns: Column<NegotiationRow>[] = [
    {
      header: "Negociação",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-medium">
            <Highlight text={row.name} query={search} />
          </span>
          <Badge className="bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900">
            Convertida
          </Badge>
        </div>
      ),
    },
    { header: "Cliente", cell: clientCell },
    { header: "Origem", cell: originCell },
    { header: "Cidade / Estado", cell: cityCell },
    { header: "Tipo", cell: servicesCell },
    {
      header: "Valor",
      cell: (row) => (
        <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
          {formatCurrencyBRL(row.estimated_value)}
        </span>
      ),
    },
    {
      header: "Data Fechamento",
      cell: (row) =>
        row.closed_at ? (
          <div className="flex items-center gap-2 text-sm">
            <Calendar className="w-3 h-3 text-faint" />
            {formatDateBR(row.closed_at)}
          </div>
        ) : (
          "-"
        ),
    },
    { header: "Responsável", cell: ownerCell },
    /*
      Projeto e Contrato: a coluna existe na tela do original e lê
      `projeto_vinculado_name` / `contrato_vinculado_number`, que NÃO existem
      aqui — contrato (MÓDULO 4) e projeto (MÓDULO 5) é que apontam para a
      negociação, por (id, tenant_id). Ver migration 0022, item 4. Fica vazia até
      aqueles módulos, exatamente como fica no original quando nada está ligado.
    */
    { header: "Projeto", cell: () => null },
    {
      header: "Contrato",
      cell: () => (
        <div className="flex items-center gap-2">
          <FileText className="w-3 h-3 text-faint" />
          <span className="font-mono text-sm text-faint">-</span>
        </div>
      ),
    },
    {
      header: "Link Cliente",
      cell: (row) => (
        <IntakeLinkButton
          intake={
            intakes.find((intake) => intake.negotiation_id === row.id) ?? null
          }
        />
      ),
    },
    {
      header: "Ações",
      cell: (row) =>
        canEdit ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
              onClick={(event) => {
                event.stopPropagation();
                setDeleting(row);
              }}
            >
              <XCircle className="h-4 w-4" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const lostColumns: Column<NegotiationRow>[] = [
    {
      header: "Negociação",
      cell: (row) => (
        <div className="flex items-center gap-2 opacity-75">
          <div className="w-1 h-8 bg-rose-400 rounded-full" />
          <span className="font-medium text-soft">
            <Highlight text={row.name} query={search} />
          </span>
        </div>
      ),
    },
    { header: "Cliente", cell: clientCell },
    { header: "Origem", cell: originCell },
    { header: "Cidade / Estado", cell: cityCell },
    { header: "Tipo", cell: servicesCell },
    {
      header: "Valor",
      cell: (row) => (
        <span className="text-lg font-semibold text-muted-foreground">
          {formatCurrencyBRL(row.estimated_value)}
        </span>
      ),
    },
    {
      header: "Data Fechamento",
      cell: (row) =>
        row.closed_at ? (
          <div className="flex items-center gap-2 text-sm text-soft">
            <Calendar className="w-3 h-3 text-faint" />
            {formatDateBR(row.closed_at)}
          </div>
        ) : (
          "-"
        ),
    },
    {
      header: "Motivo",
      cell: (row) =>
        row.loss_reason ? (
          <Badge
            variant="outline"
            className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900"
          >
            {labelOf(LOSS_REASON, row.loss_reason)}
          </Badge>
        ) : (
          "-"
        ),
    },
    { header: "Responsável", cell: ownerCell },
  ];

  /*
    QUATRO ESTADOS. O original só conhece "carregando" (passa `isLoading` ao
    DataTable): falha de leitura ia para o console e a tela ficava com a lista
    vazia, indistinguível de escritório sem negociação. "Nenhuma negociação no
    funil" é o escritório sem negociação e pede cadastro; o recorte sem
    resultado é o vazio do padrão de filtro.
  */
  const hasNegotiations = negotiations.length > 0;
  const listError = negotiationsQuery.isError
    ? negotiationsQuery
    : matchesInDb && matchesQuery.isError
      ? matchesQuery
      : null;
  const isListLoading =
    negotiationsQuery.isLoading || (matchesInDb && matchesQuery.isLoading);

  const openCreateForm = () => {
    setEditing(null);
    setFormOverride(null);
    setShowForm(true);
  };

  const shownTotal = shownRows.reduce(
    (sum, n) => sum + (n.estimated_value ?? 0),
    0,
  );
  const countState = {
    loading: isListLoading,
    error: Boolean(listError),
    line: joinCount(
      countPhrase(shownRows.length, baseCount, STATUS_NOUN[statusParam]),
      shownRows.length > 0 ? <N>{formatBRLShort(shownTotal)}</N> : null,
    ),
  };

  const wonTotal = wonNegotiations.reduce(
    (sum, n) => sum + (n.estimated_value ?? 0),
    0,
  );

  const tableProps = {
    isLoading: isListLoading,
    rowRef: registerFocusRef,
    rowClassName: (row: NegotiationRow) => focusClassName(row.id),
    onRowClick: openNegotiation,
  };

  return (
    <div>
      <PageHeader
        title="Pipeline"
        count={countState}
        actionLabel={canEdit ? "Nova Oportunidade" : undefined}
        onAction={canEdit ? openCreateForm : undefined}
        icon={Plus}
        actionTour="pipeline-new"
        tools={
          <FilterBar label="Filtrar Pipeline">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="negociação, cliente, responsável"
              dataTour="pipeline-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy={
                statusParam === "ganhas" || statusParam === "perdidas"
                  ? "por data de fechamento"
                  : "por entrada no funil"
              }
              today={today}
              dataTour="pipeline-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Pipeline"
              resultCount={shownRows.length}
              onClear={clearPopoverFilters}
              dataTour="pipeline-filters"
            />
          </FilterBar>
        }
      />

      {/*
        Funil é o quadro; Ativas, Ganhas e Perdidas são as listas. Funil e Ativas
        mostram as mesmas negociações (as ativas), por isso contam igual.

        À direita, a porta fixa para os briefings. Antes só existia o botão do
        aviso azul, e ele some quando não há mais nada a aplicar — que passou a
        ser o caso comum depois da 0102. Sem esta entrada, o briefing conferido
        ficava inalcançável, e com ele o botão de gerar o contrato.
      */}
      <StatusChips
        dataTour="pipeline-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={["negociação", "negociações"]}
        chips={[
          { key: "funil", label: "Funil", count: activeNegotiations.length },
          {
            key: "ativas",
            label: "Ativas",
            tone: "blue",
            count: activeNegotiations.length,
            dataTour: "pipeline-chip-active",
          },
          {
            key: "ganhas",
            label: "Ganhas",
            tone: "emerald",
            count: wonNegotiations.length,
          },
          {
            key: "perdidas",
            label: "Perdidas",
            tone: "rose",
            count: lostNegotiations.length,
          },
        ]}
        aside={
          submittedIntakes.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              data-tour="pipeline-briefings"
              aria-label={`Briefings recebidos (${submittedIntakes.length})`}
              onClick={() => setBriefingsOpen(true)}
            >
              {/* No celular, só o ícone e o número: o rótulo inteiro empurrava os
                  chips para fora da tela — mesma saída do Lista/Kanban de
                  Contratos. */}
              <ClipboardCheck className="w-4 h-4 mr-2 max-sm:mr-0" />
              <span className="max-sm:hidden">
                Briefings recebidos ({submittedIntakes.length})
              </span>
              <span className="sm:hidden">{submittedIntakes.length}</span>
            </Button>
          ) : undefined
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {stalled.length > 0 && (
        <div
          data-tour="pipeline-stalled"
          className="mb-6 p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-amber-900 dark:text-amber-300">
              {stalled.length}{" "}
              {stalled.length === 1
                ? "negociação parada"
                : "negociações paradas"}{" "}
              há mais de 5 dias
            </p>
            <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
              Revise estas negociações para evitar perda de oportunidades
            </p>
          </div>
        </div>
      )}

      {/*
        NÃO EXISTE NO ORIGINAL. Lá o briefing enviado sobrescrevia o cadastro do
        CRM sozinho e não havia nada para conferir. Decisão do usuário: o
        briefing fica guardado e a equipe aplica campo a campo — ver
        BriefingReview.tsx. O aviso reusa a forma do aviso âmbar acima, que é a
        linguagem que a página já tem para "isto pede sua atenção".
      */}
      {pendingIntakes.length > 0 && (
        <div
          data-tour="pipeline-intake"
          className="mb-6 p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl flex items-start gap-3"
        >
          <ClipboardCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium text-blue-900 dark:text-blue-300">
              {pendingIntakes.length}{" "}
              {pendingIntakes.length === 1
                ? "briefing com dados a conferir"
                : "briefings com dados a conferir"}
            </p>
            {/*
              A frase deixou de afirmar que "nada foi gravado": depois de a
              equipe aplicar alguns campos isso vira mentira. O que continua
              verdade — e é o que a pessoa precisa saber — é que o briefing não
              altera o cadastro sozinho.
            */}
            <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">
              O briefing não altera o cadastro sozinho. Confira o que difere e
              aplique o que estiver certo.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBriefingsOpen(true)}
          >
            Conferir
          </Button>
        </div>
      )}

      <PipelineHeader
        negotiations={visible}
        recentPool={matched}
        period={period}
        ownerId={filter.values.responsavel}
        today={today}
      />

      {listError ? (
        <ErrorState
          title="Não foi possível carregar o funil"
          description="As negociações não puderam ser lidas agora."
          error={listError.error}
          onRetry={() => {
            void listError.refetch();
          }}
        />
      ) : !hasNegotiations && !negotiationsQuery.isLoading ? (
        <EmptyState
          icon={TrendingUp}
          title="Nenhuma negociação no funil"
          description="Comece registrando a primeira oportunidade para acompanhar o funil comercial."
          actionLabel={canEdit ? "Nova Oportunidade" : undefined}
          onAction={canEdit ? openCreateForm : undefined}
        />
      ) : narrows && !isListLoading && shownRows.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(search),
            periodBit(period, today),
            ownerName ? `responsável ${ownerName}` : null,
            originLabel ? `a origem ${originLabel}` : null,
            valueLabel ? `a faixa de valor ${valueLabel}` : null,
            `a visão ${STATUS_LABEL[statusParam]}`,
          ])}
          onReset={filter.reset}
        />
      ) : statusParam === "funil" ? (
        <NegociacaoKanban
          negotiations={activeNegotiations}
          onStageChange={handleStageChange}
          onEdit={handleEdit}
          onOpen={openNegotiation}
          onDelete={setDeleting}
          canEdit={canEdit}
          highlight={search}
        />
      ) : statusParam === "ativas" ? (
        <div className="bg-gradient-to-br from-blue-50 dark:from-blue-950/30 to-card rounded-xl border border-blue-100 dark:border-blue-900 p-3 sm:p-6 shadow-xs">
          <DataTable
            {...tableProps}
            columns={activeColumns}
            data={activeNegotiations}
            emptyMessage="Nenhuma negociação ativa"
          />
        </div>
      ) : statusParam === "ganhas" ? (
        <div className="bg-gradient-to-br from-emerald-50 dark:from-emerald-950/30 to-card rounded-xl border border-emerald-100 dark:border-emerald-900 p-3 sm:p-6 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            {/* Era "Total Ganhas (30d)", fixo nos últimos 30 dias pela data de
                fechamento. Agora segue o período da tela. */}
            <div className="bg-card rounded-lg p-4 border border-emerald-200 dark:border-emerald-900">
              <p className="text-sm text-soft mb-1">
                Total Ganhas ({periodLabel(period, today)})
              </p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {wonNegotiations.length}
              </p>
            </div>
            <div className="bg-card rounded-lg p-4 border border-emerald-200 dark:border-emerald-900">
              <p className="text-sm text-soft mb-1">Soma Total</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatCurrencyBRL(wonTotal)}
              </p>
            </div>
            <div className="bg-card rounded-lg p-4 border border-emerald-200 dark:border-emerald-900">
              <p className="text-sm text-soft mb-1">Ticket Médio</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatCurrencyBRL(
                  wonNegotiations.length > 0
                    ? wonTotal / wonNegotiations.length
                    : 0,
                )}
              </p>
            </div>
          </div>
          <DataTable
            {...tableProps}
            columns={wonColumns}
            data={wonNegotiations}
            emptyMessage="Nenhuma negociação ganha"
          />
        </div>
      ) : (
        <div className="bg-gradient-to-br from-rose-50 dark:from-rose-950/30 to-card rounded-xl border border-rose-100 dark:border-rose-900 p-3 sm:p-6 shadow-xs">
          {lostNegotiations.length > 0 && canEdit && (
            <div className="mb-4">
              <Button
                variant="outline"
                className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 dark:text-rose-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/40 dark:border-rose-900"
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Excluir todas as negociações perdidas ({lostNegotiations.length}
                )
              </Button>
            </div>
          )}
          <DataTable
            {...tableProps}
            columns={lostColumns}
            data={lostNegotiations}
            emptyMessage="Nenhuma negociação perdida"
          />
        </div>
      )}

      <NegociacaoForm
        open={showForm}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={createMutation.isPending || updateMutation.isPending}
        clients={clientsQuery.data ?? []}
        collaborators={collaboratorsQuery.data ?? []}
        askValue={askValue}
      />

      <BriefingReview
        open={briefingsOpen}
        onClose={() => setBriefingsOpen(false)}
        intakes={submittedIntakes}
        negotiationNames={negotiationNames}
      />

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={() => setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a negociação "{deleting?.name}"?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {/* `text-white` explícito: o token do botão inverte no tema escuro e
                rose-600 é escuro o bastante para texto branco nos dois. */}
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir todas as negociações perdidas?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir {lostNegotiations.length}{" "}
              negociações perdidas? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmBulkDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir todas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
