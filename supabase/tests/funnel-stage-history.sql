-- Teste de schema da migration 0141 - negotiation_stage_history e o gatilho que
-- a escreve.
--
-- ESCOPO, E O QUE FICA DE FORA DE PROPOSITO
--   Aqui fica o que e proprio da tabela: o que o gatilho registra e o que ele
--   NAO registra, o autor resolvido so no tenant certo, a cascata, o backfill e
--   as duas consultas que o Painel Comercial vai fazer (estado do funil na data
--   D e conversao etapa a etapa), rodadas sobre uma trajetoria conhecida.
--   RLS, GRANT e isolamento entre escritorios NAO estao aqui: sao da migration
--   0142 e de supabase/tests/funnel-stage-history-rls.sql (fora de
--   pattern-invariants.sql porque a escrita e fechada para authenticated).
--
-- COMO RODAR
--   npm run test:schema:funnel-history
--
-- RESIDUO
--   Nenhum: uma transacao terminada em ROLLBACK, fixtures em tenants proprios
--   (slug funnel-history-test-*). O unico caso que olha dado real (5.1) nao
--   depende de contagem absoluta.

begin;

-- Instrumentacao --------------------------------------------------------------

create temp table res (
  seq serial primary key, caso text, descricao text, expected text, observed text
) on commit drop;

create or replace function pg_temp.try(p_sql text)
returns text language plpgsql as $$
declare v_rows bigint; v_state text;
begin
  begin
    execute p_sql;
    get diagnostics v_rows = row_count;
    return 'OK:' || v_rows;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    return 'ERR:' || v_state;
  end;
end;
$$;

create or replace function pg_temp.chk(p_caso text, p_desc text, p_expected text, p_sql text)
returns void language plpgsql as $$
begin
  insert into res (caso, descricao, expected, observed)
  values (p_caso, p_desc, p_expected, pg_temp.try(p_sql));
end;
$$;

create or replace function pg_temp.val(p_caso text, p_desc text, p_expected text, p_sql text)
returns void language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v = returned_sqlstate;
    v := 'ERR:' || v;
  end;
  insert into res (caso, descricao, expected, observed)
  values (p_caso, p_desc, p_expected, coalesce(v, '<null>'));
end;
$$;

-- Fixtures --------------------------------------------------------------------

create temp table ids on commit drop as select
  'f5111111-1111-4111-8111-111111111111'::uuid as tenant_a,
  'f5222222-2222-4222-8222-222222222222'::uuid as tenant_b,
  'f5100000-0000-4000-8000-0000000000a1'::uuid as user_a,
  'f5200000-0000-4000-8000-0000000000b1'::uuid as user_b,
  'f5110000-0000-4000-8000-000000000001'::uuid as owner_a,
  'f5220000-0000-4000-8000-000000000001'::uuid as owner_b,
  'f5120000-0000-4000-8000-000000000001'::uuid as neg_a,
  'f5120000-0000-4000-8000-000000000002'::uuid as neg_cascade,
  'f5120000-0000-4000-8000-000000000003'::uuid as neg_auth;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at) values
  ((select user_a from ids), '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'funnel-history-a@example.test', now(), now()),
  ((select user_b from ids), '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'funnel-history-b@example.test', now(), now());

insert into public.tenants (id, name, slug) values
  ((select tenant_a from ids), 'Funnel History Test A', 'funnel-history-test-a'),
  ((select tenant_b from ids), 'Funnel History Test B', 'funnel-history-test-b');

insert into public.collaborators (id, tenant_id, user_id, name, role, email, status) values
  ((select owner_a from ids), (select tenant_a from ids), (select user_a from ids),
   'Comercial A', 'architect', 'funnel-history-a@example.test', 'active'),
  ((select owner_b from ids), (select tenant_b from ids), (select user_b from ids),
   'Comercial B', 'architect', 'funnel-history-b@example.test', 'active');

insert into public.negotiations (id, tenant_id, name, commercial_owner_id, estimated_value) values
  ((select neg_a from ids), (select tenant_a from ids), 'Residencia Jardim Goias',
   (select owner_a from ids), 300000),
  ((select neg_cascade from ids), (select tenant_a from ids), 'Reforma Setor Oeste',
   (select owner_a from ids), null);

-- 1. O que o gatilho registra ----------------------------------------------------

select pg_temp.val('1.1', 'INSERT de negociacao gera UM evento, sem anterior, ativa em lead_received',
  '1|<null>|<null>|active|lead_received|300000.00|f', format($q$
  select concat_ws('|', (select count(*) from public.negotiation_stage_history where negotiation_id = %1$L),
           coalesce(previous_status::text, '<null>'), coalesce(previous_funnel_stage::text, '<null>'),
           status, funnel_stage, estimated_value, is_backfill)
  from public.negotiation_stage_history where negotiation_id = %1$L
$q$, (select neg_a from ids)));

select pg_temp.val('1.2', 'sem sessao (postgres/service_role) o evento fica sem autor', '<null>', format($q$
  select changed_by_id::text from public.negotiation_stage_history where negotiation_id = %L
$q$, (select neg_a from ids)));

select pg_temp.chk('1.3', 'CONTROLE: mudar so o nome passa', 'OK:1', format($q$
  update public.negotiations set name = 'Residencia Jardim Goias II' where id = %L
$q$, (select neg_a from ids)));

select pg_temp.val('1.4', 'mudar so o nome NAO gera evento', '1', format($q$
  select count(*)::text from public.negotiation_stage_history where negotiation_id = %L
$q$, (select neg_a from ids)));

-- O formulario manda a linha inteira: a coluna esta no SET, o valor e o mesmo.
select pg_temp.chk('1.5', 'CONTROLE: regravar etapa, status e valor iguais passa', 'OK:1', format($q$
  update public.negotiations
  set funnel_stage = funnel_stage, status = status, estimated_value = estimated_value,
      expected_close_date = expected_close_date
  where id = %L
$q$, (select neg_a from ids)));

select pg_temp.val('1.6', 'regravar os mesmos valores NAO gera evento', '1', format($q$
  select count(*)::text from public.negotiation_stage_history where negotiation_id = %L
$q$, (select neg_a from ids)));

select pg_temp.chk('1.7', 'CONTROLE: arrastar no kanban (UPDATE de funnel_stage) passa', 'OK:1', format($q$
  update public.negotiations set funnel_stage = 'proposal_sent' where id = %L
$q$, (select neg_a from ids)));

select pg_temp.val('1.8', 'mudanca de etapa grava anterior e nova', 'lead_received>proposal_sent|active>active', format($q$
  select previous_funnel_stage || '>' || funnel_stage || '|' || previous_status || '>' || status
  from public.negotiation_stage_history where negotiation_id = %L
  order by changed_at desc limit 1
$q$, (select neg_a from ids)));

select pg_temp.chk('1.9', 'CONTROLE: revisar valor e previsao passa', 'OK:1', format($q$
  update public.negotiations
  set estimated_value = 180000, expected_close_date = date '2026-01-15'
  where id = %L
$q$, (select neg_a from ids)));

select pg_temp.val('1.10', 'mudanca de valor/previsao gera evento com o snapshot novo', '180000.00|2026-01-15|proposal_sent>proposal_sent', format($q$
  select estimated_value || '|' || expected_close_date || '|' || previous_funnel_stage || '>' || funnel_stage
  from public.negotiation_stage_history where negotiation_id = %L
  order by changed_at desc limit 1
$q$, (select neg_a from ids)));

select pg_temp.chk('1.11', 'CONTROLE: marcar como ganha passa', 'OK:1', format($q$
  update public.negotiations set status = 'won', closed_at = current_date where id = %L
$q$, (select neg_a from ids)));

select pg_temp.val('1.12', 'ganho e evento, com status anterior ativo', 'active>won|4', format($q$
  select previous_status || '>' || status || '|'
         || (select count(*) from public.negotiation_stage_history where negotiation_id = %1$L)
  from public.negotiation_stage_history where negotiation_id = %1$L
  order by changed_at desc limit 1
$q$, (select neg_a from ids)));

-- 2. Autor do evento ---------------------------------------------------------------
--
-- Como postgres com o claim montado a mao, como o PostgREST faria: o que esta
-- sob teste e a resolucao do autor dentro do gatilho, nao a policy.

select set_config('request.jwt.claims', json_build_object(
  'sub', (select user_a from ids), 'role', 'authenticated',
  'app_metadata', json_build_object('tenant_id', (select tenant_a from ids)))::text, true);

insert into public.negotiations (id, tenant_id, name, commercial_owner_id)
values ((select neg_auth from ids), (select tenant_a from ids), 'Casa Alphaville', (select owner_a from ids));

select pg_temp.val('2.1', 'sessao do proprio escritorio: autor e o colaborador logado', 'true', format($q$
  select (changed_by_id = %L)::text from public.negotiation_stage_history where negotiation_id = %L
$q$, (select owner_a from ids), (select neg_auth from ids)));

select set_config('request.jwt.claims', json_build_object(
  'sub', (select user_b from ids), 'role', 'authenticated',
  'app_metadata', json_build_object('tenant_id', (select tenant_b from ids)))::text, true);

select pg_temp.chk('2.2', 'sessao de OUTRO escritorio mexendo na linha (rotina definer) nao derruba a escrita', 'OK:1', format($q$
  update public.negotiations set funnel_stage = 'qualified' where id = %L
$q$, (select neg_auth from ids)));

select pg_temp.val('2.3', '... e o evento fica sem autor, em vez de apontar colaborador de outro tenant', '<null>', format($q$
  select changed_by_id::text from public.negotiation_stage_history
  where negotiation_id = %L order by changed_at desc limit 1
$q$, (select neg_auth from ids)));

select set_config('request.jwt.claims', '', true);

-- 3. Checks e cascata --------------------------------------------------------------

select pg_temp.chk('3.1', 'linha de backfill com autor e recusada', 'ERR:23514', format($q$
  insert into public.negotiation_stage_history
    (tenant_id, negotiation_id, funnel_stage, status, changed_by_id, is_backfill)
  values (%L, %L, 'qualified', 'active', %L, true)
$q$, (select tenant_a from ids), (select neg_cascade from ids), (select owner_a from ids)));

select pg_temp.chk('3.2', 'evento apontando negociacao de OUTRO escritorio e recusado pela FK composta', 'ERR:23503', format($q$
  insert into public.negotiation_stage_history (tenant_id, negotiation_id, funnel_stage, status)
  values (%L, %L, 'qualified', 'active')
$q$, (select tenant_b from ids), (select neg_cascade from ids)));

select pg_temp.chk('3.3', 'CONTROLE: apagar a negociacao passa', 'OK:1', format($q$
  delete from public.negotiations where id = %L
$q$, (select neg_cascade from ids)));

select pg_temp.val('3.4', 'apagar a negociacao apaga o historico dela', '0', format($q$
  select count(*)::text from public.negotiation_stage_history where negotiation_id = %L
$q$, (select neg_cascade from ids)));

-- 4. As duas consultas do painel, sobre uma trajetoria conhecida -------------------
--
-- Tenant B, sem nenhum evento do gatilho no periodo: o historico e escrito a
-- mao com datas no passado (o gatilho so sabe carimbar "agora"). Cinco
-- negociacoes:
--   n1  lead(jan) -> qualified(fev) -> proposal(mar) -> won(abr)
--   n2  lead(jan) -> qualified(fev) -> lost(mar)
--   n3  lead(jan)                          (parada, previsao vencida em fev)
--   n4  qualified(jan) -> negotiating(mai) (entrou pulando lead)
--   n5  lead(jun)                          (depois da data D = 2026-04-15)

create temp table traj on commit drop as
select * from (values
  ('n1', 1, 'lead_received', 'active', 100000, null::date, '2026-01-10'),
  ('n1', 2, 'qualified',     'active', 100000, null,       '2026-02-10'),
  ('n1', 3, 'proposal_sent', 'active', 120000, null,       '2026-03-10'),
  ('n1', 4, 'proposal_sent', 'won',    120000, null,       '2026-04-10'),
  ('n2', 1, 'lead_received', 'active',  50000, null,       '2026-01-11'),
  ('n2', 2, 'qualified',     'active',  50000, null,       '2026-02-11'),
  ('n2', 3, 'qualified',     'lost',    50000, null,       '2026-03-11'),
  ('n3', 1, 'lead_received', 'active',  80000, '2026-02-01', '2026-01-12'),
  ('n4', 1, 'qualified',     'active', 200000, null,       '2026-01-13'),
  ('n4', 2, 'negotiating',   'active', 200000, null,       '2026-05-13'),
  ('n5', 1, 'lead_received', 'active',  70000, null,       '2026-06-01')
) t(neg, seq, stage, status, value, close_date, at_date);

create temp table traj_ids on commit drop as
select neg, gen_random_uuid() as id from (select distinct neg from traj) d;

insert into public.negotiations (id, tenant_id, name, commercial_owner_id)
select i.id, (select tenant_b from ids), 'Trajetoria ' || i.neg, (select owner_b from ids)
from traj_ids i;

-- O INSERT acima disparou o gatilho com carimbo de agora; fora, para o teste
-- medir so a trajetoria.
delete from public.negotiation_stage_history
where tenant_id = (select tenant_b from ids);

insert into public.negotiation_stage_history
  (tenant_id, negotiation_id, funnel_stage, status, estimated_value, expected_close_date, changed_at)
select (select tenant_b from ids), i.id, t.stage::public.funnel_stage,
       t.status::public.negotiation_status, t.value, t.close_date,
       (t.at_date::date + time '12:00') at time zone 'America/Sao_Paulo'
from traj t join traj_ids i using (neg);

-- Estado do funil na data D. Esta e a consulta de referencia do painel.
select pg_temp.val('4.1', 'estado em D=2026-04-15: ativas | valor | ticket | em risco',
  '2|280000.00|140000.00|1', format($q$
  with estado_em_d as (
    select distinct on (h.negotiation_id)
           h.negotiation_id, h.status, h.estimated_value, h.expected_close_date
    from public.negotiation_stage_history h
    where h.tenant_id = %L
      and h.changed_at <= timestamptz '2026-04-15 23:59:59-03'
    order by h.negotiation_id, h.changed_at desc
  )
  select concat_ws('|',
           count(*),
           sum(estimated_value),
           round(avg(estimated_value), 2),
           count(*) filter (where expected_close_date < date '2026-04-15'))
  from estado_em_d
  where status = 'active'
$q$, (select tenant_b from ids)));

-- Conversao etapa a etapa nos ultimos 12 meses (janela fixa aqui para o teste
-- nao depender do relogio). "Alcancou a etapa N" = max(funnel_stage) >= N, e
-- ganha conta como tendo passado por TODAS as etapas (n1 ganhou de
-- proposal_sent: o kanban permite, e ganhou e o fim do funil).
select pg_temp.val('4.2', 'conversao lead>qual | qual>prop | prop>negoc | negoc>fech',
  '60.0|66.7|100.0|50.0', format($q$
  with coorte as (
    select h.negotiation_id,
           case when bool_or(h.status = 'won')
                then array_length(enum_range(null::public.funnel_stage), 1) + 1
                else max(array_position(enum_range(null::public.funnel_stage), h.funnel_stage))
           end as alcance
    from public.negotiation_stage_history h
    where h.tenant_id = %L
      and h.negotiation_id in (
        select negotiation_id from public.negotiation_stage_history
        where tenant_id = %L
          and changed_at >= timestamptz '2026-12-10' - interval '12 months')
    group by h.negotiation_id
  ),
  etapas as (
    select generate_series(1, array_length(enum_range(null::public.funnel_stage), 1) - 1) as n
  )
  select string_agg(
           coalesce(round(100.0 * count_next / nullif(count_n, 0), 1)::text, '-'),
           '|' order by n)
  from (
    select e.n,
           count(*) filter (where c.alcance >= e.n)     as count_n,
           count(*) filter (where c.alcance >= e.n + 1) as count_next
    from etapas e cross join coorte c
    group by e.n
  ) x
$q$, (select tenant_b from ids), (select tenant_b from ids)));

-- 5. Backfill -----------------------------------------------------------------------

select pg_temp.val('5.1', 'toda negociacao existente tem pelo menos um evento (backfill + gatilho)', '0', $q$
  select count(*)::text from public.negotiations n
  where not exists (select 1 from public.negotiation_stage_history h where h.negotiation_id = n.id)
$q$);

select pg_temp.val('5.2', 'toda encerrada com backfill tem entrada ativa ANTES do encerramento', '0', $q$
  select count(*)::text
  from public.negotiation_stage_history fim
  where fim.is_backfill and fim.status <> 'active'
    and not exists (
      select 1 from public.negotiation_stage_history ini
      where ini.negotiation_id = fim.negotiation_id and ini.is_backfill
        and ini.status = 'active' and ini.changed_at < fim.changed_at)
$q$);

select case when observed = expected then 'PASS' else 'FAIL' end as status,
       caso, descricao, expected, observed
from res order by seq;

rollback;
