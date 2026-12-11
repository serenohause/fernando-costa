import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { fetchAllPages, mergeById } from "@/lib/fetch-all";
import { instantRangeOf, todayLocal, type DateRange } from "@/lib/period";
import { accentInsensitivePattern } from "@/lib/search-pattern";
import { VALUE_RANGES, type ValueRangeKey } from "./filters";
import { invokeEdgeFunction } from "@/lib/edge-functions";
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from "@/lib/db-errors";
import type { TablesUpdate } from "@/lib/database.types";
import { useCurrentCollaborator } from "@/features/auth/hooks";
import { crmKeys } from "@/features/crm/hooks";
import { contractKeys } from "@/features/contracts/hooks";
import { createPageUrl } from "@/lib/page-url";
import { intakeSubmissionSchema, negotiationInputSchema } from "./schemas";
import { rowInNegRecorte, type NegRecorteDef } from "./recortes";
import type {
  ApplicableClientColumn,
  ClientIntake,
  IntakeBriefing,
  NegotiationInput,
  NegotiationRow,
  OpenIntakeResult,
} from "./types";

export const pipelineKeys = {
  all: ["pipeline"] as const,
  negotiations: () => [...pipelineKeys.all, "negotiations"] as const,
  intakes: () => [...pipelineKeys.all, "intakes"] as const,
  /*
    Fora de `all` de propósito: a abertura do link público não pertence ao cache
    do escritório e não pode ser invalidada junto com o funil. É outra sessão,
    outro usuário, e — na maior parte das vezes — outro navegador.
  */
  publicIntake: (token: string) => ["public-intake", token] as const,
};

const PIPELINE_ERROR_MESSAGES: DatabaseErrorMessages = {
  /* Quem preencheu o briefing (migration 0102). */
  client_intakes_filled_by_name_length_check:
    "O nome de quem preencheu é longo demais (máximo de 200 caracteres).",
  /*
    "Salvar como segundo titular" grava em `client_people`, e as constraints de
    lá só estavam no mapa do CRM. Do Pipeline, qualquer recusa delas caía no
    texto genérico.
  */
  client_people_name_not_blank_check: "Dê um nome à pessoa.",
  client_people_name_length_check:
    "O nome é longo demais (máximo de 200 caracteres).",
  client_people_email_format_check:
    "O e-mail do briefing não é válido. Salve só o nome e corrija o e-mail no cadastro do cliente.",
  client_people_tax_id_length_check:
    "O CPF/CNPJ é longo demais (máximo de 30 caracteres).",
  client_people_phone_length_check:
    "O telefone é longo demais (máximo de 50 caracteres).",
  negotiation_services_negotiation_id_service_type_id_key:
    "Este serviço já está marcado nesta negociação.",
  negotiation_services_service_type_id_fkey:
    "Este tipo de serviço não existe mais na configuração do escritório. Recarregue a página e escolha de novo.",
  negotiation_owner_history_negotiation_id_changed_at_key:
    "Já há uma troca de responsável registrada neste exato instante para esta negociação. Aguarde um segundo e tente de novo.",
  /*
    POR NOME DE CONSTRAINT, e estas duas existem por causa de um beco sem saída
    que chegou ao cliente.

    Aplicar o CPF de um briefing ao cadastro bate na deduplicação do CRM quando
    OUTRO cliente do escritório já tem aquele documento — normalmente porque a
    mesma pessoa foi cadastrada duas vezes, uma na importação e outra pela tela.
    A recusa está CERTA: é a dedup do módulo 2 fazendo o trabalho dela.

    O que estava errado era a tela. O pipeline não mapeava `23505`, então a
    mensagem caía no texto genérico ("Não foi possível concluir a operação"),
    que não diz o que aconteceu nem o que fazer. E o banco já tinha devolvido a
    explicação boa em `details`/`hint` — escrita para gente pelo trigger da
    dedup —, que `describeDatabaseError` descarta de propósito, para não vazar
    estrutura interna do Postgres em erro não mapeado. O preço de descartar é
    este: mapear na mão o que é para ser lido.
  */
  clients_tenant_id_tax_id_digits_key:
    "Outro cliente deste escritório já tem este CPF/CNPJ. Provavelmente é a mesma pessoa cadastrada duas vezes — abra o cadastro que já tem o documento e una os dois antes de aplicar.",
  clients_tenant_id_email_normalized_key:
    "Outro cliente deste escritório já tem este e-mail. Confira se não é a mesma pessoa cadastrada duas vezes antes de aplicar.",
  /*
    Telefone virou chave de deduplicação na migration 0076, e o briefing é um dos
    caminhos que esbarram nela: o cliente digita o número no formulário público e
    a conferência tenta gravá-lo num cadastro que já existe com outro dono.
  */
  clients_tenant_id_phone_digits_key:
    "Outro cliente deste escritório já usa este telefone. Provavelmente é a mesma pessoa cadastrada duas vezes — abra o cadastro que já tem o número e una os dois antes de aplicar.",

  "23503":
    "O cliente ou o responsável informado não existe mais neste escritório.",
  "23502":
    "Falta um campo obrigatório: nome da negociação e responsável comercial.",
  /*
    Os checks da migration 0022. `negotiationInputSchema` limpa os campos antes
    de gravar, então chegar aqui significa gravação vinda de outro caminho — a
    frase existe para não virar nome de constraint na tela.
  */
  "23514":
    "Algum campo está fora do que o sistema aceita. Confira valor, probabilidade (0 a 100) e os campos de perda.",
};

export function describeDatabaseError(error: unknown): string {
  return describeError(error, PIPELINE_ERROR_MESSAGES);
}

function useTenantId() {
  const { data } = useCurrentCollaborator();
  return data?.tenant_id;
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  UMA consulta traz o funil inteiro com o que a tela mostra.

  As desnormalizações do base44 (`cliente_name`, `cliente_cidade`,
  `responsavel_comercial_name`) não existem no schema — a migration 0022 as
  removeu porque o funil quer o nome ATUAL do cliente. Elas voltam como embed.

  O nome do relacionamento é o da CONSTRAINT, e não o da tabela: as FK deste
  módulo são compostas (`(client_id, tenant_id)`), então `clients!inner(...)`
  não desambigua sozinho.
*/
/*
  O TIPO DE SERVIÇO VEM JUNTO, e não só o id: o cartão e a tabela mostram o
  RÓTULO, e resolvê-lo no cliente exigiria cruzar duas consultas que podem
  chegar em momentos diferentes — mostrando o crachá vazio no intervalo.

  A chave vem junto do rótulo porque é ela que os filtros comparam: rótulo é
  editável em Configurações (migration 0084), e um filtro guardado por rótulo
  pararia de casar no dia em que alguém corrigisse um acento.
*/
const NEGOTIATIONS_SELECT = `
  *,
  client:clients!negotiations_client_id_fkey(id, name, address_city, address_state),
  owner:collaborators!negotiations_commercial_owner_id_fkey(id, name),
  services:negotiation_services(service_type_id, type:service_types(id, key, label))
`;

/*
  Leitura larga por decisão da policy `negotiations_select_active_collaborator`
  (migration 0024): qualquer colaborador ativo do escritório lê. O funil alimenta
  o painel comercial, o histórico do cliente no CRM e a origem dos contratos —
  apertar aqui quebraria tela que o original nunca fechou. Quem esconde o item
  Pipeline da sidebar é a permissão de menu, não a RLS.

  A lista vem INTEIRA, em páginas (`fetchAllPages`): o teto antigo de 500 linhas
  (`Negociacao.list('-created_date')` do original) cortava em silêncio, e com o
  padrão de filtro os chips contam a partir desta lista. A busca e os filtros
  rodam no banco, em `useNegotiationMatches`.
*/
export function useNegotiations() {
  return useQuery({
    queryKey: pipelineKeys.negotiations(),
    queryFn: async (): Promise<NegotiationRow[]> =>
      fetchAllPages<NegotiationRow>(
        (from, to) =>
          supabase
            .from("negotiations")
            .select(NEGOTIATIONS_SELECT)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to) as unknown as PromiseLike<{
            data: NegotiationRow[] | null;
            error: unknown;
          }>,
      ),
  });
}

/*
  AS LINHAS DE UM RECORTE DE NEGOCIAÇÕES (janela de detalhe,
  `recorte:negociacoes.…`). Sobre a MESMA lista que os cartões do Pipeline
  contam (`useNegotiations`, o funil inteiro, em cache), com a regra de
  `recortes.ts` — o número do cartão e a soma do recorte não têm como divergir.
  Ordem: maior valor primeiro, que é a pergunta de quem clica num total.
*/
export function useNegotiationRecorteRows(
  def: NegRecorteDef | null,
  today: string,
) {
  const query = useNegotiations();
  const data = useMemo(() => {
    if (!def || !query.data) return undefined;
    const now = new Date();
    return query.data
      .filter((row) => rowInNegRecorte(row, def, today, now))
      .sort((a, b) => (b.estimated_value ?? 0) - (a.estimated_value ?? 0));
  }, [query.data, def, today]);
  return { ...query, data };
}

/*
  UMA negociação, para a ficha dela (janela de detalhe). A mesma linha do funil,
  debaixo de `pipelineKeys.all`: editar, ganhar, perder e excluir já invalidam o
  prefixo, e a ficha se atualiza por baixo do formulário.

  O arraste do quadro escreve otimista só na lista (`negotiations()`); a ficha
  não está aberta durante um arraste, e o `invalidate` do fim dele a relê.
*/
export function useNegotiationDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...pipelineKeys.all, "detail", id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<NegotiationRow | null> => {
      const { data, error } = await supabase
        .from("negotiations")
        .select(NEGOTIATIONS_SELECT)
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as unknown as NegotiationRow | null;
    },
  });
}

/*
  O HISTÓRICO da negociação, para a ficha: as passagens de etapa
  (`negotiation_stage_history`, migration 0141, gravada por gatilho) e as trocas
  de responsável (`negotiation_owner_history`). Leitura larga, como a das
  negociações. As linhas de `is_backfill` são a reconstrução da 0141 para o que
  já existia — entram, e a ficha diz que são a data de entrada.
*/
export type NegotiationStageEvent = {
  id: string;
  changed_at: string;
  funnel_stage: NegotiationRow["funnel_stage"];
  previous_funnel_stage: NegotiationRow["funnel_stage"] | null;
  status: NegotiationRow["status"];
  previous_status: NegotiationRow["status"] | null;
  estimated_value: number | null;
  expected_close_date: string | null;
  is_backfill: boolean;
  changed_by: { id: string; name: string } | null;
};

export type NegotiationOwnerEvent = {
  id: string;
  changed_at: string;
  previous_owner: { id: string; name: string } | null;
  new_owner: { id: string; name: string } | null;
  changed_by: { id: string; name: string } | null;
};

export type NegotiationIntakeEvent = {
  id: string;
  created_at: string;
  submitted_at: string | null;
  full_name: string | null;
  filled_by_name: string | null;
};

export type NegotiationContractEvent = {
  id: string;
  contract_number: string | null;
  created_at: string;
  signature_date: string | null;
};

export type NegotiationHistory = {
  stages: NegotiationStageEvent[];
  owners: NegotiationOwnerEvent[];
  intakes: NegotiationIntakeEvent[];
  contracts: NegotiationContractEvent[];
};

export function useNegotiationHistory(id: string | null | undefined) {
  return useQuery({
    queryKey: [...pipelineKeys.all, "history", id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<NegotiationHistory> => {
      const [stages, owners, intakes, contracts] = await Promise.all([
        supabase
          .from("negotiation_stage_history")
          .select(
            "id, changed_at, funnel_stage, previous_funnel_stage, status, previous_status, estimated_value, expected_close_date, is_backfill, changed_by:collaborators!negotiation_stage_history_changed_by_id_fkey(id, name)",
          )
          .eq("negotiation_id", id!)
          .order("changed_at", { ascending: false })
          .limit(200),
        supabase
          .from("negotiation_owner_history")
          .select(
            "id, changed_at, previous_owner:collaborators!negotiation_owner_history_previous_owner_id_fkey(id, name), new_owner:collaborators!negotiation_owner_history_new_owner_id_fkey(id, name), changed_by:collaborators!negotiation_owner_history_changed_by_id_fkey(id, name)",
          )
          .eq("negotiation_id", id!)
          .order("changed_at", { ascending: false })
          .limit(100),
        supabase
          .from("client_intakes")
          .select("id, created_at, submitted_at, full_name, filled_by_name")
          .eq("negotiation_id", id!)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("contracts")
          .select("id, contract_number, created_at, signature_date")
          .eq("negotiation_id", id!)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (stages.error) throw stages.error;
      if (owners.error) throw owners.error;
      if (intakes.error) throw intakes.error;
      if (contracts.error) throw contracts.error;
      return {
        stages: (stages.data ?? []) as unknown as NegotiationStageEvent[],
        owners: (owners.data ?? []) as unknown as NegotiationOwnerEvent[],
        intakes: (intakes.data ?? []) as NegotiationIntakeEvent[],
        contracts: (contracts.data ?? []) as NegotiationContractEvent[],
      };
    },
  });
}

/*
  O RECORTE DO PADRÃO DE FILTRO (prototypes/filtros.html) NO BANCO: busca
  (negociação, cliente, responsável — sem acento), período por entrada no funil,
  Responsável, Origem e Faixa de valor. Devolve só os IDS que batem — mesmo
  desenho de `useContractMatches`, pelo mesmo motivo: o arraste do quadro e o
  "marcar como ganha" fazem atualização otimista em `pipelineKeys.negotiations()`,
  e a tela desenha a partir dela. O banco decide QUEM entra; a lista completa
  decide a ETAPA e o STATUS, inclusive o otimista.

  O PERÍODO é `funnel_entry_date`, a data de negócio "entrou no funil" que o
  formulário mostra e que a 0141 já usa para o histórico de etapas. A linha
  importada sem ela (0064) cai para `created_at`, no dia local — a mesma regra
  da 0141.

  A BUSCA são três leituras juntas sem repetir (nome da negociação, nome do
  cliente, nome do responsável): o filtro num embed `!inner` não se combina com
  `or` de outra tabela no PostgREST.
*/
export type NegotiationListFilters = {
  range: DateRange | null;
  search: string;
  ownerId: string;
  origin: string;
  valueRange: string;
};

export function useNegotiationMatches(
  filters: NegotiationListFilters,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...pipelineKeys.all, "matches", filters] as const,
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Set<string>> => {
      const pattern = filters.search
        ? accentInsensitivePattern(filters.search)
        : "";
      const range = filters.valueRange
        ? VALUE_RANGES[filters.valueRange as ValueRangeKey]
        : null;

      const read = (by: "own" | "client" | "owner" | null) =>
        fetchAllPages<{ id: string }>((from, to) => {
          const embeds = [
            by === "client"
              ? "client:clients!negotiations_client_id_fkey!inner(id)"
              : null,
            by === "owner"
              ? "owner:collaborators!negotiations_commercial_owner_id_fkey!inner(id)"
              : null,
          ].filter(Boolean);
          let query = supabase
            .from("negotiations")
            .select(["id", ...embeds].join(", "));
          if (filters.range) {
            const { from: start, to: end } = filters.range;
            const { gte, lt } = instantRangeOf(filters.range);
            query = query.or(
              `and(funnel_entry_date.gte.${start},funnel_entry_date.lte.${end}),` +
                `and(funnel_entry_date.is.null,created_at.gte."${gte}",created_at.lt."${lt}")`,
            );
          }
          if (filters.ownerId)
            query = query.eq("commercial_owner_id", filters.ownerId);
          if (filters.origin) {
            query = query.eq(
              "origin",
              filters.origin as NegotiationRow["origin"] & string,
            );
          }
          if (range) {
            if (range.gt !== null)
              query = query.gt("estimated_value", range.gt);
            if (range.lte !== null)
              query = query.lte("estimated_value", range.lte);
          }
          if (by === "own") query = query.filter("name", "imatch", pattern);
          if (by === "client")
            query = query.filter("client.name", "imatch", pattern);
          if (by === "owner")
            query = query.filter("owner.name", "imatch", pattern);
          return query
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string }[] | null;
            error: unknown;
          }>;
        });

      const rows = pattern
        ? mergeById(
            ...(await Promise.all([
              read("own"),
              read("client"),
              read("owner"),
            ])),
          )
        : await read(null);
      return new Set(rows.map((row) => row.id));
    },
  });
}

/*
  Os briefings do escritório.

  O original resolve isso em `IntakeLinkButton.jsx` baixando `ClientIntake.list()`
  DENTRO de cada célula da tabela — uma listagem completa por linha renderizada,
  para achar uma. Aqui é uma consulta só, e o botão de copiar link recebe o que
  já está em memória.

  A linha inteira: os campos do briefing são justamente o que a tela de
  conferência compara com o cadastro. Quem lê é colaborador ativo do escritório
  (policy `client_intakes_select_active_collaborator`), e essa é a tabela com
  mais dado pessoal por linha do sistema — o recorte largo é o mesmo já decidido
  para `clients`, e está registrado como tal na migration 0025.
*/
export function useClientIntakes() {
  return useQuery({
    queryKey: pipelineKeys.intakes(),
    queryFn: async (): Promise<ClientIntake[]> => {
      const { data, error } = await supabase
        .from("client_intakes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/*
  O link público, montado a partir do token.

  `link_publico` NÃO existe mais como coluna. O original grava a URL absoluta
  dentro da linha (Negociacoes.jsx:278, com `window.location.origin`), e URL de
  ambiente gravada em dado vira link quebrado no dia em que o domínio muda — além
  de não ser dado do briefing. O link é derivável do token pela camada que o
  exibe, que é esta.
*/
export function intakeLinkFor(token: string): string {
  return `${window.location.origin}${createPageUrl("FormularioCliente")}?token=${token}`;
}

/* ── Escrita ───────────────────────────────────────────────────────────── */

/*
  Sincroniza `negotiation_services` com o que o formulário marcou.

  No original isto é um array dentro da própria linha, reescrito inteiro a cada
  gravação. Aqui são linhas: só o que mudou é tocado, o unique
  `(negotiation_id, service_type_id)` impede repetição, e desmarcar um serviço é um
  DELETE — que exige a mesma permissão de editar a negociação.
*/
async function syncServices(
  negotiationId: string,
  tenantId: string,
  desired: string[],
): Promise<void> {
  const { data: existingRows, error: readError } = await supabase
    .from("negotiation_services")
    .select("id, service_type_id")
    .eq("negotiation_id", negotiationId);

  if (readError) throw readError;

  const existing = existingRows ?? [];
  const wanted = new Set(desired);

  const toRemove = existing.filter((row) => !wanted.has(row.service_type_id));
  const present = new Set(existing.map((row) => row.service_type_id));
  const toAdd = desired.filter((service) => !present.has(service));

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("negotiation_services")
      .delete()
      .in(
        "id",
        toRemove.map((row) => row.id),
      );
    if (error) throw error;
  }

  if (toAdd.length > 0) {
    const { error } = await supabase.from("negotiation_services").insert(
      toAdd.map((service) => ({
        tenant_id: tenantId,
        negotiation_id: negotiationId,
        service_type_id: service,
      })),
    );
    if (error) throw error;
  }
}

/*
  Troca de responsável vira evento em `negotiation_owner_history`.

  O original guarda isso como array de objeto dentro da linha e o reescreve
  inteiro no cliente (Negociacoes.jsx:188-201) — read-modify-write que perde
  evento quando duas pessoas salvam junto. Aqui é uma linha por troca.

  Falha ao registrar o evento NÃO derruba a gravação da negociação: a troca já
  aconteceu, e recusar a operação inteira por causa do histórico deixaria o
  usuário sem entender o que falhou. Vai para o console, como todo efeito
  secundário deste módulo.
*/
async function recordOwnerChange(args: {
  tenantId: string;
  negotiationId: string;
  previousOwnerId: string | null;
  newOwnerId: string;
  changedById: string | null;
}): Promise<void> {
  if (args.previousOwnerId === args.newOwnerId) return;

  const { error } = await supabase.from("negotiation_owner_history").insert({
    tenant_id: args.tenantId,
    negotiation_id: args.negotiationId,
    previous_owner_id: args.previousOwnerId,
    new_owner_id: args.newOwnerId,
    changed_by_id: args.changedById,
  });

  if (error)
    console.error("[pipeline] falha ao registrar troca de responsável:", error);
}

export function useCreateNegotiation() {
  const queryClient = useQueryClient();
  const tenantId = useTenantId();
  const { data: collaborator } = useCurrentCollaborator();

  return useMutation({
    mutationFn: async (input: NegotiationInput) => {
      if (!tenantId)
        throw new WriteError("Escritório não identificado na sua sessão.");

      const parsed = negotiationInputSchema.parse(input);
      const { services, ...columns } = parsed;

      const { data, error } = await supabase
        .from("negotiations")
        .insert({ ...columns, tenant_id: tenantId })
        .select("id")
        .single();

      if (error) throw error;

      await syncServices(data.id, tenantId, services);
      await recordOwnerChange({
        tenantId,
        negotiationId: data.id,
        previousOwnerId: null,
        newOwnerId: columns.commercial_owner_id,
        changedById: collaborator?.id ?? null,
      });

      return data.id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });
}

export function useUpdateNegotiation() {
  const queryClient = useQueryClient();
  const { data: collaborator } = useCurrentCollaborator();

  return useMutation({
    mutationFn: async ({
      id,
      input,
      previousOwnerId,
    }: {
      id: string;
      input: NegotiationInput;
      previousOwnerId: string | null;
    }) => {
      const parsed = negotiationInputSchema.parse(input);
      const { services, ...columns } = parsed;

      const { data, error } = await supabase
        .from("negotiations")
        .update(columns)
        .eq("id", id)
        .select("id, tenant_id");

      if (error) throw error;

      /*
        `negotiations_update_pipeline_editor` filtra por USING: sem can_edit no
        menu `pipeline` (nem ser Diretor), nenhuma linha é alcançada e o
        PostgREST devolve zero linhas, SEM erro. Sem esta conferência a tela
        diria "atualizada com sucesso" e nada teria mudado.
      */
      assertRowAffected(
        data,
        "Nenhuma negociação foi alterada. É preciso permissão de edição no Pipeline.",
      );

      const row = data![0];
      await syncServices(id, row.tenant_id, services);
      await recordOwnerChange({
        tenantId: row.tenant_id,
        negotiationId: id,
        previousOwnerId,
        newOwnerId: columns.commercial_owner_id,
        changedById: collaborator?.id ?? null,
      });

      return id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });
}

type MoveNegotiationStage = {
  id: string;
  funnelStage: NegotiationRow["funnel_stage"];
};

/*
  O arrastar do quadro. É um UPDATE de `funnel_stage` e nada mais.

  O original manda a linha inteira de volta (`{ ...negociacao, etapa_funil }`,
  Negociacoes.jsx:242), o que reescreve todas as colunas com o que estava em
  memória — inclusive o que outra pessoa tenha mudado no meio. Uma coluna só tem
  o mesmo efeito visível e não desfaz edição alheia.
*/
export function useMoveNegotiationStage() {
  const queryClient = useQueryClient();

  const setStage = (
    id: string,
    funnelStage: NegotiationRow["funnel_stage"],
  ) => {
    queryClient.setQueryData<NegotiationRow[]>(
      pipelineKeys.negotiations(),
      (current) =>
        current?.map((negotiation) =>
          negotiation.id === id
            ? { ...negotiation, funnel_stage: funnelStage }
            : negotiation,
        ),
    );
  };

  const mutation = useMutation({
    mutationFn: async ({ id, funnelStage }: MoveNegotiationStage) => {
      const { data, error } = await supabase
        .from("negotiations")
        .update({ funnel_stage: funnelStage })
        .eq("id", id)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "A negociação não foi movida. É preciso permissão de edição no Pipeline.",
      );
      return id;
    },
    /*
      `onSettled`, e não `onSuccess`: o cache passa a carregar um palpite. Buscar
      do servidor nos DOIS desfechos faz a tela terminar sempre no que o banco
      tem, e não no que este navegador supôs.
    */
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: pipelineKeys.negotiations(),
      });
    },
  });

  /*
    A ETAPA MUDA NA MESMA BATIDA DO GESTO, antes de qualquer `await`, e o
    "antes" é a coisa toda.

    O escritório reportou o cartão voltando para a coluna de origem ao ser
    solto, sumindo, e reaparecendo no destino. Não era animação errada — era a
    tela dizendo a verdade: `@hello-pangea/dnd` pousa o cartão onde os DADOS
    mandam, e os dados só mudavam depois do UPDATE e do refetch.

    A primeira tentativa de conserto usou `onMutate` do React Query, e sobrou
    uma piscada. O motivo é que `onMutate` NÃO é síncrono: `mutate()` entra numa
    função `async` e o callback só roda uns microtasks depois. Nesse intervalo a
    biblioteca já começou a animação de queda contra os dados antigos, e o
    cartão ainda passava de raspão pela origem.

    Aqui a escrita no cache acontece dentro do próprio `onDragEnd`, sem nenhum
    `await` antes dela. É o que a biblioteca documenta esperar de quem a usa:
    atualizar o estado de forma síncrona na resposta ao gesto, para que o cartão
    seja desenhado no destino e a animação já parta dali.

    A gravação segue em paralelo, e o cartão só volta se ela falhar.
  */
  return (
    variables: MoveNegotiationStage,
    options?: MutateOptions<string, Error, MoveNegotiationStage>,
  ) => {
    /* Refetch já em voo pousaria DEPOIS e reescreveria o cache com a etapa
       antiga — a mesma piscada, agora intermitente. Sem `await`: esperar aqui
       devolveria o atraso que este trecho existe para eliminar. */
    void queryClient.cancelQueries({ queryKey: pipelineKeys.negotiations() });

    /* O desfazer mora nesta chamada, e não em `onMutate`. Cada arraste guarda a
       sua própria lista de antes — dois arrastes seguidos não disputam um
       estado compartilhado. */
    const previous = queryClient.getQueryData<NegotiationRow[]>(
      pipelineKeys.negotiations(),
    );
    setStage(variables.id, variables.funnelStage);

    mutation.mutate(variables, {
      ...options,
      onError: (error, failed, onMutateResult, context) => {
        if (previous)
          queryClient.setQueryData(pipelineKeys.negotiations(), previous);
        options?.onError?.(error, failed, onMutateResult, context);
      },
    });
  };
}

export function useDeleteNegotiation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("negotiations")
        .delete()
        .eq("id", id)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "Nenhuma negociação foi excluída. É preciso permissão de edição no Pipeline.",
      );
      return id;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });
}

/*
  "Excluir todas as negociações perdidas" do original — que dispara um
  `delete` por linha em `Promise.all` (Negociacoes.jsx:226). Aqui é UM comando
  com `in`, então ou o escritório inteiro cai junto ou nada cai: exclusão em
  massa pela metade deixa a tela dizendo "12 excluídas" com 5 ainda na lista.
*/
export function useDeleteLostNegotiations() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return 0;

      const { data, error } = await supabase
        .from("negotiations")
        .delete()
        .in("id", ids)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "Nenhuma negociação foi excluída. É preciso permissão de edição no Pipeline.",
      );
      return data!.length;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });
}

/*
  "Marcar como ganha" — o gesto do original (Negociacoes.jsx:247), com as duas
  diferenças que o schema impôs.

  IGUAL AO ORIGINAL: exige cliente vinculado antes (regra de tela, não de linha,
  como a migration 0022 registra), grava a data de fechamento de hoje, cria o
  briefing e copia o link para a área de transferência.

  DIFERENTE, E É O PONTO:

  1. O TOKEN NÃO É GERADO AQUI. O original monta
     `${Date.now()}-${Math.random().toString(36)}` no navegador — prefixo que é o
     relógio, e portanto adivinhável a partir do momento do envio. Aqui a coluna
     `token` tem `gen_random_uuid()` no default (migration 0023) e o INSERT nem
     menciona a coluna: não há caminho de escrita que escolha o valor.
  2. A VALIDADE NÃO É CALCULADA AQUI. As 24h são o default de `expires_at`, no
     banco, e a expiração é conferida no servidor — inclusive de novo no envio.

  O QUE FALTA, E ESPERA O MÓDULO 4: o original também cria o `Contract` quando a
  negociação vira Ganha e `gera_contrato` está marcado (Negociacoes.jsx:99-179).
  `contracts` não existe ainda; `generates_contract` já é gravado e o gesto entra
  quando a tabela existir.
*/
export type MarkWonResult = {
  link: string;
  /*
    O necessário para DESFAZER, e a razão de existir está no gesto: soltar o
    cartão na coluna Fechamento passou a encerrar o negócio, e um arraste errado
    tira a negociação do funil sem caminho óbvio de volta — quem quisesse
    corrigir teria que achá-la na aba Ganhas, reabrir o formulário e devolver
    status e data na mão. Guardando o estado anterior, o desfazer é um clique no
    aviso.

    `previousClosedAt` e `previousStage` são guardados como estavam, e não
    deduzidos. Hoje a dedução até funcionaria — o check
    `negotiations_closed_at_requires_closed_status_check` (migration 0022) proíbe
    data de fechamento em negociação Ativa, e só as Ativas aparecem no quadro,
    então o valor anterior é sempre nulo. Guardar o que estava lá faz o desfazer
    não depender dessa coincidência continuar verdadeira.
  */
  intakeId: string;
  negotiationId: string;
  previousStatus: NegotiationRow["status"];
  previousStage: NegotiationRow["funnel_stage"];
  previousClosedAt: string | null;
};

type MarkWonVariables = {
  negotiation: NegotiationRow;
  /*
    A etapa entra no MESMO UPDATE do status quando o gesto foi arrastar até
    Fechamento. Duas gravações soltas deixariam a negociação encerrada numa etapa
    que não é a que a pessoa escolheu, se a segunda falhasse.
  */
  funnelStage?: NegotiationRow["funnel_stage"];
};

export function useMarkNegotiationWon() {
  const queryClient = useQueryClient();
  const tenantId = useTenantId();

  const mutation = useMutation({
    mutationFn: async ({
      negotiation,
      funnelStage,
    }: MarkWonVariables): Promise<MarkWonResult> => {
      if (!tenantId)
        throw new WriteError("Escritório não identificado na sua sessão.");
      if (!negotiation.client_id) {
        throw new WriteError("Vincule um cliente antes de marcar como ganha");
      }

      const today = todayLocal();

      const { data, error } = await supabase
        .from("negotiations")
        .update({
          status: "won",
          closed_at: today,
          ...(funnelStage ? { funnel_stage: funnelStage } : {}),
        })
        .eq("id", negotiation.id)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "A negociação não foi alterada. É preciso permissão de edição no Pipeline.",
      );

      const { data: intake, error: intakeError } = await supabase
        .from("client_intakes")
        .insert({
          tenant_id: tenantId,
          negotiation_id: negotiation.id,
          client_id: negotiation.client_id,
        })
        .select("id, token")
        .single();

      if (intakeError) throw intakeError;

      return {
        link: intakeLinkFor(intake.token),
        intakeId: intake.id,
        negotiationId: negotiation.id,
        previousStatus: negotiation.status,
        previousStage: negotiation.funnel_stage,
        previousClosedAt: negotiation.closed_at,
      };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });

  /*
    O CARTÃO SAI DO QUADRO NA MESMA BATIDA DO GESTO, antes de qualquer `await`.

    Mesmo motivo de `useMoveNegotiationStage`, e aqui o efeito é o inverso: a
    negociação encerrada deixa de ser "ativa", e o quadro só mostra ativas —
    então o palpite não move o cartão, faz ele sair. Sem isso, soltar em
    Fechamento devolveria o cartão à coluna de origem, ele ficaria lá durante o
    UPDATE e a criação do briefing, e só então desapareceria.
  */
  return (
    variables: MarkWonVariables,
    options?: MutateOptions<MarkWonResult, Error, MarkWonVariables>,
  ) => {
    void queryClient.cancelQueries({ queryKey: pipelineKeys.negotiations() });

    const previous = queryClient.getQueryData<NegotiationRow[]>(
      pipelineKeys.negotiations(),
    );
    queryClient.setQueryData<NegotiationRow[]>(
      pipelineKeys.negotiations(),
      (current) =>
        current?.map((row) =>
          row.id === variables.negotiation.id
            ? {
                ...row,
                status: "won",
                closed_at: todayLocal(),
                funnel_stage: variables.funnelStage ?? row.funnel_stage,
              }
            : row,
        ),
    );

    mutation.mutate(variables, {
      ...options,
      onError: (error, failed, onMutateResult, context) => {
        if (previous)
          queryClient.setQueryData(pipelineKeys.negotiations(), previous);
        options?.onError?.(error, failed, onMutateResult, context);
      },
    });
  };
}

/*
  DESFAZER o "marcar como ganha": devolve a negociação ao estado anterior e apaga
  o briefing que acabou de nascer.

  Apagar o briefing é o ponto: deixá-lo vivo manteria um link público válido para
  uma negociação que voltou a ser Ativa, e o cliente que recebesse esse link
  preencheria um formulário que não deveria mais existir. A policy de DELETE de
  `client_intakes` é do editor de Pipeline (migration 0025), que é a mesma
  permissão de quem acabou de arrastar o cartão.

  A ORDEM IMPORTA: primeiro o briefing, depois a negociação. Ao contrário, uma
  falha no meio deixaria negociação Ativa com link público de pé — o estado que
  este desfazer existe para não produzir.
*/
export function useUndoMarkNegotiationWon() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (result: MarkWonResult) => {
      const { error: intakeError } = await supabase
        .from("client_intakes")
        .delete()
        .eq("id", result.intakeId);

      if (intakeError) throw intakeError;

      const { data, error } = await supabase
        .from("negotiations")
        .update({
          status: result.previousStatus,
          funnel_stage: result.previousStage,
          closed_at: result.previousClosedAt,
        })
        .eq("id", result.negotiationId)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "A negociação não foi devolvida. É preciso permissão de edição no Pipeline.",
      );
      return result.negotiationId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
    },
  });
}

/*
  GERAR O CONTRATO da negociação, depois que o briefing foi conferido.

  Decisão do usuário: terminada a conferência do briefing, o contrato nasce em
  Contratos & Propostas. É momento DIFERENTE do original, que cria o contrato no
  instante em que a negociação vira Ganha e não espera o formulário público
  (Negociacoes.jsx:81-85) — está registrado na migration 0067, que chamava o
  briefing de "coleta paralela". Esperar a conferência faz o contrato nascer com
  o retrato do cliente já corrigido pelo que ele mesmo respondeu, em vez de
  nascer com o cadastro de antes.

  QUEM FAZ O TRABALHO É O BANCO, numa transação: `mark_negotiation_won` (0067,
  numeração da 0077). Ela confere a permissão por dentro, serializa com FOR
  UPDATE e devolve `already_exists` em vez de criar um segundo contrato — o que
  torna o botão seguro de apertar duas vezes. Fazer isso daqui seriam três
  gravações soltas do navegador, que é exatamente o estado pela metade que
  aquela migration existe para não produzir.
*/
export type GenerateContractOutcome = {
  outcome: "created" | "already_exists" | "not_requested";
  contractId: string | null;
  contractNumber: string | null;
  clientSnapshot: boolean | null;
};

/*
  A função levanta P0001 com mensagem estável, e não com nome de constraint —
  então a tradução é por texto, e é aqui que ela mora. `describeDatabaseError`
  não alcança: para ela P0001 é erro não mapeado e vira a frase genérica.
*/
const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  not_authorized:
    "É preciso permissão de edição no Pipeline para gerar o contrato.",
  negotiation_not_found:
    "A negociação deste briefing não existe mais neste escritório.",
  negotiation_lost:
    "Esta negociação está marcada como Perdida. Reabra-a antes de gerar o contrato.",
  client_required: "Vincule um cliente à negociação antes de gerar o contrato.",
  /* 0145: sem valor o contrato nascia de R$ 0,00 e virava "Bonificação". */
  estimated_value_required:
    "Informe o valor estimado da negociação antes de gerar o contrato.",
  contract_number_conflict:
    "Não foi possível achar um número livre para o contrato. Confira a numeração em Contratos & Propostas.",
};

export function describeContractError(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? "";
  for (const [chave, frase] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (message.includes(chave)) return frase;
  }
  return describeDatabaseError(error);
}

export function useGenerateContractFromBriefing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      negotiationId: string,
    ): Promise<GenerateContractOutcome> => {
      const { data, error } = await supabase.rpc("mark_negotiation_won", {
        p_negotiation_id: negotiationId,
      });

      if (error) throw error;
      return data as unknown as GenerateContractOutcome;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.all });
      /* O contrato nasceu em outro módulo: a lista de Contratos & Propostas
         precisa relê-lo, senão ele só aparece no próximo carregamento da tela. */
      void queryClient.invalidateQueries({ queryKey: contractKeys.all });
    },
  });
}

/*
  Aplica UM campo do briefing ao cadastro do cliente.

  Esta é a metade que substitui o `Client.update` do original
  (FormularioCliente.jsx:148), onde o envio anônimo do formulário sobrescrevia o
  cadastro inteiro sem histórico e sem autor. Decisão do usuário: o dado
  continua chegando, o que deixa de existir é a substituição automática.

  A ESCRITA É EM `clients`, e portanto a permissão exigida é a do menu `crm`, não
  a do `pipeline` — quem autoriza é `clients_update_crm_editor` (migration 0017).
  A tela precisa refletir isso, e não a permissão da página onde o botão está.

  Uma coluna por chamada, de propósito: é o que "aplicar campo a campo"
  significa, e é o que permite aceitar o telefone novo sem aceitar o CPF que veio
  errado.
*/
export function useApplyBriefingField() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      clientId,
      column,
      value,
    }: {
      clientId: string;
      column: ApplicableClientColumn;
      value: string;
    }) => {
      /*
        A coluna é dinâmica, mas nunca livre: `ApplicableClientColumn` é uma
        união fechada de 21 nomes (types.ts), então nada além delas chega aqui —
        e o compilador continua sendo quem garante isso, não uma conferência em
        tempo de execução. O `as` existe só porque índice computado apaga o tipo
        do objeto literal.
      */
      const patch = { [column]: value } as TablesUpdate<"clients">;

      const { data, error } = await supabase
        .from("clients")
        .update(patch)
        .eq("id", clientId)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "O cadastro não foi alterado. É preciso permissão de edição no CRM.",
      );
      return column;
    },
    onSuccess: () => {
      /* O cadastro mudou: a comparação e as telas do CRM precisam relê-lo. */
      void queryClient.invalidateQueries({ queryKey: crmKeys.all });
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.intakes() });
    },
  });
}

/* ── Formulário público (sem sessão) ───────────────────────────────────── */

/*
  A TELA PÚBLICA NUNCA FALA COM A TABELA. Estes dois hooks chamam edge function,
  e a edge function repassa para as funções de banco que só `service_role`
  executa (migrations 0025 e 0026).

  O que o original faz no lugar disto está em FormularioCliente.jsx:55-56:
  `ClientIntake.list()` seguido de `find(i => i.token === token)` — a lista
  inteira de briefings baixada para uma página pública, antes de qualquer
  validação. Não é decisão de layout e não entra na regra de fidelidade.
*/
export function useOpenClientIntake(token: string) {
  return useQuery({
    queryKey: pipelineKeys.publicIntake(token),
    /* Sem token na URL a tela mostra "Link Inválido" sem consultar nada. */
    enabled: token !== "",
    retry: false,
    /* Abrir o link é um efeito no servidor (marca acesso, e pode marcar como
       expirado). Não se repete a cada foco de janela. */
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    queryFn: (): Promise<OpenIntakeResult> =>
      invokeEdgeFunction<{
        outcome: OpenIntakeResult["outcome"];
        clientName: string | null;
        expiresAt: string | null;
      }>("open-client-intake", { token }),
  });
}

export function useSubmitClientIntake(token: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (briefing: IntakeBriefing) => {
      const parsed = intakeSubmissionSchema.parse(briefing);
      await invokeEdgeFunction<{ status: string }>("submit-client-intake", {
        token,
        briefing: parsed,
      });
    },
    onSuccess: () => {
      /*
        Reabre o link em vez de fingir a tela de sucesso: quem manda no estado é
        o servidor, e a resposta da reabertura é `already_submitted` — que é
        exatamente a tela "Dados Enviados com Sucesso" do original.
      */
      void queryClient.invalidateQueries({
        queryKey: pipelineKeys.publicIntake(token),
      });
    },
  });
}

/*
  "MANTER CADASTRO": a diferença entre o briefing e o cadastro deixa de ser
  acusada, sem alterar nenhum dos dois (migration 0101).

  É a saída que faltava quando o CADASTRO é que está certo — o caso de produção
  foi a data de nascimento: corrigida no CRM, o briefing continuava com o ano
  digitado errado, e a única forma de o aviso sumir era aplicar o erro.

  A escrita é no BRIEFING (`dismissed_fields`), então a permissão é a do Pipeline
  (`client_intakes_update_pipeline_editor`), e não a do CRM como o "Aplicar".
*/
export function useDismissBriefingField() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      intake,
      column,
    }: {
      intake: ClientIntake;
      column: ApplicableClientColumn;
    }) => {
      const atuais = intake.dismissed_fields ?? [];
      if (atuais.includes(column)) return column;

      const { data, error } = await supabase
        .from("client_intakes")
        .update({ dismissed_fields: [...atuais, column] })
        .eq("id", intake.id)
        .select("id");

      if (error) throw error;
      assertRowAffected(
        data,
        "A diferença não foi dispensada. É preciso permissão de edição no Pipeline.",
      );
      return column;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.intakes() });
    },
  });
}

/*
  GUARDA QUEM PREENCHEU O BRIEFING como pessoa do cadastro (migration 0102).

  O relato: "às vezes quem preenche é o cônjuge, e o briefing muda o nome do
  cliente e todas as informações pessoais". A resposta não é descartar esses
  dados — o escritório os consulta depois —, é guardá-los ao lado do titular.

  A escrita é em `client_people`, então a permissão é a do CRM, como o "Aplicar".
  O `tenant_id` vem da própria linha do briefing: ela já é do escritório certo, e
  a policy confere isso de novo.
*/
export function useSaveIntakePerson() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      intake,
      name,
      relationship,
      /* Os dados pessoais do briefing só acompanham quando são DELA: quem
         respondeu com o próprio nome. Cônjuge que preencheu os dados do cliente
         entra só com o nome. */
      withPersonalData,
    }: {
      intake: ClientIntake;
      name: string;
      relationship: string;
      withPersonalData: boolean;
    }) => {
      if (!intake.client_id)
        throw new WriteError("Este briefing não está ligado a um cliente.");

      const { data, error } = await supabase
        .from("client_people")
        .insert({
          tenant_id: intake.tenant_id,
          client_id: intake.client_id,
          name: name.trim(),
          relationship,
          tax_id: withPersonalData ? intake.tax_id : null,
          birth_date: withPersonalData ? intake.birth_date : null,
          email: withPersonalData ? intake.email : null,
          phone: withPersonalData ? intake.phone : null,
        })
        .select("id")
        .single();

      /*
        A PESSOA JÁ ESTAR LÁ NÃO É FALHA. O caso real: a equipe já tinha posto o
        cônjuge na ficha do cliente pelo CRM, e o briefing chegou depois com o
        mesmo nome. O índice `client_people_client_id_name_key` recusa a segunda
        linha — e está certo —, mas o que a pessoa pediu ("guarde esta pessoa no
        cadastro") já está feito. Devolver erro mandava avisar o suporte por um
        dado que não faltava.
      */
      if (
        error?.code === "23505" &&
        error.message.includes("client_people_client_id_name_key")
      ) {
        return { id: null, alreadySaved: true };
      }
      if (error) throw error;
      return { id: data.id, alreadySaved: false };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all });
    },
  });
}
