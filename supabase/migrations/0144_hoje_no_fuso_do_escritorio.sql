-- "Hoje" no fuso do escritorio, e nao no do servidor.
--
-- O PROBLEMA
--   O banco roda com TimeZone = UTC. `current_date` vira a meia-noite de
--   Greenwich, que e 21h em Brasilia. Das 21h a meia-noite, para o banco, ja e
--   amanha:
--     - is_financial_overdue (0046) marcava como EM ATRASO a parcela que vence
--       hoje - o contrario do que o comentario da 0043 promete;
--     - mark_negotiation_won gravava closed_at, signature_date e start_date com
--       a data de amanha;
--     - generate_contract_installments gravava issue_date (e payment_date da
--       bonificacao) com a data de amanha;
--     - scan_overdue_tasks avisava tarefa que vence hoje como atrasada;
--     - record_project_diary_event datava o evento do diario com amanha;
--     - os defaults de negotiations.funnel_entry_date e
--       budget_item_approval_files.uploaded_on idem.
--
-- A CORRECAO
--   Um lugar so diz que dia e hoje: public.office_today(). O escritorio e
--   brasileiro e o sistema inteiro (src/lib/period.ts, todayLocal) ja raciocina
--   em America/Sao_Paulo; tenants nao tem coluna de fuso, entao o fuso e fixo
--   aqui. Se um dia houver escritorio em outro fuso, e so esta funcao que muda.
--
--   As funcoes abaixo sao a definicao VIGENTE no banco (pg_get_functiondef), com
--   uma unica troca: current_date -> public.office_today(). Nada mais mudou.

create or replace function public.office_today()
returns date
language sql
stable
set search_path to ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

comment on function public.office_today() is
  'A data de HOJE no fuso do escritorio (America/Sao_Paulo). Substitui current_date em toda regra de negocio: o banco roda em UTC, e das 21h a meia-noite de Brasilia current_date ja e amanha. STABLE: muda quando o dia vira.';

revoke all on function public.office_today() from public;
grant execute on function public.office_today() to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_financial_overdue(p_status financial_status, p_due_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p_status <> 'paid' and p_due_date < public.office_today();
$function$

;

CREATE OR REPLACE FUNCTION public.scan_overdue_tasks(p_tenant_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_created integer;
begin
  insert into public.notifications (
    tenant_id, recipient_id, kind,
    task_id, task_title, project_name,
    due_date
  )
  select t.tenant_id, t.responsible_id, 'task_overdue'::public.notification_kind,
         t.id, t.title, p.name,
         t.due_date
    from public.tasks t
    left join public.projects p
      on p.id = t.project_id and p.tenant_id = t.tenant_id
   where t.due_date is not null
     and t.due_date < public.office_today()
     and t.status <> 'completed'
     /* Tarefa sem responsavel nao tem a quem avisar. Ela continua aparecendo em
        vermelho no quadro, que e onde esse caso se resolve. */
     and t.responsible_id is not null
     and (p_tenant_id is null or t.tenant_id = p_tenant_id)
  /*
    AQUI MORA A IDEMPOTENCIA, e com ela a resposta ao banco pausado: a consulta
    nao pergunta "o que venceu desde a ultima vez", pergunta "o que esta vencido",
    e o indice descarta o que ja foi avisado. Funciona depois de um mes
    desligada, duas vezes no mesmo dia, e no primeiro dia de um banco novo.
  */
  on conflict (task_id, recipient_id, due_date)
    where kind = 'task_overdue'::public.notification_kind
  do nothing;

  get diagnostics v_created = row_count;
  return v_created;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.record_project_diary_event(p_project_id uuid, p_system_event diary_system_event, p_title text, p_description text DEFAULT NULL::text, p_event_key text DEFAULT NULL::text, p_from_phase text DEFAULT NULL::text, p_to_phase text DEFAULT NULL::text, p_operational_tag text DEFAULT NULL::text, p_responsible_id uuid DEFAULT NULL::uuid, p_occurrence_date date DEFAULT NULL::date, p_occurrence_time time without time zone DEFAULT NULL::time without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant_id uuid;
  v_collaborator_id uuid;
  v_entry_id uuid;
begin
  v_tenant_id := public.auth_tenant_id();
  if v_tenant_id is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- A permissao do FLUXO, e nao a do diario. Conferida ANTES de qualquer leitura
  -- de projeto: quem nao pode mexer no fluxo tambem nao precisa descobrir, pela
  -- mensagem de erro, se um determinado id de projeto existe.
  if not public.can_edit_menu('project_flow') then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if p_system_event is null then
    raise exception 'system_event_required' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_title, '')) = '' then
    raise exception 'title_required' using errcode = 'P0001';
  end if;

  -- tenant_id explicito porque SECURITY DEFINER nao passa pela RLS de projects.
  if not exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.tenant_id = v_tenant_id
  ) then
    raise exception 'project_not_found' using errcode = 'P0001';
  end if;

  v_collaborator_id := public.auth_collaborator_id();

  -- A deduplicacao vem do INDICE, e nao de uma consulta previa. Consultar e
  -- depois gravar nao impede nada: dois cliques rapidos, ou duas abas, passam os
  -- dois pelo teste e gravam os dois - foi exatamente o que a "idempotencia" do
  -- original fez (diaryAutoEvents.js:13). Chave nula nunca conflita, e e assim
  -- que o evento sem fato repetivel entra sempre.
  insert into public.project_diary_entries (
    tenant_id, project_id, entry_type, title, description,
    occurrence_date, occurrence_time, status, visibility,
    is_automatic, event_key, system_event,
    from_phase, to_phase, operational_tag,
    responsible_id, created_by_id
  ) values (
    v_tenant_id, p_project_id, 'system', p_title, p_description,
    coalesce(p_occurrence_date, public.office_today()), p_occurrence_time,
    'completed', 'internal',
    true, p_event_key, p_system_event,
    p_from_phase, p_to_phase, p_operational_tag,
    p_responsible_id, v_collaborator_id
  )
  on conflict on constraint project_diary_entries_tenant_id_event_key_key
    do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    select e.id into v_entry_id
    from public.project_diary_entries e
    where e.tenant_id = v_tenant_id
      and e.event_key = p_event_key;

    return jsonb_build_object(
      'outcome', 'already_recorded',
      'entryId', v_entry_id,
      'projectId', p_project_id,
      'systemEvent', p_system_event::text
    );
  end if;

  return jsonb_build_object(
    'outcome', 'recorded',
    'entryId', v_entry_id,
    'projectId', p_project_id,
    'systemEvent', p_system_event::text
  );
end;
$function$

;

CREATE OR REPLACE FUNCTION public.generate_contract_installments(p_contract_id uuid, p_complimentary boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant_id uuid;
  v_contract public.contracts;
  v_project_id uuid;
  v_project_count integer;
  v_count smallint;
  v_total_cents bigint;
  v_base_cents bigint;
  v_remainder_cents bigint;
  v_cents bigint;
  v_due date;
  v_first_value numeric(14, 2);
  v_status public.financial_status;
  i integer;
begin
  v_tenant_id := public.auth_tenant_id();
  if v_tenant_id is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- Autorizacao ANTES de qualquer leitura de contrato: quem nao pode gerar
  -- parcela tambem nao precisa descobrir, pela mensagem de erro, se um
  -- determinado id de contrato existe.
  if not public.can_edit_menu('receivables') then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- tenant_id explicito porque SECURITY DEFINER nao passa pela RLS de contracts.
  -- FOR UPDATE serializa duas chamadas simultaneas para o mesmo contrato.
  select * into v_contract
  from public.contracts
  where id = p_contract_id
    and tenant_id = v_tenant_id
  for update;

  if not found then
    raise exception 'contract_not_found' using errcode = 'P0001';
  end if;

  if v_contract.installment_count is null
     or v_contract.first_due_date is null
     or v_contract.installment_frequency is null then
    raise exception 'installment_plan_missing' using errcode = 'P0001';
  end if;

  /*
    AS DUAS METADES DA MESMA REGRA.

    Sem bonificacao, nada muda desde a 0044: o total tem de ser positivo.

    COM bonificacao, o total tem de ser exatamente zero — e esta segunda metade
    e a que impede o estrago maior. Marcar bonificacao num contrato de R$ 84.000
    geraria seis parcelas de zero e apagaria a cobranca inteira em silencio, com
    a bandeira installments_generated ligada para nao deixar tentar de novo. E um
    clique errado num checkbox.
  */
  if p_complimentary then
    if v_contract.total_value <> 0 then
      raise exception 'complimentary_requires_zero_total' using errcode = 'P0001';
    end if;
  elsif v_contract.total_value <= 0 then
    raise exception 'total_value_not_positive' using errcode = 'P0001';
  end if;

  v_count := v_contract.installment_count;

  -- total_value e numeric(14,2): a multiplicacao por 100 e exata, e o round so
  -- existe para tirar a escala. Nada aqui passa por ponto flutuante.
  v_total_cents := round(v_contract.total_value * 100)::bigint;
  v_base_cents := v_total_cents / v_count;
  v_remainder_cents := v_total_cents - (v_base_cents * v_count);

  -- Contrato pequeno demais para o parcelamento pedido: com base zero, as
  -- parcelas 2..n valeriam zero e cairiam no check value > 0 da 0041. Erro
  -- proprio, porque "23514" nao diz a ninguem o que fazer.
  -- NA BONIFICACAO A CONTA E ZERO DE PROPOSITO, entao esta guarda nao se aplica:
  -- ela existe para o contrato que TEM valor e nao cabe no numero de parcelas.
  if not p_complimentary and v_base_cents < 1 then
    raise exception 'installment_value_too_small' using errcode = 'P0001';
  end if;

  /*
    A PARCELA DE BONIFICACAO NASCE QUITADA, e esta e a decisao que mais afeta a
    tela financeira. Nao ha nada a receber: deixada em `forecast`, ela ficaria
    para sempre na lista de contas a receber e, passado o vencimento, no cartao
    de atraso — cobrando R$ 0,00 de alguem, todo mes. A data de pagamento e a de
    hoje porque e hoje que o escritorio esta declarando que nao vai cobrar.
  */
  v_status := case when p_complimentary then 'paid' else 'forecast' end;

  -- Projeto da parcela. No original vem de contract.project_id, que nao existe
  -- mais: a ligacao foi invertida no modulo 4 (projects e que aponta para
  -- contracts) e um contrato pode gerar mais de um projeto. Com exatamente um,
  -- o vinculo e obvio e a parcela o recebe; com zero ou mais de um nao ha
  -- escolha correta, e a coluna fica nula para a tela decidir.
  --
  -- DUAS consultas, e nao uma com min(p.id): min nao aceita uuid, e a versao da
  -- 0044 quebrava toda geracao valida por causa disso.
  select count(*) into v_project_count
  from public.projects p
  where p.contract_id = v_contract.id
    and p.tenant_id = v_contract.tenant_id;

  if v_project_count = 1 then
    select p.id into v_project_id
    from public.projects p
    where p.contract_id = v_contract.id
      and p.tenant_id = v_contract.tenant_id;
  else
    v_project_id := null;
  end if;

  -- O bloco protegido cobre OS DOIS efeitos - as parcelas e a bandeira. Se ele
  -- cobrisse so o INSERT, o rollback do handler desfaria as parcelas e deixaria
  -- a bandeira de pe, que e exatamente o estado que o original produz.
  begin
    for i in 1..v_count loop
      -- A periodicidade e a de Contracts.jsx:681-691. addMonths do date-fns e
      -- `date + interval 'n months'` do Postgres tratam fim de mes igual:
      -- 31/01 + 1 mes = 28/02.
      v_due := case v_contract.installment_frequency
                 when 'monthly'  then v_contract.first_due_date + make_interval(months => i - 1)
                 when 'biweekly' then v_contract.first_due_date + make_interval(days => (i - 1) * 15)
                 when 'weekly'   then v_contract.first_due_date + make_interval(days => (i - 1) * 7)
                 when 'single'   then v_contract.first_due_date
               end;

      v_cents := case when i = 1 then v_base_cents + v_remainder_cents else v_base_cents end;

      if i = 1 then
        v_first_value := v_cents::numeric / 100;
      end if;

      insert into public.accounts_receivable (
        tenant_id, client_id, contract_id, project_id,
        description, installment_number, installment_total,
        value, due_date, issue_date, status, payment_date, is_complimentary
      ) values (
        v_contract.tenant_id, v_contract.client_id, v_contract.id, v_project_id,
        -- A DESCRICAO DIZ O QUE A LINHA E, porque e ela que aparece na lista de
        -- recebiveis: "Parcela 1/1 - 0730" de R$ 0,00 nao explica nada.
        case when p_complimentary then 'Bonificação ' else 'Parcela ' end
          || i || '/' || v_count || ' - ' || v_contract.contract_number,
        i, v_count,
        v_cents::numeric / 100, v_due, public.office_today(), v_status,
        case when p_complimentary then public.office_today() end,
        p_complimentary
      );
    end loop;

    update public.contracts
    set installments_generated = true
    where id = v_contract.id;
  exception when unique_violation then
    -- A protecao contra duplicata, vinda do indice e nao de consulta previa.
    -- Tudo o que este bloco fez ate aqui - parcelas E bandeira - e desfeito.
    raise exception 'installments_already_generated' using errcode = 'P0001';
  end;

  return jsonb_build_object(
    'contractId', v_contract.id,
    'installmentCount', v_count,
    'totalValue', v_contract.total_value,
    'firstInstallmentValue', v_first_value,
    'otherInstallmentValue', (v_base_cents::numeric / 100),
    'projectId', v_project_id,
    'complimentary', p_complimentary
  );
end;
$function$

;

CREATE OR REPLACE FUNCTION public.mark_negotiation_won(p_negotiation_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant_id uuid;
  v_negotiation public.negotiations;
  v_client public.clients;
  v_contract_id uuid;
  v_contract_number text;
  v_status_changed boolean := false;
  v_contract_type public.contract_type;
  v_has_interiors boolean;
  v_has_engineering boolean;
  v_client_found boolean;
  v_intake public.client_intakes;
  v_site_from_intake boolean := false;
  v_last_number text;
  v_number text;
  v_constraint text;
  i integer;
begin
  v_tenant_id := public.auth_tenant_id();
  if v_tenant_id is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if not public.can_edit_menu('pipeline') then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select * into v_negotiation
  from public.negotiations
  where id = p_negotiation_id
    and tenant_id = v_tenant_id
  for update;

  if not found then
    raise exception 'negotiation_not_found' using errcode = 'P0001';
  end if;

  if v_negotiation.status = 'lost' then
    raise exception 'negotiation_lost' using errcode = 'P0001';
  end if;

  if v_negotiation.client_id is null then
    raise exception 'client_required' using errcode = 'P0001';
  end if;

  if v_negotiation.status <> 'won' then
    update public.negotiations
    set status = 'won',
        closed_at = public.office_today()
    where id = v_negotiation.id;

    v_status_changed := true;
  end if;

  if not v_negotiation.generates_contract then
    return jsonb_build_object(
      'outcome', 'not_requested',
      'negotiationId', v_negotiation.id,
      'statusChanged', v_status_changed,
      'contractId', null,
      'contractNumber', null,
      'clientSnapshot', null
    );
  end if;

  select c.id, c.contract_number
  into v_contract_id, v_contract_number
  from public.contracts c
  where c.negotiation_id = v_negotiation.id
    and c.tenant_id = v_tenant_id
  order by c.created_at, c.id
  limit 1;

  if found then
    return jsonb_build_object(
      'outcome', 'already_exists',
      'negotiationId', v_negotiation.id,
      'statusChanged', v_status_changed,
      'contractId', v_contract_id,
      'contractNumber', v_contract_number,
      'clientSnapshot', null
    );
  end if;

  -- A REGRA E A MESMA DA 0067; o que mudou e de onde vem a classificacao. Antes
  -- os quatro valores estavam escritos aqui dentro; agora cada tipo de servico
  -- diz a que grupo pertence (service_types.contract_group, 0084), e um tipo
  -- criado pelo escritorio participa em vez de cair calado no ultimo ramo.
  select bool_or(st.contract_group = 'interiors'),
         bool_or(st.contract_group = 'engineering')
  into v_has_interiors, v_has_engineering
  from public.negotiation_services s
  join public.service_types st
    on st.id = s.service_type_id and st.tenant_id = s.tenant_id
  where s.negotiation_id = v_negotiation.id
    and s.tenant_id = v_tenant_id;

  v_contract_type := case
    when coalesce(v_has_interiors, false) and coalesce(v_has_engineering, false)
      then 'full'
    when coalesce(v_has_interiors, false)
      then 'architecture_interiors'
    when coalesce(v_has_engineering, false)
      then 'architecture_engineering'
    else 'architecture'
  end;

  select * into v_client
  from public.clients
  where id = v_negotiation.client_id
    and tenant_id = v_tenant_id;

  /*
    O RETRATO E COPIADO CAMPO A CAMPO, e nao tudo-ou-nada.

    Ate aqui a copia so acontecia quando OITO campos do cadastro estivessem
    preenchidos (`crmCompleto` do original, Negociacoes.jsx:113-121) — e, como
    quatro deles sao not null desde a 0015, quem decidia de verdade eram os
    quatro do endereco da OBRA. Faltando um deles, o contrato nascia sem NENHUM
    dos catorze campos: sem nome legal, sem documento, sem e-mail, sem o
    endereco da residencia. Tudo isso estava no cadastro, a um clique.

    Copiar o que existe nao inventa fato nenhum: campo vazio no cadastro
    continua vazio no contrato. O que muda e que a falta de um campo deixa de
    apagar os outros treze.

    `v_client_found` guarda a unica pergunta que sobra: existe cliente
    vinculado? Sem cliente nao ha o que copiar.
  */
  v_client_found := found;

  /*
    O ENDERECO DA OBRA E DO PROJETO, e nao do cliente (0101).

    O cadastro do cliente guarda UMA obra. O cliente com dois projetos tem duas,
    e o contrato copiava a que estivesse no cadastro na hora de gerar - a do
    outro projeto, se alguem tivesse aplicado o briefing dele por ultimo. Caso
    real de producao: dois projetos do mesmo cliente no Alphaville, um na
    Alameda Grecia e outro na Alameda Noruega.

    A obra agora vem do briefing ENVIADO desta negociacao, o mais recente. O
    endereco vem INTEIRO de um lado so: misturar a rua do briefing com o
    complemento do cadastro montaria uma obra que nao existe. Sem briefing, ou
    com briefing sem nenhum campo de obra, vale o cadastro, como antes.
  */
  select ci.* into v_intake
  from public.client_intakes ci
  where ci.negotiation_id = v_negotiation.id
    and ci.tenant_id = v_tenant_id
    and ci.status = 'submitted'
  order by ci.submitted_at desc nulls last, ci.id desc
  limit 1;

  v_site_from_intake := found and coalesce(
    nullif(btrim(v_intake.site_zipcode), ''),
    nullif(btrim(v_intake.site_street), ''),
    nullif(btrim(v_intake.site_number), ''),
    nullif(btrim(v_intake.site_complement), ''),
    nullif(btrim(v_intake.site_city), ''),
    nullif(btrim(v_intake.site_state), '')
  ) is not null;

  select c.contract_number
  into v_last_number
  from public.contracts c
  where c.tenant_id = v_tenant_id
  order by c.created_at desc, c.id desc
  limit 1;

  v_number := public.increment_contract_number(v_last_number);

  for i in 1..25 loop
    begin
      insert into public.contracts (
        tenant_id, negotiation_id, client_id,
        contract_number, contract_type, total_value,
        project_name, status, signature_date, start_date, notes,
        installments_generated,
        origin, referrer_name,
        client_legal_name, client_email, client_tax_id, client_birth_date,
        client_address_zipcode, client_address_street, client_address_number,
        client_address_complement, client_address_city, client_address_state,
        site_zipcode, site_street, site_number, site_complement,
        site_city, site_state
      ) values (
        v_tenant_id, v_negotiation.id, v_negotiation.client_id,
        v_number, v_contract_type, coalesce(v_negotiation.estimated_value, 0),
        v_negotiation.name, 'negotiating', public.office_today(), public.office_today(),
        'Contrato criado automaticamente a partir da negociação: ' || v_negotiation.name,
        false,
        v_negotiation.origin, v_negotiation.referrer_name,
        case when v_client_found then v_client.name end,
        case when v_client_found then v_client.email::text end,
        case when v_client_found then v_client.tax_id end,
        case when v_client_found then v_client.birth_date end,
        case when v_client_found then v_client.address_zipcode end,
        case when v_client_found then v_client.address_street end,
        case when v_client_found then v_client.address_number end,
        case when v_client_found then v_client.address_complement end,
        case when v_client_found then v_client.address_city end,
        case when v_client_found then v_client.address_state end,
        case when v_site_from_intake then v_intake.site_zipcode when v_client_found then v_client.site_zipcode end,
        case when v_site_from_intake then v_intake.site_street when v_client_found then v_client.site_street end,
        case when v_site_from_intake then v_intake.site_number when v_client_found then v_client.site_number end,
        case when v_site_from_intake then v_intake.site_complement when v_client_found then v_client.site_complement end,
        case when v_site_from_intake then v_intake.site_city when v_client_found then v_client.site_city end,
        case when v_site_from_intake then v_intake.site_state when v_client_found then v_client.site_state end
      )
      returning id, contract_number into v_contract_id, v_contract_number;

      exit;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;

      if v_constraint is distinct from 'contracts_tenant_id_contract_number_key' then
        raise;
      end if;

      v_number := public.increment_contract_number(v_number);
    end;
  end loop;

  if v_contract_id is null then
    raise exception 'contract_number_conflict' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'outcome', 'created',
    'negotiationId', v_negotiation.id,
    'statusChanged', v_status_changed,
    'contractId', v_contract_id,
    'contractNumber', v_contract_number,
    /* Passa a significar "havia cliente para copiar", e nao "o cadastro estava
           completo". O aviso que a tela da com ele continua certo. */
        'clientSnapshot', v_client_found,
        /* A obra veio do briefing desta negociacao (0101). */
        'siteFromBriefing', v_site_from_intake
  );
end;
$function$

;

comment on function public.is_financial_overdue(public.financial_status, date) is
  'A regra de "Em atraso" do financeiro, em um lugar so: NAO PAGO e vencido ANTES DE HOJE NO FUSO DO ESCRITORIO (public.office_today(), 0144 - antes era current_date, que em UTC virava o dia as 21h de Brasilia). Nao e coluna gerada porque a data de hoje nao e imutavel, e nao e coluna gravada porque isso exigiria um job diario que, no dia em que falhasse, faria o banco mentir sobre a inadimplencia. STABLE, e nao IMMUTABLE: o resultado muda quando o dia vira. Serve as views accounts_receivable_status / accounts_payable_status e o filtro "Em atraso" das telas. O predicado e "diferente de pago" e nao "igual a previsto" de proposito: e o comportamento do original (AccountsReceivable.jsx:228), inclui parcela renegociada que venceu de novo, e faz status novo no enum ja nascer contando como atraso quando vence - que e o lado seguro para dinheiro a receber.';

alter table public.negotiations
  alter column funnel_entry_date set default public.office_today();

alter table public.budget_item_approval_files
  alter column uploaded_on set default public.office_today();
