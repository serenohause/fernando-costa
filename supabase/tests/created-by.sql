-- Teste da migration 0148 - created_by_id em client_intakes e contracts.
--
-- ESCOPO
--   O autor gravado pelo gatilho: o colaborador logado no proprio escritorio,
--   nulo sem sessao ou com sessao de outro escritorio, valor forjado pelo
--   cliente descartado, imutavel no UPDATE e nulo quando o colaborador some.
--
-- COMO RODAR
--   npm run test:schema:created-by
--
-- RESIDUO
--   Nenhum: uma transacao terminada em ROLLBACK, fixtures em tenants proprios
--   (slug created-by-test-*).

begin;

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

create or replace function pg_temp.login(p_user uuid, p_tenant uuid)
returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated',
    'app_metadata', json_build_object('tenant_id', p_tenant))::text, true);
$$;

-- Fixtures --------------------------------------------------------------------

create temp table ids on commit drop as select
  'cb111111-1111-4111-8111-111111111111'::uuid as tenant_a,
  'cb222222-2222-4222-8222-222222222222'::uuid as tenant_b,
  'cb100000-0000-4000-8000-0000000000a1'::uuid as user_a,
  'cb100000-0000-4000-8000-0000000000a2'::uuid as user_a2,
  'cb200000-0000-4000-8000-0000000000b1'::uuid as user_b,
  'cb110000-0000-4000-8000-000000000001'::uuid as collab_a,
  'cb110000-0000-4000-8000-000000000002'::uuid as collab_a2,
  'cb220000-0000-4000-8000-000000000001'::uuid as collab_b,
  'cb130000-0000-4000-8000-000000000001'::uuid as client_a,
  'cb140000-0000-4000-8000-000000000001'::uuid as intake_a,
  'cb140000-0000-4000-8000-000000000002'::uuid as intake_forged,
  'cb140000-0000-4000-8000-000000000003'::uuid as intake_nosession,
  'cb150000-0000-4000-8000-000000000001'::uuid as contract_a,
  'cb150000-0000-4000-8000-000000000002'::uuid as contract_other;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at) values
  ((select user_a from ids), '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'created-by-a@example.test', now(), now()),
  ((select user_a2 from ids), '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'created-by-a2@example.test', now(), now()),
  ((select user_b from ids), '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'created-by-b@example.test', now(), now());

insert into public.tenants (id, name, slug) values
  ((select tenant_a from ids), 'Created By Test A', 'created-by-test-a'),
  ((select tenant_b from ids), 'Created By Test B', 'created-by-test-b');

insert into public.collaborators (id, tenant_id, user_id, name, role, email, status) values
  ((select collab_a from ids), (select tenant_a from ids), (select user_a from ids),
   'Comercial A', 'architect', 'created-by-a@example.test', 'active'),
  ((select collab_a2 from ids), (select tenant_a from ids), (select user_a2 from ids),
   'Comercial A2', 'architect', 'created-by-a2@example.test', 'active'),
  ((select collab_b from ids), (select tenant_b from ids), (select user_b from ids),
   'Comercial B', 'architect', 'created-by-b@example.test', 'active');

insert into public.clients (id, tenant_id, name, phone, address_city, address_state) values
  ((select client_a from ids), (select tenant_a from ids), 'Cliente Teste', '62999990000', 'Goiânia', 'GO');

-- 1. Briefing -----------------------------------------------------------------

select pg_temp.login((select user_a from ids), (select tenant_a from ids));

insert into public.client_intakes (id, tenant_id, client_id)
values ((select intake_a from ids), (select tenant_a from ids), (select client_a from ids));

select pg_temp.val('1.1', 'briefing criado na sessao do escritorio: autor e o colaborador logado', 'true', format($q$
  select (created_by_id = %L)::text from public.client_intakes where id = %L
$q$, (select collab_a from ids), (select intake_a from ids)));

insert into public.client_intakes (id, tenant_id, client_id, created_by_id)
values ((select intake_forged from ids), (select tenant_a from ids), (select client_a from ids),
        (select collab_a2 from ids));

select pg_temp.val('1.2', 'autor forjado no INSERT e descartado: vale o logado', 'true', format($q$
  select (created_by_id = %L)::text from public.client_intakes where id = %L
$q$, (select collab_a from ids), (select intake_forged from ids)));

select pg_temp.chk('1.3', 'CONTROLE: UPDATE tentando trocar o autor nao falha', 'OK:1', format($q$
  update public.client_intakes set created_by_id = %L where id = %L
$q$, (select collab_a2 from ids), (select intake_a from ids)));

select pg_temp.val('1.4', '... e o autor continua o original', 'true', format($q$
  select (created_by_id = %L)::text from public.client_intakes where id = %L
$q$, (select collab_a from ids), (select intake_a from ids)));

select set_config('request.jwt.claims', '', true);

insert into public.client_intakes (id, tenant_id, client_id, created_by_id)
values ((select intake_nosession from ids), (select tenant_a from ids), (select client_a from ids),
        (select collab_a from ids));

select pg_temp.val('1.5', 'sem sessao (service_role/importacao) o briefing fica sem autor', '<null>', format($q$
  select created_by_id::text from public.client_intakes where id = %L
$q$, (select intake_nosession from ids)));

-- 2. Contrato -----------------------------------------------------------------

select pg_temp.login((select user_a2 from ids), (select tenant_a from ids));

insert into public.contracts (id, tenant_id, client_id, contract_number, contract_type, total_value)
values ((select contract_a from ids), (select tenant_a from ids), (select client_a from ids),
        'CB-0001', 'architecture', 1000);

select pg_temp.val('2.1', 'contrato gerado na sessao do escritorio: autor e o colaborador logado', 'true', format($q$
  select (created_by_id = %L)::text from public.contracts where id = %L
$q$, (select collab_a2 from ids), (select contract_a from ids)));

select pg_temp.login((select user_b from ids), (select tenant_b from ids));

insert into public.contracts (id, tenant_id, client_id, contract_number, contract_type, total_value)
values ((select contract_other from ids), (select tenant_a from ids), (select client_a from ids),
        'CB-0002', 'architecture', 1000);

select pg_temp.val('2.2', 'sessao de OUTRO escritorio (rotina definer) deixa o contrato sem autor', '<null>', format($q$
  select created_by_id::text from public.contracts where id = %L
$q$, (select contract_other from ids)));

select set_config('request.jwt.claims', '', true);

-- 3. Colaborador apagado ------------------------------------------------------

select pg_temp.chk('3.1', 'CONTROLE: apagar o colaborador autor nao e travado pelo autor', 'OK:1', format($q$
  delete from public.collaborators where id = %L
$q$, (select collab_a2 from ids)));

select pg_temp.val('3.2', '... e o contrato fica com autor nulo, sem perder o tenant', '<null>|t', format($q$
  select coalesce(created_by_id::text, '<null>') || '|' || (tenant_id = %L)::text::char
  from public.contracts where id = %L
$q$, (select tenant_a from ids), (select contract_a from ids)));

select case when observed = expected then 'PASS' else 'FAIL' end as status,
       caso, descricao, expected, observed
from res order by seq;

rollback;
