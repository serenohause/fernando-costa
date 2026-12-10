-- Isolamento de negotiation_stage_history (RLS da migration 0142).
--
-- POR QUE SUITE PROPRIA, E NAO UMA LINHA EM pattern-invariants.sql
--   O padrao que aquela suite mede e "authenticated tem os quatro privilegios e
--   ha policy para os quatro comandos, com escrita por can_edit_menu". Esta
--   tabela e o contrario de proposito: leitura igual a de negotiation_owner_
--   history (0024), escrita FECHADA para authenticated, e o unico escritor e o
--   gatilho negotiations_log_stage_history (0141, SECURITY DEFINER). Mesmo caso
--   das tabelas da 0085, que tem integrations-schema.sql.
--
-- O QUE ELE PROVA
--   1. catalogo: RLS ligada, anon sem nada, authenticated so com SELECT, uma
--      policy so (SELECT) e com o predicado do claim;
--   2. leitura: colaborador active le o proprio escritorio e nao le o outro, nos
--      dois sentidos; Afastado, Ferias, logado sem colaborador, token sem
--      tenant_id e tenant_id forjado em user_metadata nao leem nada; anon e
--      recusado;
--   3. escrita: nem o editor do pipeline insere, altera ou apaga historico -
--      nem no proprio escritorio, nem no outro;
--   4. o gatilho continua gravando quando um usuario comum (pela chave
--      publicavel, sem service_role) cria e move uma negociacao, com o autor
--      certo.
--
--   Cada negativa tem um CONTROLE ao lado: sem ele, "nao le" passaria tambem
--   numa tabela vazia ou numa policy que nega tudo.
--
-- COMO RODAR
--   npm run test:rls:funnel-history
--
-- RESIDUO
--   Nenhum: uma transacao terminada em ROLLBACK, fixtures em tenants proprios
--   (slug funnel-rls-test-*).

begin;

-- Instrumentacao --------------------------------------------------------------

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

-- Executa como o papel/usuario indicado e SEMPRE desfaz (mesma sonda de
-- pattern-invariants.sql): escrita que porventura passe nao contamina o caso
-- seguinte. 'OK:0' em UPDATE/DELETE e negacao por RLS; 'ERR:42501' e falta de
-- privilegio.
create or replace function pg_temp.probe(p_role name, p_claims jsonb, p_sql text)
returns text language plpgsql as $$
declare v_rows bigint; v_state text;
begin
  begin
    perform set_config('role', p_role, true);
    perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
    execute p_sql;
    get diagnostics v_rows = row_count;
    raise exception 'PAT_OK:%', v_rows using errcode = 'RL001';
  exception
    when sqlstate 'RL001' then
      get stacked diagnostics v_state = message_text;
      perform set_config('role', 'postgres', true);
      perform set_config('request.jwt.claims', '', true);
      return replace(v_state, 'PAT_OK:', 'OK:');
    when others then
      get stacked diagnostics v_state = returned_sqlstate;
      perform set_config('role', 'postgres', true);
      perform set_config('request.jwt.claims', '', true);
      return 'ERR:' || v_state;
  end;
end;
$$;

-- Valor escalar lido como o usuario indicado (desfaz tambem).
create or replace function pg_temp.probe_val(p_role name, p_claims jsonb, p_sql text)
returns text language plpgsql as $$
declare v_out text; v_state text;
begin
  begin
    perform set_config('role', p_role, true);
    perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
    execute p_sql into v_out;
    raise exception '%', coalesce(v_out, '<null>') using errcode = 'RL002';
  exception
    when sqlstate 'RL002' then
      get stacked diagnostics v_out = message_text;
      perform set_config('role', 'postgres', true);
      perform set_config('request.jwt.claims', '', true);
      return v_out;
    when others then
      get stacked diagnostics v_state = returned_sqlstate;
      perform set_config('role', 'postgres', true);
      perform set_config('request.jwt.claims', '', true);
      return 'ERR:' || v_state;
  end;
end;
$$;

-- Executa como o usuario e MANTEM o efeito. So para a secao 4, onde o que se
-- mede e o que o gatilho gravou depois que o comando do usuario passou.
create or replace function pg_temp.exec_como(p_claims jsonb, p_sql text)
returns text language plpgsql as $$
declare v_rows bigint; v_state text;
begin
  begin
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', p_claims::text, true);
    execute p_sql;
    get diagnostics v_rows = row_count;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claims', '', true);
    return 'OK:' || v_rows;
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
  'f6111111-1111-4111-8111-111111111111'::uuid as tenant_a,
  'f6222222-2222-4222-8222-222222222222'::uuid as tenant_b,
  -- usuarios (auth.users)
  'f6100000-0000-4000-8000-0000000000a1'::uuid as u_editor_a,
  'f6100000-0000-4000-8000-0000000000a2'::uuid as u_viewer_a,
  'f6100000-0000-4000-8000-0000000000a3'::uuid as u_leave_a,
  'f6100000-0000-4000-8000-0000000000a4'::uuid as u_vacation_a,
  'f6100000-0000-4000-8000-0000000000a5'::uuid as u_nocollab_a,
  'f6200000-0000-4000-8000-0000000000b1'::uuid as u_editor_b,
  -- colaboradores
  'f6110000-0000-4000-8000-000000000001'::uuid as c_editor_a,
  'f6110000-0000-4000-8000-000000000002'::uuid as c_viewer_a,
  'f6110000-0000-4000-8000-000000000003'::uuid as c_leave_a,
  'f6110000-0000-4000-8000-000000000004'::uuid as c_vacation_a,
  'f6220000-0000-4000-8000-000000000001'::uuid as c_editor_b,
  -- negociacoes
  'f6120000-0000-4000-8000-000000000001'::uuid as neg_a,
  'f6120000-0000-4000-8000-000000000002'::uuid as neg_a_new,
  'f6230000-0000-4000-8000-000000000001'::uuid as neg_b;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       u.email, now(), now()
from (values
  ((select u_editor_a from ids),   'funnel-rls-editor-a@example.test'),
  ((select u_viewer_a from ids),   'funnel-rls-viewer-a@example.test'),
  ((select u_leave_a from ids),    'funnel-rls-leave-a@example.test'),
  ((select u_vacation_a from ids), 'funnel-rls-vacation-a@example.test'),
  ((select u_nocollab_a from ids), 'funnel-rls-nocollab-a@example.test'),
  ((select u_editor_b from ids),   'funnel-rls-editor-b@example.test')
) u(id, email);

insert into public.tenants (id, name, slug) values
  ((select tenant_a from ids), 'Funnel RLS Test A', 'funnel-rls-test-a'),
  ((select tenant_b from ids), 'Funnel RLS Test B', 'funnel-rls-test-b');

insert into public.collaborators (id, tenant_id, user_id, name, role, email, status) values
  ((select c_editor_a from ids), (select tenant_a from ids), (select u_editor_a from ids),
   'Editor A', 'architect', 'funnel-rls-editor-a@example.test', 'active'),
  ((select c_viewer_a from ids), (select tenant_a from ids), (select u_viewer_a from ids),
   'Leitor A', 'architect', 'funnel-rls-viewer-a@example.test', 'active'),
  ((select c_leave_a from ids), (select tenant_a from ids), (select u_leave_a from ids),
   'Afastado A', 'architect', 'funnel-rls-leave-a@example.test', 'on_leave'),
  ((select c_vacation_a from ids), (select tenant_a from ids), (select u_vacation_a from ids),
   'Ferias A', 'architect', 'funnel-rls-vacation-a@example.test', 'vacation'),
  ((select c_editor_b from ids), (select tenant_b from ids), (select u_editor_b from ids),
   'Editor B', 'architect', 'funnel-rls-editor-b@example.test', 'active');

-- Editor do pipeline nos dois escritorios, e o Afastado TAMBEM com can_edit:
-- sem isso "afastado nao le porque esta afastado" e "porque nao tem permissao"
-- dariam o mesmo resultado. O leitor nao recebe permissao nenhuma: a leitura do
-- historico nao depende de menu (mesmo recorte da 0024).
insert into public.collaborator_permissions (tenant_id, collaborator_id, menu_key, can_view, can_edit) values
  ((select tenant_a from ids), (select c_editor_a from ids), 'pipeline', true, true),
  ((select tenant_a from ids), (select c_leave_a from ids),  'pipeline', true, true),
  ((select tenant_a from ids), (select c_vacation_a from ids), 'pipeline', true, true),
  ((select tenant_b from ids), (select c_editor_b from ids), 'pipeline', true, true);

-- Como postgres, sem sessao: o gatilho grava UM evento por negociacao.
insert into public.negotiations (id, tenant_id, name, commercial_owner_id, estimated_value) values
  ((select neg_a from ids), (select tenant_a from ids), 'Residencia Lago Sul',
   (select c_editor_a from ids), 250000),
  ((select neg_b from ids), (select tenant_b from ids), 'Casa Jardins',
   (select c_editor_b from ids), 400000);

-- 1. Catalogo: os dois lados da tranca ---------------------------------------

select pg_temp.rec('1.1', 'RLS esta LIGADA', 'true',
  (select relrowsecurity::text from pg_class where oid = 'public.negotiation_stage_history'::regclass));

-- FORCE ROW LEVEL SECURITY faria o proprio dono passar pela RLS, e o gatilho
-- SECURITY DEFINER (que roda como o dono) deixaria de gravar: sem policy de
-- INSERT, o kanban inteiro passaria a falhar.
select pg_temp.rec('1.2', 'RLS NAO e forcada sobre o dono (o gatilho depende disso)', 'false',
  (select relforcerowsecurity::text from pg_class where oid = 'public.negotiation_stage_history'::regclass));

select pg_temp.rec('1.3', 'anon NAO tem privilegio nenhum', '<null>',
  coalesce((select string_agg(privilege_type, ',' order by privilege_type)
            from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'negotiation_stage_history'
              and grantee = 'anon'), '<null>'));

select pg_temp.rec('1.4', 'authenticated tem SO SELECT', 'SELECT',
  coalesce((select string_agg(distinct privilege_type, ',' order by privilege_type)
            from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'negotiation_stage_history'
              and grantee = 'authenticated'), '<null>'));

select pg_temp.rec('1.5', 'authenticated sem privilegio de coluna escondido', '<null>',
  coalesce((select string_agg(distinct privilege_type, ',' order by privilege_type)
            from information_schema.column_privileges
            where table_schema = 'public' and table_name = 'negotiation_stage_history'
              and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'), '<null>'));

select pg_temp.rec('1.6', 'UMA policy, de SELECT, para authenticated', 'SELECT:{authenticated}',
  coalesce((select string_agg(cmd || ':' || roles::text, ',' order by cmd)
            from pg_policies
            where schemaname = 'public' and tablename = 'negotiation_stage_history'), '<null>'));

select pg_temp.rec('1.7', 'a policy le o tenant do claim e exige colaborador active', 'true',
  (select (qual like '%auth_tenant_id()%' and qual like '%is_active_collaborator()%'
           and qual like '%tenant_id =%')::text
   from pg_policies
   where schemaname = 'public' and tablename = 'negotiation_stage_history'));

select pg_temp.rec('1.8', 'o gatilho e SECURITY DEFINER com search_path vazio', 'true|true',
  (select prosecdef::text || '|' || (proconfig = array['search_path=""'])::text
   from pg_proc where oid = 'public.negotiations_log_stage_history()'::regprocedure));

-- 2. Leitura ------------------------------------------------------------------

select pg_temp.rec('2.1', 'CONTROLE: editor de A LE o historico de A', 'OK:1',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('2.2', 'CONTROLE: leitor de A, SEM permissao de menu, le o historico de A', 'OK:1',
  pg_temp.probe('authenticated', pg_temp.claims((select u_viewer_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('2.3', 'editor de A nao le o historico de B', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_b from ids))));

select pg_temp.rec('2.4', 'editor de B nao le o historico de A', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_b from ids), (select tenant_b from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('2.5', 'CONTROLE: editor de B LE o historico de B', 'OK:1',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_b from ids), (select tenant_b from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_b from ids))));

-- Varredura sem filtro: a RLS, e nao o WHERE do teste, e o que corta.
select pg_temp.rec('2.6', 'editor de A varrendo a tabela inteira so ve tenant A', 'A',
  pg_temp.probe_val('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$select coalesce(string_agg(distinct case tenant_id when %L then 'A' else 'OUTRO' end, ','), '<vazio>')
              from public.negotiation_stage_history$q$, (select tenant_a from ids))));

-- Token de A com claim de B: o claim e quem manda no tenant, mas sem
-- colaborador active NAQUELE tenant nao ha leitura.
select pg_temp.rec('2.7', 'usuario de A com tenant_id de B no claim nao le B', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_b from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_b from ids))));

select pg_temp.rec('2.8', 'colaborador Afastado (COM can_edit) nao le', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_leave_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('2.9', 'colaborador em Ferias (COM can_edit) nao le', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_vacation_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('2.10', 'logado com tenant_id de A mas sem colaborador nao le', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_nocollab_a from ids), (select tenant_a from ids)),
    'select 1 from public.negotiation_stage_history'));

select pg_temp.rec('2.11', 'token SEM tenant_id nao le nada', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), null),
    'select 1 from public.negotiation_stage_history'));

-- user_metadata e editavel pelo proprio usuario (auth.updateUser): tenant_id ali
-- nao pode valer nada. So app_metadata, que so o servidor escreve, conta.
select pg_temp.rec('2.12', 'tenant_id forjado em user_metadata / na raiz do token nao le', 'OK:0',
  pg_temp.probe('authenticated',
    jsonb_build_object('sub', (select u_editor_a from ids)::text, 'role', 'authenticated',
      'tenant_id', (select tenant_a from ids)::text,
      'user_metadata', jsonb_build_object('tenant_id', (select tenant_a from ids)::text),
      'app_metadata', '{}'::jsonb),
    'select 1 from public.negotiation_stage_history'));

select pg_temp.rec('2.13', 'anon nao le', 'ERR:42501',
  pg_temp.probe('anon', null, 'select 1 from public.negotiation_stage_history'));

-- 3. Escrita fechada ----------------------------------------------------------
--
-- O ator e o EDITOR do pipeline, que escreve em negotiations e em
-- negotiation_owner_history: se ele nao escreve aqui, ninguem pela chave
-- publicavel escreve. 42501 e o GRANT que falta - a recusa vem antes da RLS.

select pg_temp.rec('3.1', 'editor de A nao INSERE evento no proprio escritorio', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$insert into public.negotiation_stage_history (tenant_id, negotiation_id, funnel_stage, status)
              values (%L, %L, 'negotiating', 'active')$q$, (select tenant_a from ids), (select neg_a from ids))));

select pg_temp.rec('3.2', 'editor de A nao INSERE evento no escritorio B', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$insert into public.negotiation_stage_history (tenant_id, negotiation_id, funnel_stage, status)
              values (%L, %L, 'negotiating', 'active')$q$, (select tenant_b from ids), (select neg_b from ids))));

select pg_temp.rec('3.3', 'editor de A nao ALTERA evento do proprio escritorio', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$update public.negotiation_stage_history set funnel_stage = 'closing'
              where negotiation_id = %L$q$, (select neg_a from ids))));

select pg_temp.rec('3.4', 'editor de A nao move evento para o escritorio B', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$update public.negotiation_stage_history set tenant_id = %L
              where negotiation_id = %L$q$, (select tenant_b from ids), (select neg_a from ids))));

select pg_temp.rec('3.5', 'editor de A nao APAGA evento do proprio escritorio', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format('delete from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('3.6', 'editor de A nao APAGA evento de B', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format('delete from public.negotiation_stage_history where negotiation_id = %L', (select neg_b from ids))));

select pg_temp.rec('3.7', 'editor de A nao TRUNCA a tabela', 'ERR:42501',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    'truncate public.negotiation_stage_history'));

select pg_temp.rec('3.8', 'anon nao insere', 'ERR:42501',
  pg_temp.probe('anon', null,
    format($q$insert into public.negotiation_stage_history (tenant_id, negotiation_id, funnel_stage, status)
              values (%L, %L, 'negotiating', 'active')$q$, (select tenant_a from ids), (select neg_a from ids))));

select pg_temp.rec('3.9', 'anon nao apaga', 'ERR:42501',
  pg_temp.probe('anon', null, 'delete from public.negotiation_stage_history'));

select pg_temp.rec('3.10', 'CONTROLE: nada do que foi tentado acima mexeu no historico de A e B', '1|1',
  (select (select count(*) from public.negotiation_stage_history where negotiation_id = (select neg_a from ids))
          || '|' ||
          (select count(*) from public.negotiation_stage_history where negotiation_id = (select neg_b from ids))));

-- 4. O gatilho continua gravando pela chave publicavel ------------------------
--
-- Mesmo editor de A que acabou de ser recusado em 3.x, agora pelo caminho
-- legitimo: mexendo na NEGOCIACAO. Sem service_role em lugar nenhum.

select pg_temp.rec('4.1', 'CONTROLE: editor de A arrasta a negociacao no kanban', 'OK:1',
  pg_temp.exec_como(pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$update public.negotiations set funnel_stage = 'qualified' where id = %L$q$, (select neg_a from ids))));

select pg_temp.rec('4.2', '... e o gatilho grava o evento, com o editor como autor', '2|lead_received>qualified|true',
  (select (select count(*) from public.negotiation_stage_history where negotiation_id = (select neg_a from ids))
          || '|' || h.previous_funnel_stage || '>' || h.funnel_stage
          || '|' || (h.changed_by_id = (select c_editor_a from ids))::text
   from public.negotiation_stage_history h
   where h.negotiation_id = (select neg_a from ids)
   order by h.changed_at desc limit 1));

select pg_temp.rec('4.3', 'CONTROLE: editor de A marca a negociacao como perdida', 'OK:1',
  pg_temp.exec_como(pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$update public.negotiations set status = 'lost', estimated_value = 230000 where id = %L$q$,
           (select neg_a from ids))));

select pg_temp.rec('4.4', '... e o gatilho grava status e valor novos', '3|active>lost|230000.00',
  (select (select count(*) from public.negotiation_stage_history where negotiation_id = (select neg_a from ids))
          || '|' || h.previous_status || '>' || h.status || '|' || h.estimated_value
   from public.negotiation_stage_history h
   where h.negotiation_id = (select neg_a from ids)
   order by h.changed_at desc limit 1));

select pg_temp.rec('4.5', 'CONTROLE: editor de A cria negociacao pela chave publicavel', 'OK:1',
  pg_temp.exec_como(pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$insert into public.negotiations (id, tenant_id, name, commercial_owner_id)
              values (%L, %L, 'Apartamento Setor Bueno', %L)$q$,
           (select neg_a_new from ids), (select tenant_a from ids), (select c_editor_a from ids))));

select pg_temp.rec('4.6', '... e o gatilho grava o evento de entrada no tenant da linha', '1|true|true',
  (select count(*) || '|' || bool_and(tenant_id = (select tenant_a from ids))::text
          || '|' || bool_and(changed_by_id = (select c_editor_a from ids))::text
   from public.negotiation_stage_history where negotiation_id = (select neg_a_new from ids)));

select pg_temp.rec('4.7', 'o editor LE os eventos que o gatilho gravou para ele', 'OK:3',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id = %L', (select neg_a from ids))));

select pg_temp.rec('4.8', 'editor de B continua sem ver nenhum evento de A', 'OK:0',
  pg_temp.probe('authenticated', pg_temp.claims((select u_editor_b from ids), (select tenant_b from ids)),
    format('select 1 from public.negotiation_stage_history where negotiation_id in (%L, %L)',
           (select neg_a from ids), (select neg_a_new from ids))));

-- Escrita cruzada pela negociacao: o gatilho usa o tenant da LINHA, entao o
-- caminho para gravar evento em B seria mexer numa negociacao de B - e a policy
-- de UPDATE de negotiations (0024) nao deixa.
select pg_temp.rec('4.9', 'editor de A nao mexe em negociacao de B (logo nao gera evento em B)', 'OK:0',
  pg_temp.exec_como(pg_temp.claims((select u_editor_a from ids), (select tenant_a from ids)),
    format($q$update public.negotiations set funnel_stage = 'closing' where id = %L$q$, (select neg_b from ids))));

select pg_temp.rec('4.10', '... e o historico de B segue com um evento so', '1',
  (select count(*)::text from public.negotiation_stage_history where negotiation_id = (select neg_b from ids)));

select case when observed = expected then 'PASS' else 'FAIL' end as status,
       caso, descricao, expected, observed
from res order by seq;

rollback;
