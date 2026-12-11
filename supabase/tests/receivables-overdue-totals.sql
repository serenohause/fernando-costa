-- accounts_receivable_overdue_totals (migration 0143): quantidade e soma das
-- parcelas a receber em atraso, por escritorio.
--
-- O QUE ELE PROVA
--   1. catalogo: view SECURITY INVOKER, anon sem nada, authenticated so SELECT;
--   2. o conjunto e o MESMO de accounts_receivable_status.is_overdue (o WHERE
--      de useOverdueReceivablesCount): nao pago e vencido antes de hoje entra;
--      pago vencido, vencendo hoje e a vencer ficam fora; renegociado vencido
--      entra (0046);
--   3. isolamento: colaborador active de A ve so a linha de A, B so a de B;
--      Afastado, logado sem colaborador, token sem tenant_id e anon nao veem.
--
-- COMO RODAR
--   npm run test:receivables-overdue
--
-- RESIDUO
--   Nenhum: uma transacao terminada em ROLLBACK, fixtures em tenants proprios
--   (slug overdue-totals-test-*). Nenhuma contagem e absoluta sobre dado real:
--   todo caso filtra pelo tenant de teste.

begin;

create temp table res (
  seq serial primary key, caso text, descricao text, expected text, observed text
) on commit drop;

create or replace function pg_temp.rec(p_caso text, p_desc text, p_expected text, p_observed text)
returns void language plpgsql as $$
begin
  insert into res (caso, descricao, expected, observed) values (p_caso, p_desc, p_expected, p_observed);
end;
$$;

create or replace function pg_temp.claims(p_sub uuid, p_tenant uuid)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'sub', p_sub::text, 'role', 'authenticated',
    'app_metadata', case when p_tenant is null then '{}'::jsonb
                         else jsonb_build_object('tenant_id', p_tenant::text) end)
$$;

-- Valor escalar lido como o papel/usuario indicado; sempre volta a postgres.
create or replace function pg_temp.probe_val(p_role name, p_claims jsonb, p_sql text)
returns text language plpgsql as $$
declare v_out text; v_state text;
begin
  begin
    perform set_config('role', p_role, true);
    perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
    execute p_sql into v_out;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return coalesce(v_out, '<null>');
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return 'ERR:' || v_state;
  end;
end;
$$;

-- Fixtures --------------------------------------------------------------------

create temp table ids on commit drop as select
  'f7111111-1111-4111-8111-111111111111'::uuid as tenant_a,
  'f7222222-2222-4222-8222-222222222222'::uuid as tenant_b,
  'f7100000-0000-4000-8000-0000000000a1'::uuid as u_a,
  'f7100000-0000-4000-8000-0000000000a2'::uuid as u_leave_a,
  'f7100000-0000-4000-8000-0000000000a3'::uuid as u_nocollab_a,
  'f7200000-0000-4000-8000-0000000000b1'::uuid as u_b;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       u.email, now(), now()
from (values
  ((select u_a from ids),          'overdue-totals-a@example.test'),
  ((select u_leave_a from ids),    'overdue-totals-leave-a@example.test'),
  ((select u_nocollab_a from ids), 'overdue-totals-nocollab-a@example.test'),
  ((select u_b from ids),          'overdue-totals-b@example.test')
) u(id, email);

insert into public.tenants (id, name, slug) values
  ((select tenant_a from ids), 'Overdue Totals Test A', 'overdue-totals-test-a'),
  ((select tenant_b from ids), 'Overdue Totals Test B', 'overdue-totals-test-b');

insert into public.collaborators (tenant_id, user_id, name, role, email, status) values
  ((select tenant_a from ids), (select u_a from ids), 'Financeiro A', 'architect',
   'overdue-totals-a@example.test', 'active'),
  ((select tenant_a from ids), (select u_leave_a from ids), 'Afastado A', 'architect',
   'overdue-totals-leave-a@example.test', 'on_leave'),
  ((select tenant_b from ids), (select u_b from ids), 'Financeiro B', 'architect',
   'overdue-totals-b@example.test', 'active');

-- A: dois em atraso (previsto e renegociado), e tres que NAO sao atraso.
insert into public.accounts_receivable (tenant_id, description, value, due_date, status, payment_date) values
  ((select tenant_a from ids), 'Parcela vencida',             1000.50, public.office_today() - 10, 'forecast',     null),
  ((select tenant_a from ids), 'Renegociada e vencida',        250.25, public.office_today() - 1,  'renegotiated', null),
  ((select tenant_a from ids), 'Paga com vencimento passado', 9000.00, public.office_today() - 30, 'paid',         public.office_today() - 29),
  ((select tenant_a from ids), 'Vence hoje',                  7000.00, public.office_today(),      'forecast',     null),
  ((select tenant_a from ids), 'A vencer',                    5000.00, public.office_today() + 5,  'forecast',     null),
  ((select tenant_b from ids), 'Vencida em B',                 999.99, public.office_today() - 3,  'forecast',     null);

-- 1. Catalogo -----------------------------------------------------------------

select pg_temp.rec('1.1', 'view e SECURITY INVOKER (a RLS de accounts_receivable vale)', 'true',
  (select (coalesce(reloptions, '{}') @> array['security_invoker=true'])::text
   from pg_class where oid = 'public.accounts_receivable_overdue_totals'::regclass));

select pg_temp.rec('1.2', 'anon NAO tem privilegio nenhum', '<null>',
  coalesce((select string_agg(privilege_type, ',' order by privilege_type)
            from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'accounts_receivable_overdue_totals'
              and grantee = 'anon'), '<null>'));

select pg_temp.rec('1.3', 'authenticated tem SO SELECT', 'SELECT',
  coalesce((select string_agg(distinct privilege_type, ',' order by privilege_type)
            from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'accounts_receivable_overdue_totals'
              and grantee = 'authenticated'), '<null>'));

-- 2. O mesmo conjunto do hook -------------------------------------------------

select pg_temp.rec('2.1', 'A: 2 parcelas, R$ 1250,75 (previsto e renegociado vencidos)', '2|1250.75',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_a from ids)),
    'select overdue_count || ''|'' || overdue_total from public.accounts_receivable_overdue_totals'));

-- O WHERE de useOverdueReceivablesCount, rodado pelo mesmo usuario.
select pg_temp.rec('2.2', 'contagem e soma batem com accounts_receivable_status.is_overdue', 'true',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_a from ids)), $q$
    select ((select overdue_count::bigint || '|' || overdue_total from public.accounts_receivable_overdue_totals)
            = (select count(*) || '|' || sum(value) from public.accounts_receivable_status where is_overdue))::text
  $q$));

select pg_temp.rec('2.3', 'CONTROLE: o mesmo usuario ve as 5 parcelas de A (as 3 fora sao corte da regra, nao da RLS)', '5',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_a from ids)),
    'select count(*)::text from public.accounts_receivable_status'));

-- 3. Isolamento ---------------------------------------------------------------

select pg_temp.rec('3.1', 'usuario de A ve UMA linha, e ela e de A', '1|true',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_a from ids)),
    format('select count(*) || ''|'' || coalesce(bool_and(tenant_id = %L)::text, ''<vazio>'') from public.accounts_receivable_overdue_totals',
           (select tenant_a from ids))));

select pg_temp.rec('3.2', 'usuario de B ve so a de B (1 parcela, R$ 999,99)', '1|999.99|true',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_b from ids), (select tenant_b from ids)),
    format('select string_agg(overdue_count || ''|'' || overdue_total || ''|'' || (tenant_id = %L)::text, '','') from public.accounts_receivable_overdue_totals',
           (select tenant_b from ids))));

select pg_temp.rec('3.3', 'usuario de A com tenant_id de B no claim nao ve nada', '0',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_b from ids)),
    'select count(*)::text from public.accounts_receivable_overdue_totals'));

select pg_temp.rec('3.4', 'colaborador Afastado nao ve nada', '0',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_leave_a from ids), (select tenant_a from ids)),
    'select count(*)::text from public.accounts_receivable_overdue_totals'));

select pg_temp.rec('3.5', 'logado com tenant_id de A mas sem colaborador nao ve nada', '0',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_nocollab_a from ids), (select tenant_a from ids)),
    'select count(*)::text from public.accounts_receivable_overdue_totals'));

select pg_temp.rec('3.6', 'token SEM tenant_id nao ve nada', '0',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), null),
    'select count(*)::text from public.accounts_receivable_overdue_totals'));

select pg_temp.rec('3.7', 'anon nao le', 'ERR:42501',
  pg_temp.probe_val('anon', null, 'select count(*)::text from public.accounts_receivable_overdue_totals'));

-- 55000 e nao 42501: view com GROUP BY nao e atualizavel, e o rewriter recusa
-- antes de o executor checar privilegio. A falta de GRANT de escrita e o 1.3.
select pg_temp.rec('3.8', 'authenticated nao escreve na view (nao atualizavel)', 'ERR:55000',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_a from ids), (select tenant_a from ids)),
    'delete from public.accounts_receivable_overdue_totals returning 1'));

select case when observed = expected then 'PASS' else 'FAIL' end as status,
       caso, descricao, expected, observed
from res order by seq;

rollback;
