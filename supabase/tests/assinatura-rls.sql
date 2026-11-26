-- O isolamento da assinatura: quem le o que, e que ninguem escreve.
--
-- O QUE A 0136 ESCREVEU, E O QUE ESTA SUITE PROVA
--   Quatro policies, todas de SELECT, e nenhuma de escrita nas quatro tabelas
--   da 0133. Mais o que a 0134 e a 0135 prometem e que so se prova rodando:
--
--   1. plans (secao 1): anon le a vitrine (so plano ativo); logado le o catalogo
--      inteiro; anon nao toca nas outras tres tabelas.
--   2. tenant_subscriptions (secao 2): Diretor de A le a de A e nao a de B;
--      Arquiteto de A nao le nem a de A; claim forjado e sessao sem claim nao
--      alcancam nada.
--   3. ESCRITA (secao 3): os tres verbos nas quatro tabelas, para o Diretor (o
--      ator mais forte do escritorio), para o admin da plataforma e para anon.
--      O esperado e sempre ERR:GRANT: a recusa vem do privilegio, antes da RLS.
--   4. subscription_intents (secao 4): admin da plataforma le; Diretor nao, nem
--      a linha que virou o escritorio dele.
--   5. SUSPENSO (secao 5): o token sai do custom_access_token_hook DE VERDADE,
--      com um tenant_id velho plantado no app_metadata, e e esse token que le
--      clients, projects, collaborators, tenants e tenant_subscriptions do
--      proprio escritorio: zero linhas. my_tenant_access() responde sobre o
--      proprio usuario e mais ninguem. Controle: o mesmo escritorio em grace
--      recebe o tenant_id de volta e le. incomplete tem prazo (0138): grace ate
--      48h depois de updated_at, suspended depois (5.19 a 5.23).
--   6. LIMITE DE USUARIOS (secao 6): o trigger da 0135 nao e contornado pelo
--      Diretor (UPDATE de status, INSERT direto, INSERT em Ferias + UPDATE, dois
--      ativados num UPDATE so com uma vaga), nem pelo service_role, nem pela
--      aprovacao de acesso. Controle: abrindo uma vaga, a volta de uma pessoa
--      passa; escritorio com folga cadastra.
--   7. CATALOGO (secao 7): exatamente quatro policies, as quatro de SELECT e
--      comentadas; grant so de SELECT; stripe_webhook_events sem nada; EXECUTE
--      das funcoes da 0134 e 0135.
--   8. service_role CONTINUA TRABALHANDO (secao 8): o webhook precisa escrever
--      nas tres tabelas. Sem esta secao, uma RLS que trancasse tudo passaria.
--
-- COMO RODAR
--   npm run test:rls:assinatura
--
-- RESIDUO
--   Nenhum: uma transacao terminada em ROLLBACK. Os tres escritorios, as
--   pessoas, as assinaturas, o plano retirado, os formularios e o evento nascem
--   aqui. Os escritorios de teste do seed continuam SEM linha de assinatura
--   (0133): toda assinatura desta suite e da fixture e some no rollback.
--
--   Esta suite nao altera estrutura (sem alter policy, grant ou revoke). As
--   sondas de service_role da secao 8 escrevem dentro de subtransacao que se
--   desfaz sozinha.

begin;

create temp table res (seq serial primary key, caso text, descricao text, expected text, observed text) on commit drop;

create or replace function pg_temp.rec(c text, d text, e text, o text)
returns void language plpgsql as $$
begin insert into res(caso,descricao,expected,observed) values (c,d,e,o); end; $$;

create or replace function pg_temp.claims(p_sub uuid, p_tenant uuid)
returns jsonb language sql immutable as $$
  select jsonb_build_object('sub', p_sub::text, 'role', 'authenticated',
    'app_metadata', case when p_tenant is null then '{}'::jsonb
                         else jsonb_build_object('tenant_id', p_tenant::text) end)
$$;

/* Privilegio ausente e violacao de policy sao os dois 42501; a mensagem separa.
   P0001 leva a mensagem junto, porque o que a secao 6 afirma e QUAL recusa veio
   (seat_limit_reached), e nao so que houve uma. */
create or replace function pg_temp.motivo(p_state text, p_msg text)
returns text language sql immutable as $$
  select case
    when p_msg like '%row-level security%' then 'ERR:RLS'
    when p_state = '42501' then 'ERR:GRANT'
    when p_state = 'P0001' then 'ERR:P0001:' || p_msg
    else 'ERR:' || p_state
  end
$$;

/* Le um valor com os claims dados, como authenticated. */
create or replace function pg_temp.valor_claims(p_claims jsonb, p_sql text)
returns text language plpgsql as $$
declare v text; st text; msg text;
begin
  begin
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', p_claims::text, true);
    execute p_sql into v;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return coalesce(v, '<null>');
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return pg_temp.motivo(st, msg);
  end;
end; $$;

create or replace function pg_temp.valor_como(p_sub uuid, p_tenant uuid, p_sql text)
returns text language sql as $$
  select pg_temp.valor_claims(pg_temp.claims(p_sub, p_tenant), p_sql)
$$;

/* Escreve como a pessoa logada e devolve quantas linhas o comando alcancou. NAO
   desfaz o que passar: a secao 6 depende disso para o controle 6.3 -> 6.4. */
create or replace function pg_temp.exec_como(p_sub uuid, p_tenant uuid, p_sql text)
returns text language plpgsql as $$
declare n int; st text; msg text;
begin
  begin
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', pg_temp.claims(p_sub, p_tenant)::text, true);
    execute p_sql;
    get diagnostics n = row_count;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return 'OK:' || n;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return pg_temp.motivo(st, msg);
  end;
end; $$;

create or replace function pg_temp.como_anon(p_sql text)
returns text language plpgsql as $$
declare n int; v text; st text; msg text;
begin
  begin
    perform set_config('role', 'anon', true);
    perform set_config('request.jwt.claims', '', true);
    execute p_sql;
    get diagnostics n = row_count;
    perform set_config('role', 'postgres', true);
    return 'OK:' || n;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    perform set_config('role', 'postgres', true);
    return pg_temp.motivo(st, msg);
  end;
end; $$;

create or replace function pg_temp.valor_anon(p_sql text)
returns text language plpgsql as $$
declare v text; st text; msg text;
begin
  begin
    perform set_config('role', 'anon', true);
    perform set_config('request.jwt.claims', '', true);
    execute p_sql into v;
    perform set_config('role', 'postgres', true);
    return coalesce(v, '<null>');
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    perform set_config('role', 'postgres', true);
    return pg_temp.motivo(st, msg);
  end;
end; $$;

create or replace function pg_temp.valor_service(p_sql text)
returns text language plpgsql as $$
declare v text; st text; msg text;
begin
  begin
    perform set_config('role', 'service_role', true);
    perform set_config('request.jwt.claims', '', true);
    execute p_sql into v;
    perform set_config('role', 'postgres', true);
    return coalesce(v, '<null>');
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    perform set_config('role', 'postgres', true);
    return pg_temp.motivo(st, msg);
  end;
end; $$;

/* Escreve como service_role e DESFAZ sempre (subtransacao abortada com RL001,
   idioma de crm-rls.sql e asaas-rls.sql). Erro de verdade vira o motivo. */
create or replace function pg_temp.exec_service(p_sql text)
returns text language plpgsql as $$
declare n int; st text; msg text; v_out text;
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '', true);
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception using errcode = 'RL001', message = n::text;
  exception
    when sqlstate 'RL001' then
      get stacked diagnostics msg = message_text;
      v_out := 'OK:' || msg;
    when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      v_out := pg_temp.motivo(st, msg);
  end;
  perform set_config('role', 'postgres', true);
  return v_out;
end; $$;

/* O token que o Auth emitiria para esta pessoa AGORA: o evento passa pelo hook
   de verdade. O app_metadata de entrada traz um tenant_id e um tenant_role
   velhos de proposito - e o que um usuario suspenso carregaria do token
   anterior, e o hook precisa tira-los, nao so deixar de acrescenta-los. */
create or replace function pg_temp.token_do_hook(p_user uuid, p_stale_tenant uuid)
returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object(
    'user_id', p_user::text,
    'claims', jsonb_build_object(
      'sub', p_user::text,
      'role', 'authenticated',
      'aud', 'authenticated',
      'app_metadata', jsonb_build_object(
        'provider', 'email',
        'tenant_id', p_stale_tenant::text,
        'tenant_role', 'owner'))
  )) -> 'claims'
$$;

-- Fixtures ---------------------------------------------------------------------
--
--   A  escritorio com plano Essencial (5 usuarios) e EXATAMENTE 5 ativos:
--      Dalva (Diretora), Bruno (Arquiteto) e tres sem login. Elza em Ferias.
--   B  escritorio com Profissional, so a Bia (Diretora). E o outro lado da parede.
--   S  escritorio com pagamento falhado ha 8 dias: suspenso. Sara (Diretora) e
--      Sergio (Arquiteto), um cliente e um projeto.
--   Ivo  admin da plataforma, sem escritorio.
--   Nina logada e sem vinculo nenhum.

create temp table ids on commit drop as select
  'a1360000-0000-4000-8000-00000000000a'::uuid as tenant_a,
  'a1360000-0000-4000-8000-00000000000b'::uuid as tenant_b,
  'a1360000-0000-4000-8000-00000000000c'::uuid as tenant_s,
  'a1360000-0000-4000-8000-00000000001a'::uuid as user_dalva,
  'a1360000-0000-4000-8000-00000000002a'::uuid as user_bruno,
  'a1360000-0000-4000-8000-00000000001b'::uuid as user_bia,
  'a1360000-0000-4000-8000-00000000001c'::uuid as user_sara,
  'a1360000-0000-4000-8000-00000000002c'::uuid as user_sergio,
  'a1360000-0000-4000-8000-0000000000ad'::uuid as user_ivo,
  'a1360000-0000-4000-8000-0000000000ee'::uuid as user_nina,
  'a1360000-0000-4000-8000-0000000000c1'::uuid as col_dalva,
  'a1360000-0000-4000-8000-0000000000c2'::uuid as col_bruno,
  'a1360000-0000-4000-8000-0000000000c3'::uuid as col_a3,
  'a1360000-0000-4000-8000-0000000000c4'::uuid as col_a4,
  'a1360000-0000-4000-8000-0000000000c5'::uuid as col_a5,
  'a1360000-0000-4000-8000-0000000000c6'::uuid as col_elza,
  'a1360000-0000-4000-8000-0000000000c7'::uuid as col_a7,
  'a1360000-0000-4000-8000-0000000000d1'::uuid as col_bia,
  'a1360000-0000-4000-8000-0000000000e1'::uuid as col_sara,
  'a1360000-0000-4000-8000-0000000000e2'::uuid as col_sergio,
  'a1360000-0000-4000-8000-0000000000f1'::uuid as cli_s,
  'a1360000-0000-4000-8000-0000000000f2'::uuid as prj_s,
  'a1360000-0000-4000-8000-00000000a001'::uuid as int_pending,
  'a1360000-0000-4000-8000-00000000a002'::uuid as int_converted,
  'a1360000-0000-4000-8000-00000000b001'::uuid as req_a;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select u, '00000000-0000-0000-0000-000000000000'::uuid, 'authenticated', 'authenticated', e, now(), now()
from (
  select (select user_dalva from ids) u, 'rls-assin-dalva@example.test' e
  union all select (select user_bruno from ids), 'rls-assin-bruno@example.test'
  union all select (select user_bia from ids), 'rls-assin-bia@example.test'
  union all select (select user_sara from ids), 'rls-assin-sara@example.test'
  union all select (select user_sergio from ids), 'rls-assin-sergio@example.test'
  union all select (select user_ivo from ids), 'rls-assin-ivo@example.test'
  union all select (select user_nina from ids), 'rls-assin-nina@example.test'
) s;

insert into public.tenants (id, name, slug) values
  ((select tenant_a from ids), 'RLS Assinatura A', 'rls-assinatura-a'),
  ((select tenant_b from ids), 'RLS Assinatura B', 'rls-assinatura-b'),
  ((select tenant_s from ids), 'RLS Assinatura S', 'rls-assinatura-s');

insert into public.tenant_users (tenant_id, user_id, role) values
  ((select tenant_a from ids), (select user_dalva from ids), 'owner'),
  ((select tenant_a from ids), (select user_bruno from ids), 'member'),
  ((select tenant_b from ids), (select user_bia from ids), 'owner'),
  ((select tenant_s from ids), (select user_sara from ids), 'owner'),
  ((select tenant_s from ids), (select user_sergio from ids), 'member');

insert into public.platform_admins (user_id, note)
values ((select user_ivo from ids), 'fixture de supabase/tests/assinatura-rls.sql');

/* Colaboradores ANTES das assinaturas: com a assinatura de A ja gravada, o
   trigger da 0135 contaria e o sexto insert (Elza em Ferias nao conta, mas a
   ordem nao deve depender disso). */
insert into public.collaborators (id, tenant_id, user_id, name, role, email, status) values
  ((select col_dalva from ids), (select tenant_a from ids), (select user_dalva from ids),
   'Dalva Diretora', 'director', 'rls-assin-dalva@example.test', 'active'),
  ((select col_bruno from ids), (select tenant_a from ids), (select user_bruno from ids),
   'Bruno Arquiteto', 'architect', 'rls-assin-bruno@example.test', 'active'),
  ((select col_a3 from ids), (select tenant_a from ids), null,
   'Ativo Tres', 'architect', 'rls-assin-a3@example.test', 'active'),
  ((select col_a4 from ids), (select tenant_a from ids), null,
   'Ativo Quatro', 'architect', 'rls-assin-a4@example.test', 'active'),
  ((select col_a5 from ids), (select tenant_a from ids), null,
   'Ativo Cinco', 'architect', 'rls-assin-a5@example.test', 'active'),
  ((select col_elza from ids), (select tenant_a from ids), null,
   'Elza Ferias', 'architect', 'rls-assin-elza@example.test', 'on_leave'),
  ((select col_bia from ids), (select tenant_b from ids), (select user_bia from ids),
   'Bia Diretora', 'director', 'rls-assin-bia@example.test', 'active'),
  ((select col_sara from ids), (select tenant_s from ids), (select user_sara from ids),
   'Sara Diretora', 'director', 'rls-assin-sara@example.test', 'active'),
  ((select col_sergio from ids), (select tenant_s from ids), (select user_sergio from ids),
   'Sergio Arquiteto', 'architect', 'rls-assin-sergio@example.test', 'active');

insert into public.clients (id, tenant_id, name, phone, address_city, address_state) values
  ((select cli_s from ids), (select tenant_s from ids), 'Cliente do Suspenso', '(62) 90136-0001', 'Goiania', 'GO');

insert into public.projects (id, tenant_id, name, project_type) values
  ((select prj_s from ids), (select tenant_s from ids), 'Projeto do Suspenso', 'architecture');

insert into public.plans (key, name, max_users, stripe_lookup_key_monthly, stripe_lookup_key_yearly, display_order, active)
values ('rls136_retirado', 'Plano Retirado', 3,
        'hausone_rls136_retirado_mensal', 'hausone_rls136_retirado_anual', 9136, false);

insert into public.tenant_subscriptions
  (tenant_id, plan_key, status, billing_interval, stripe_customer_id, stripe_subscription_id, current_period_end, past_due_since) values
  ((select tenant_a from ids), 'essencial', 'active', 'month', 'cus_136AAA', 'sub_136AAA', now() + interval '20 days', null),
  ((select tenant_b from ids), 'profissional', 'active', 'year', 'cus_136BBB', 'sub_136BBB', now() + interval '200 days', null),
  ((select tenant_s from ids), 'essencial', 'past_due', 'month', 'cus_136SSS', 'sub_136SSS', now() - interval '8 days', now() - interval '8 days');

insert into public.subscription_intents
  (id, office_name, contact_name, email, plan_key, billing_interval, terms_version, terms_accepted_at,
   stripe_checkout_session_id, status, tenant_id, paid_at, converted_at) values
  ((select int_pending from ids), 'Escritorio Interessado', 'Pessoa Interessada', 'rls-assin-lead@example.test',
   'essencial', 'month', '2026-11-26', now(), 'cs_test_136pending', 'pending', null, null, null),
  ((select int_converted from ids), 'RLS Assinatura A', 'Dalva Diretora', 'rls-assin-dalva@example.test',
   'essencial', 'month', '2026-11-26', now(), 'cs_test_136converted', 'converted', (select tenant_a from ids), now(), now());

insert into public.stripe_webhook_events (id, type, processed_at, result)
values ('evt_136AAA0001', 'checkout.session.completed', now(), 'processed');

insert into public.access_requests (id, tenant_id, email, name)
values ((select req_a from ids), (select tenant_a from ids), 'rls-assin-novo@example.test', 'Pedido de Acesso');

select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);

create or replace function pg_temp.ve_assinaturas(p_sub uuid, p_tenant uuid)
returns text language sql as $$
  select pg_temp.valor_como(p_sub, p_tenant, format(
    $q$select coalesce(string_agg(t.slug, ',' order by t.slug), '-')
         from public.tenant_subscriptions s
         join (values (%L::uuid, 'rls-assinatura-a'), (%L::uuid, 'rls-assinatura-b'), (%L::uuid, 'rls-assinatura-s')) t(id, slug)
           on t.id = s.tenant_id$q$,
    (select tenant_a from ids), (select tenant_b from ids), (select tenant_s from ids)))
$$;

-- 1. plans: a vitrine ---------------------------------------------------------

select pg_temp.rec('1.0', 'CONTROLE (postgres): o plano retirado da fixture existe', '1',
  (select count(*)::text from public.plans where key = 'rls136_retirado'));

select pg_temp.rec('1.1', 'anon le os tres planos a venda', '3',
  pg_temp.valor_anon($q$select count(*)::text from public.plans where key in ('essencial','profissional','escritorio')$q$));

select pg_temp.rec('1.2', 'anon NAO ve plano retirado (vitrine so mostra active)', '0',
  pg_temp.valor_anon($q$select count(*)::text from public.plans where key = 'rls136_retirado'$q$));

select pg_temp.rec('1.3', 'logado ve plano retirado (assinatura antiga aponta para ele)', '1',
  pg_temp.valor_como((select user_bruno from ids), (select tenant_a from ids),
    $q$select count(*)::text from public.plans where key = 'rls136_retirado'$q$));

select pg_temp.rec('1.4', 'logado sem vinculo le os tres planos a venda', '3',
  pg_temp.valor_como((select user_nina from ids), null,
    $q$select count(*)::text from public.plans where key in ('essencial','profissional','escritorio')$q$));

select pg_temp.rec('1.5', 'anon nao le tenant_subscriptions', 'ERR:GRANT',
  pg_temp.valor_anon($q$select count(*)::text from public.tenant_subscriptions$q$));

select pg_temp.rec('1.6', 'anon nao le subscription_intents', 'ERR:GRANT',
  pg_temp.valor_anon($q$select count(*)::text from public.subscription_intents$q$));

select pg_temp.rec('1.7', 'anon nao le stripe_webhook_events', 'ERR:GRANT',
  pg_temp.valor_anon($q$select count(*)::text from public.stripe_webhook_events$q$));

-- 2. tenant_subscriptions: so o Diretor, so a do proprio escritorio ------------

select pg_temp.rec('2.0', 'CONTROLE (postgres): as tres assinaturas da fixture existem',
  'rls-assinatura-a,rls-assinatura-b,rls-assinatura-s',
  (select string_agg(t.slug, ',' order by t.slug) from public.tenant_subscriptions s
     join public.tenants t on t.id = s.tenant_id
    where s.tenant_id in ((select tenant_a from ids), (select tenant_b from ids), (select tenant_s from ids))));

select pg_temp.rec('2.1', 'Diretora de A le a assinatura de A, e so ela', 'rls-assinatura-a',
  pg_temp.ve_assinaturas((select user_dalva from ids), (select tenant_a from ids)));

select pg_temp.rec('2.2', 'Diretora de B le a assinatura de B, e so ela', 'rls-assinatura-b',
  pg_temp.ve_assinaturas((select user_bia from ids), (select tenant_b from ids)));

select pg_temp.rec('2.3', 'Arquiteto de A nao le nem a assinatura de A', '-',
  pg_temp.ve_assinaturas((select user_bruno from ids), (select tenant_a from ids)));

select pg_temp.rec('2.4', 'Diretora de A com claim forjado de B nao le a de B (nem a de A)', '-',
  pg_temp.ve_assinaturas((select user_dalva from ids), (select tenant_b from ids)));

select pg_temp.rec('2.5', 'Diretora de A sem tenant_id no token nao le nada', '-',
  pg_temp.ve_assinaturas((select user_dalva from ids), null));

select pg_temp.rec('2.6', 'admin da plataforma nao le assinatura de escritorio', '-',
  pg_temp.ve_assinaturas((select user_ivo from ids), null));

select pg_temp.rec('2.7', 'Diretora de A le a coluna de Stripe da propria assinatura (a tela precisa)', 'cus_136AAA',
  pg_temp.valor_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$select stripe_customer_id from public.tenant_subscriptions where tenant_id = %L$q$, (select tenant_a from ids))));

-- 3. Ninguem fora do service_role escreve -------------------------------------

select pg_temp.rec('3.1', 'Diretora nao cria plano', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$insert into public.plans (key, name, max_users, stripe_lookup_key_monthly, stripe_lookup_key_yearly, display_order)
       values ('rls136_novo', 'Novo', null, 'hausone_rls136_novo_mensal', 'hausone_rls136_novo_anual', 9137)$q$));

select pg_temp.rec('3.2', 'Diretora nao tira o limite do proprio plano', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$update public.plans set max_users = null where key = 'essencial'$q$));

select pg_temp.rec('3.3', 'Diretora nao apaga plano', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$delete from public.plans where key = 'rls136_retirado'$q$));

select pg_temp.rec('3.4', 'Diretora nao cria assinatura (cortesia para si)', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$insert into public.tenant_subscriptions (tenant_id, status) values (%L, 'courtesy')$q$, (select tenant_s from ids))));

select pg_temp.rec('3.5', 'Diretora nao troca o proprio plano para o sem limite', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$update public.tenant_subscriptions set plan_key = 'escritorio' where tenant_id = %L$q$, (select tenant_a from ids))));

select pg_temp.rec('3.6', 'Diretora de S (com claim) nao se reativa: status active', 'ERR:GRANT',
  pg_temp.exec_como((select user_sara from ids), (select tenant_s from ids),
    format($q$update public.tenant_subscriptions set status = 'active', past_due_since = null where tenant_id = %L$q$, (select tenant_s from ids))));

select pg_temp.rec('3.7', 'Diretora nao apaga a propria assinatura (sem linha = sem limite)', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$delete from public.tenant_subscriptions where tenant_id = %L$q$, (select tenant_a from ids))));

select pg_temp.rec('3.8', 'Diretora nao cria formulario de assinatura', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$insert into public.subscription_intents (office_name, contact_name, email, plan_key, billing_interval, terms_version, terms_accepted_at)
       values ('X', 'Y', 'x@example.test', 'essencial', 'month', 'v1', now())$q$));

select pg_temp.rec('3.9', 'admin da plataforma nao altera formulario', 'ERR:GRANT',
  pg_temp.exec_como((select user_ivo from ids), null,
    format($q$update public.subscription_intents set status = 'expired' where id = %L$q$, (select int_pending from ids))));

select pg_temp.rec('3.10', 'admin da plataforma nao apaga formulario', 'ERR:GRANT',
  pg_temp.exec_como((select user_ivo from ids), null,
    format($q$delete from public.subscription_intents where id = %L$q$, (select int_pending from ids))));

select pg_temp.rec('3.11', 'admin da plataforma nao altera assinatura', 'ERR:GRANT',
  pg_temp.exec_como((select user_ivo from ids), null,
    format($q$update public.tenant_subscriptions set status = 'active' where tenant_id = %L$q$, (select tenant_s from ids))));

select pg_temp.rec('3.12', 'Diretora nao grava evento do Stripe (forjar "ja visto")', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$insert into public.stripe_webhook_events (id, type) values ('evt_136FORJADO', 'invoice.paid')$q$));

select pg_temp.rec('3.13', 'Diretora nao altera evento do Stripe', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$update public.stripe_webhook_events set result = 'failed', error = 'x' where id = 'evt_136AAA0001'$q$));

select pg_temp.rec('3.14', 'Diretora nao apaga evento do Stripe (forcar reprocessamento)', 'ERR:GRANT',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    $q$delete from public.stripe_webhook_events where id = 'evt_136AAA0001'$q$));

select pg_temp.rec('3.15', 'anon nao cria formulario direto (so pela edge function)', 'ERR:GRANT',
  pg_temp.como_anon(
    $q$insert into public.subscription_intents (office_name, contact_name, email, plan_key, billing_interval, terms_version, terms_accepted_at)
       values ('X', 'Y', 'x@example.test', 'essencial', 'month', 'v1', now())$q$));

select pg_temp.rec('3.16', 'anon nao cria assinatura', 'ERR:GRANT',
  pg_temp.como_anon(format($q$insert into public.tenant_subscriptions (tenant_id, status) values (%L, 'courtesy')$q$, (select tenant_s from ids))));

select pg_temp.rec('3.17', 'anon nao altera plano', 'ERR:GRANT',
  pg_temp.como_anon($q$update public.plans set active = true where key = 'rls136_retirado'$q$));

select pg_temp.rec('3.18', 'anon nao grava evento do Stripe', 'ERR:GRANT',
  pg_temp.como_anon($q$insert into public.stripe_webhook_events (id, type) values ('evt_136ANON', 'invoice.paid')$q$));

select pg_temp.rec('3.19', 'CONTROLE: depois das tentativas, nada mudou (plano, assinaturas, formularios, evento)',
  '5|essencial:active|essencial:past_due|pending,converted|processed|1',
  (select max_users::text from public.plans where key = 'essencial') || '|' ||
  (select plan_key || ':' || status from public.tenant_subscriptions where tenant_id = (select tenant_a from ids)) || '|' ||
  (select plan_key || ':' || status from public.tenant_subscriptions where tenant_id = (select tenant_s from ids)) || '|' ||
  (select string_agg(status::text, ',' order by id) from public.subscription_intents
    where id in ((select int_pending from ids), (select int_converted from ids))) || '|' ||
  (select result from public.stripe_webhook_events where id = 'evt_136AAA0001') || '|' ||
  (select count(*)::text from public.plans where key = 'rls136_retirado'));

-- 4. subscription_intents: so a equipe do produto -----------------------------

select pg_temp.rec('4.1', 'admin da plataforma le os dois formularios da fixture', '2',
  pg_temp.valor_como((select user_ivo from ids), null, format(
    $q$select count(*)::text from public.subscription_intents where id in (%L,%L)$q$,
    (select int_pending from ids), (select int_converted from ids))));

select pg_temp.rec('4.2', 'Diretora de A nao le formulario, nem o que virou o escritorio dela', '0',
  pg_temp.valor_como((select user_dalva from ids), (select tenant_a from ids), format(
    $q$select count(*)::text from public.subscription_intents where id in (%L,%L)$q$,
    (select int_pending from ids), (select int_converted from ids))));

select pg_temp.rec('4.3', 'Arquiteto de A nao le formulario', '0',
  pg_temp.valor_como((select user_bruno from ids), (select tenant_a from ids), format(
    $q$select count(*)::text from public.subscription_intents where id in (%L,%L)$q$,
    (select int_pending from ids), (select int_converted from ids))));

select pg_temp.rec('4.4', 'logado sem vinculo nao le formulario', '0',
  pg_temp.valor_como((select user_nina from ids), null, format(
    $q$select count(*)::text from public.subscription_intents where id in (%L,%L)$q$,
    (select int_pending from ids), (select int_converted from ids))));

select pg_temp.rec('4.5', 'admin da plataforma nao le stripe_webhook_events', 'ERR:GRANT',
  pg_temp.valor_como((select user_ivo from ids), null,
    $q$select count(*)::text from public.stripe_webhook_events$q$));

select pg_temp.rec('4.6', 'Diretora nao le stripe_webhook_events', 'ERR:GRANT',
  pg_temp.valor_como((select user_dalva from ids), (select tenant_a from ids),
    $q$select count(*)::text from public.stripe_webhook_events$q$));

-- 5. Escritorio suspenso: o token do hook, e o que ele le ---------------------

create temp table tok on commit drop as select
  pg_temp.token_do_hook((select user_sara from ids), (select tenant_s from ids)) as sara,
  pg_temp.token_do_hook((select user_sergio from ids), (select tenant_s from ids)) as sergio,
  pg_temp.token_do_hook((select user_dalva from ids), (select tenant_a from ids)) as dalva,
  pg_temp.token_do_hook((select user_nina from ids), (select tenant_a from ids)) as nina;

/* Conta, com o token dado, as linhas da fixture de S nas cinco tabelas. */
create or replace function pg_temp.le_negocio_s(p_claims jsonb)
returns text language sql as $$
  select pg_temp.valor_claims(p_claims, format(
    $q$select (select count(*) from public.clients where id = %L)::text || '|' ||
              (select count(*) from public.projects where id = %L)::text || '|' ||
              (select count(*) from public.collaborators where tenant_id = %L)::text || '|' ||
              (select count(*) from public.tenants where id = %L)::text || '|' ||
              (select count(*) from public.tenant_subscriptions where tenant_id = %L)::text$q$,
    (select cli_s from ids), (select prj_s from ids), (select tenant_s from ids),
    (select tenant_s from ids), (select tenant_s from ids)))
$$;

create or replace function pg_temp.meu_acesso(p_claims jsonb)
returns text language sql as $$
  select pg_temp.valor_claims(p_claims,
    $q$select coalesce(string_agg(
         tenant_name || ':' || access || ':' || coalesce(reason, '-') || ':' ||
         (grace_until is not null)::text || ':' || is_director::text, ';'), '<nenhuma>')
       from public.my_tenant_access()$q$)
$$;

select pg_temp.rec('5.0', 'CONTROLE (postgres): S tem cliente, projeto, 2 colaboradores, tenant e assinatura', '1|1|2|1|1',
  (select count(*) from public.clients where id = (select cli_s from ids))::text || '|' ||
  (select count(*) from public.projects where id = (select prj_s from ids))::text || '|' ||
  (select count(*) from public.collaborators where tenant_id = (select tenant_s from ids))::text || '|' ||
  (select count(*) from public.tenants where id = (select tenant_s from ids))::text || '|' ||
  (select count(*) from public.tenant_subscriptions where tenant_id = (select tenant_s from ids))::text);

select pg_temp.rec('5.1', 'estado de S e suspended (past_due ha 8 dias)', 'suspended',
  public.tenant_access_state((select tenant_s from ids)));

select pg_temp.rec('5.2', 'hook: token da Diretora de S SEM tenant_id (o velho foi removido)', '<ausente>',
  coalesce((select sara -> 'app_metadata' ->> 'tenant_id' from tok), '<ausente>'));

select pg_temp.rec('5.3', 'hook: token da Diretora de S SEM tenant_role', '<ausente>',
  coalesce((select sara -> 'app_metadata' ->> 'tenant_role' from tok), '<ausente>'));

select pg_temp.rec('5.4', 'hook: token da Diretora de S com tenant_access = suspended', 'suspended',
  (select sara -> 'app_metadata' ->> 'tenant_access' from tok));

select pg_temp.rec('5.5', 'hook: o resto do app_metadata sobrevive (provider)', 'email',
  (select sara -> 'app_metadata' ->> 'provider' from tok));

select pg_temp.rec('5.6', 'Diretora suspensa le zero em clients|projects|collaborators|tenants|tenant_subscriptions', '0|0|0|0|0',
  pg_temp.le_negocio_s((select sara from tok)));

select pg_temp.rec('5.7', 'Arquiteto suspenso le zero nas mesmas cinco', '0|0|0|0|0',
  pg_temp.le_negocio_s((select sergio from tok)));

select pg_temp.rec('5.8', 'my_tenant_access da Diretora suspensa: o escritorio DELA, motivo, prazo, e Diretora',
  'RLS Assinatura S:suspended:payment:true:true',
  pg_temp.meu_acesso((select sara from tok)));

select pg_temp.rec('5.9', 'my_tenant_access do Arquiteto suspenso: mesmo escritorio, nao e Diretor',
  'RLS Assinatura S:suspended:payment:true:false',
  pg_temp.meu_acesso((select sergio from tok)));

select pg_temp.rec('5.10', 'my_tenant_access da Diretora de A: so A, ok, sem motivo nem prazo',
  'RLS Assinatura A:ok:-:false:true',
  pg_temp.meu_acesso((select dalva from tok)));

select pg_temp.rec('5.11', 'my_tenant_access ignora o claim: Diretora de A com tenant_id de S forjado continua vendo A',
  'RLS Assinatura A:ok:-:false:true',
  pg_temp.meu_acesso(pg_temp.claims((select user_dalva from ids), (select tenant_s from ids))));

select pg_temp.rec('5.12', 'my_tenant_access de quem nao tem vinculo: zero linha', '<nenhuma>',
  pg_temp.meu_acesso((select nina from tok)));

select pg_temp.rec('5.13', 'hook de quem nao tem vinculo: tenant_id velho removido, sem tenant_access', '<ausente>|<ausente>',
  coalesce((select nina -> 'app_metadata' ->> 'tenant_id' from tok), '<ausente>') || '|' ||
  coalesce((select nina -> 'app_metadata' ->> 'tenant_access' from tok), '<ausente>'));

select pg_temp.rec('5.14', 'anon nao executa my_tenant_access', 'ERR:GRANT',
  pg_temp.valor_anon($q$select count(*)::text from public.my_tenant_access()$q$));

select pg_temp.rec('5.15', 'logado nao executa tenant_access_state (oraculo sobre escritorio alheio)', 'ERR:GRANT',
  pg_temp.valor_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$select public.tenant_access_state(%L)$q$, (select tenant_b from ids))));

/* CONTROLE da secao: o mesmo escritorio, com a falha ha 1 dia (grace), recebe o
   tenant_id de volta e le. Sem isto, 5.6 passaria com uma RLS que negasse tudo
   para todo mundo. */
update public.tenant_subscriptions set past_due_since = now() - interval '1 day'
 where tenant_id = (select tenant_s from ids);

select pg_temp.rec('5.16', 'CONTROLE: em grace, o hook devolve tenant_id de S e tenant_access = grace',
  (select tenant_s::text from ids) || '|grace',
  (select (t -> 'app_metadata' ->> 'tenant_id') || '|' || (t -> 'app_metadata' ->> 'tenant_access')
     from (select pg_temp.token_do_hook((select user_sara from ids), (select tenant_s from ids)) t) x));

select pg_temp.rec('5.17', 'CONTROLE: Diretora de S em grace le as cinco (inclusive a assinatura)', '1|1|2|1|1',
  pg_temp.le_negocio_s(pg_temp.token_do_hook((select user_sara from ids), (select tenant_s from ids))));

select pg_temp.rec('5.18', 'CONTROLE: Arquiteto de S em grace le o negocio e NAO a assinatura', '1|1|2|1|0',
  pg_temp.le_negocio_s(pg_temp.token_do_hook((select user_sergio from ids), (select tenant_s from ids))));

/* INCOMPLETE TEM PRAZO (0138): grace ate 48h depois de updated_at. Se o
   incomplete_expired do Stripe se perder, o escritorio nao fica em grace para
   sempre. A linha de S e trocada por uma incomplete com os carimbos dados e
   tudo se desfaz no fim (RL001): o gatilho set_updated_at reescreveria
   updated_at num UPDATE, entao a idade so se planta por INSERT. Devolve o
   estado e o tenant_access que o hook poria no token. */
create or replace function pg_temp.incomplete_com(p_created interval, p_updated interval)
returns text language plpgsql as $$
declare v_out text; msg text;
begin
  begin
    delete from public.tenant_subscriptions where tenant_id = (select tenant_s from ids);
    insert into public.tenant_subscriptions
      (tenant_id, plan_key, status, billing_interval, stripe_customer_id, stripe_subscription_id, created_at, updated_at)
    values ((select tenant_s from ids), 'essencial', 'incomplete', 'month', 'cus_136SSS', 'sub_136SSS',
            now() - p_created, now() - p_updated);
    raise exception using errcode = 'RL001', message =
      public.tenant_access_state((select tenant_s from ids)) || '|' ||
      coalesce(pg_temp.token_do_hook((select user_sara from ids), (select tenant_s from ids))
                 -> 'app_metadata' ->> 'tenant_access', '<ausente>');
  exception
    when sqlstate 'RL001' then
      get stacked diagnostics msg = message_text;
      v_out := msg;
  end;
  return v_out;
end; $$;

select pg_temp.rec('5.19', 'incomplete ha 1h: grace, e o hook diz grace', 'grace|grace',
  pg_temp.incomplete_com(interval '1 hour', interval '1 hour'));

select pg_temp.rec('5.20', 'incomplete ha 47h: ainda grace (o Stripe expira em ~23h; folga do webhook)', 'grace|grace',
  pg_temp.incomplete_com(interval '47 hours', interval '47 hours'));

select pg_temp.rec('5.21', 'incomplete ha 49h (incomplete_expired perdido): suspended, e o hook tira o acesso', 'suspended|suspended',
  pg_temp.incomplete_com(interval '49 hours', interval '49 hours'));

/* O relogio e updated_at: quem cancelou e assina de novo reusa a linha, com
   created_at antigo. A assinatura nova nao pode nascer suspensa. */
select pg_temp.rec('5.22', 'linha antiga (created_at 200 dias) que acabou de virar incomplete: grace', 'grace|grace',
  pg_temp.incomplete_com(interval '200 days', interval '1 hour'));

select pg_temp.rec('5.23', 'CONTROLE: a troca se desfez, S continua past_due em grace', 'past_due|grace',
  (select status::text from public.tenant_subscriptions where tenant_id = (select tenant_s from ids))
  || '|' || public.tenant_access_state((select tenant_s from ids)));

-- 6. Limite de usuarios: o trigger nao e contornado ---------------------------

select pg_temp.rec('6.0', 'CONTROLE (postgres): A tem 5 ativos e teto 5', '5|5',
  (select count(*)::text from public.collaborators where tenant_id = (select tenant_a from ids) and status = 'active')
  || '|' || (select max_users::text from public.plans where key = 'essencial'));

select pg_temp.rec('6.1', 'Diretora nao traz Elza de Ferias para Ativo acima do teto', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$update public.collaborators set status = 'active' where id = %L$q$, (select col_elza from ids))));

select pg_temp.rec('6.2', 'Diretora nao cadastra novo membro ativo acima do teto', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$insert into public.collaborators (id, tenant_id, name, role, email, status)
              values (%L, %L, 'Sexto', 'architect', 'rls-assin-a7@example.test', 'active')$q$,
      (select col_a7 from ids), (select tenant_a from ids))));

select pg_temp.rec('6.3', 'CONTROLE: Diretora cadastra membro em Ferias (nao conta)', 'OK:1',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$insert into public.collaborators (id, tenant_id, name, role, email, status)
              values (%L, %L, 'Sexto', 'architect', 'rls-assin-a7@example.test', 'on_leave')$q$,
      (select col_a7 from ids), (select tenant_a from ids))));

select pg_temp.rec('6.4', 'Diretora nao contorna em dois passos (Ferias -> Ativo)', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$update public.collaborators set status = 'active' where id = %L$q$, (select col_a7 from ids))));

select pg_temp.rec('6.5', 'service_role tambem nao passa do teto (plano e plano)', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_service(format($q$update public.collaborators set status = 'active' where id = %L$q$, (select col_elza from ids))));

select pg_temp.rec('6.6', 'aprovacao de acesso (approve_access_request, via edge function) nao passa do teto', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_service(format(
    $q$select public.approve_access_request(%L::uuid, %L::uuid, 'Pedido de Acesso', 'architect'::public.collaborator_role, null, null, null)$q$,
    (select req_a from ids), (select user_dalva from ids))));

select pg_temp.rec('6.7', 'CONTROLE: depois das tentativas, A continua com 5 ativos e o pedido pendente', '5|pending',
  (select count(*)::text from public.collaborators where tenant_id = (select tenant_a from ids) and status = 'active')
  || '|' || (select status::text from public.access_requests where id = (select req_a from ids)));

/* Uma vaga aberta (4 de 5). Daqui em diante a pergunta e se o trigger enxerga
   as linhas que o MESMO comando ja ativou: um UPDATE que leva duas pessoas a
   active de uma vez nao pode caber numa vaga so. */
update public.collaborators set status = 'on_leave' where id = (select col_a5 from ids);

select pg_temp.rec('6.8', 'Diretora nao ativa DUAS pessoas num UPDATE so com uma vaga (o trigger ve a linha anterior do mesmo comando)', 'ERR:P0001:seat_limit_reached',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$update public.collaborators set status = 'active' where id in (%L, %L)$q$,
      (select col_elza from ids), (select col_a7 from ids))));

select pg_temp.rec('6.9', 'CONTROLE: o UPDATE duplo recusado nao deixou ninguem ativado pela metade', '4',
  (select count(*)::text from public.collaborators where tenant_id = (select tenant_a from ids) and status = 'active'));

select pg_temp.rec('6.10', 'CONTROLE: com uma vaga aberta, a volta de Ferias de UMA pessoa passa', 'OK:1',
  pg_temp.exec_como((select user_dalva from ids), (select tenant_a from ids),
    format($q$update public.collaborators set status = 'active' where id = %L$q$, (select col_elza from ids))));

select pg_temp.rec('6.11', 'CONTROLE: Diretora de B (Profissional, 1 de 15) cadastra ativo', 'OK:1',
  pg_temp.exec_como((select user_bia from ids), (select tenant_b from ids),
    $q$insert into public.collaborators (tenant_id, name, role, email, status)
       values ('a1360000-0000-4000-8000-00000000000b', 'Novo B', 'architect', 'rls-assin-b2@example.test', 'active')$q$));

-- 7. Catalogo -----------------------------------------------------------------

select pg_temp.rec('7.1', 'exatamente quatro policies nas quatro tabelas, todas SELECT e comentadas',
  'plans:SELECT:anon:c,plans:SELECT:authenticated:c,subscription_intents:SELECT:authenticated:c,tenant_subscriptions:SELECT:authenticated:c',
  (select string_agg(p.tablename || ':' || p.cmd || ':' || array_to_string(p.roles, '+') || ':' ||
            case when obj_description(pol.oid, 'pg_policy') is not null then 'c' else '-' end,
          ',' order by p.tablename, array_to_string(p.roles, '+'))
     from pg_policies p
     join pg_policy pol on pol.polname = p.policyname and pol.polrelid = ('public.' || p.tablename)::regclass
    where p.schemaname = 'public'
      and p.tablename in ('plans','tenant_subscriptions','subscription_intents','stripe_webhook_events')));

select pg_temp.rec('7.2', 'grant de tabela para anon/authenticated: so SELECT, e nada em stripe_webhook_events',
  'plans:anon:SELECT,plans:authenticated:SELECT,subscription_intents:authenticated:SELECT,tenant_subscriptions:authenticated:SELECT',
  (select string_agg(table_name || ':' || grantee || ':' || privilege_type, ',' order by table_name, grantee, privilege_type)
     from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon','authenticated')
      and table_name in ('plans','tenant_subscriptions','subscription_intents','stripe_webhook_events')));

select pg_temp.rec('7.3', 'nenhum grant de COLUNA de escrita para anon/authenticated nas quatro', '0',
  (select count(*)::text from information_schema.column_privileges
    where table_schema = 'public' and grantee in ('anon','authenticated')
      and privilege_type <> 'SELECT'
      and table_name in ('plans','tenant_subscriptions','subscription_intents','stripe_webhook_events')));

select pg_temp.rec('7.4', 'RLS ligada nas quatro', 'true,true,true,true',
  (select string_agg(relrowsecurity::text, ',' order by relname) from pg_class
    where oid in ('public.plans'::regclass, 'public.tenant_subscriptions'::regclass,
                  'public.subscription_intents'::regclass, 'public.stripe_webhook_events'::regclass)));

select pg_temp.rec('7.5', 'EXECUTE: my_tenant_access(anon,auth) | tenant_access_state(anon,auth) | hook(auth) | seat_limit(auth)',
  'false,true|false,false|false|false',
  has_function_privilege('anon', 'public.my_tenant_access()', 'execute')::text || ',' ||
  has_function_privilege('authenticated', 'public.my_tenant_access()', 'execute')::text || '|' ||
  has_function_privilege('anon', 'public.tenant_access_state(uuid)', 'execute')::text || ',' ||
  has_function_privilege('authenticated', 'public.tenant_access_state(uuid)', 'execute')::text || '|' ||
  has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute')::text || '|' ||
  has_function_privilege('authenticated', 'public.enforce_collaborator_seat_limit()', 'execute')::text);

select pg_temp.rec('7.6', 'supabase_auth_admin executa o hook (senao ninguem loga)', 'true',
  has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute')::text);

-- 8. service_role continua trabalhando ----------------------------------------

select pg_temp.rec('8.1', 'CONTROLE: service_role le as tres assinaturas (bypass, por desenho)', '3',
  pg_temp.valor_service(format($q$select count(*)::text from public.tenant_subscriptions where tenant_id in (%L,%L,%L)$q$,
    (select tenant_a from ids), (select tenant_b from ids), (select tenant_s from ids))));

select pg_temp.rec('8.2', 'CONTROLE: service_role grava evento do Stripe', 'OK:1',
  pg_temp.exec_service($q$insert into public.stripe_webhook_events (id, type) values ('evt_136SVC0001', 'invoice.paid')$q$));

select pg_temp.rec('8.3', 'CONTROLE: service_role atualiza a assinatura (regularizacao pelo webhook)', 'OK:1',
  pg_temp.exec_service(format($q$update public.tenant_subscriptions set status = 'active', past_due_since = null where tenant_id = %L$q$,
    (select tenant_s from ids))));

select pg_temp.rec('8.4', 'CONTROLE: service_role cria formulario (edge function da LP)', 'OK:1',
  pg_temp.exec_service($q$insert into public.subscription_intents (office_name, contact_name, email, plan_key, billing_interval, terms_version, terms_accepted_at)
       values ('X', 'Y', 'rls-assin-svc@example.test', 'essencial', 'month', 'v1', now())$q$));

select pg_temp.rec('8.5', 'CONTROLE: service_role le eventos do Stripe', '1',
  pg_temp.valor_service($q$select count(*)::text from public.stripe_webhook_events where id = 'evt_136AAA0001'$q$));

select case when observed = expected then 'PASS' else 'FAIL' end as status,
       caso, descricao, expected, observed
from res order by seq;

rollback;
