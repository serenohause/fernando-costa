-- Assinatura: escritorio suspenso deixa de receber o tenant_id no JWT.
--
-- DE ONDE VEIO
--   Decisao do usuario de 26/11/2026: "Suspensao pelo claim do JWT: escritorio
--   suspenso deixa de receber o tenant_id no token, e toda a RLS existente nega
--   sozinha. Nenhuma policy muda." E e isso que esta migration faz, e so isso.
--   Sem tenant_id, auth_tenant_id() devolve null, null nao casa com tenant_id
--   de linha nenhuma, e as ~cem policies do sistema negam sem ter sido tocadas.
--
-- O QUE MUDA NO TOKEN
--   app_metadata ganha `tenant_access`: 'ok' | 'grace' | 'suspended'. Quando e
--   'suspended', tenant_id e tenant_role SAEM. O claim de estado fica para o app
--   saber POR QUE nao ha escritorio - sem ele, suspenso e "usuario sem vinculo"
--   seriam o mesmo token, e a tela de Acesso Pendente apareceria para quem
--   precisa ver a de Escritorio Suspenso (prototypes/assinatura.html, tela 8).
--   Usuario sem vinculo nenhum continua como era: sem os tres claims.
--
-- O QUE O TOKEN NAO RESOLVE, E O QUE RESOLVE
--   O token vive ate uma hora. Suspensao e regularizacao valem na PROXIMA
--   emissao: quem regulariza precisa de refresh da sessao ("basta recarregar a
--   pagina", tela 8, so e verdade se o app forcar o refresh). Para a tela de
--   suspenso dizer o nome do escritorio e as datas, quem nao tem tenant_id no
--   token nao le tabela nenhuma; por isso existe public.my_tenant_access(),
--   abaixo, que responde sobre o proprio usuario e mais ninguem.
--
-- O HOOK E REESCRITO INTEIRO, a partir do corpo vivo da 0006 (conferido contra
-- pg_get_functiondef antes de escrever). O que ele ja fazia continua: vinculo
-- mais antigo de tenant_users, tenant_id e tenant_role em app_metadata, e
-- remocao dos claims quando nao ha vinculo, para token novo nunca herdar
-- tenant de vinculo revogado.

-- 1. Estado de acesso do escritorio -------------------------------------------

create or replace function public.tenant_access_state(p_tenant_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when s.tenant_id is null then 'ok'
    when s.status in ('courtesy', 'trialing', 'active') then 'ok'
    when s.status in ('past_due', 'unpaid') then
      case when now() <= s.past_due_since + interval '7 days' then 'grace' else 'suspended' end
    when s.status = 'incomplete' then 'grace'
    when s.status = 'canceled' then
      case when s.ended_at > now() then 'ok' else 'suspended' end
    else 'suspended'
  end
  from (select p_tenant_id as id) t
  left join public.tenant_subscriptions s on s.tenant_id = t.id;
$$;

comment on function public.tenant_access_state(uuid) is
  'Estado de acesso do escritorio, lido de tenant_subscriptions: ok | grace | suspended. A REGRA: (1) SEM linha de assinatura = ok - escritorio criado por comando antes da assinatura existir nao pode cair por causa dela; (2) courtesy, trialing, active = ok (cancel_at_period_end continua active ate o fim do periodo); (3) past_due e unpaid = grace ate 7 dias depois de past_due_since, suspended depois - unpaid entra na mesma conta porque a regua de retentativa do Stripe pode chegar a unpaid antes dos 7 dias, e a tolerancia prometida e de 7 dias; (4) incomplete = grace: primeiro pagamento pendente, que o Stripe expira sozinho em 23h e vira incomplete_expired; (5) canceled = suspended quando ended_at ja passou (os 90 dias de guarda contam dali, mas sem acesso); (6) incomplete_expired e paused = suspended. grace tem acesso completo; e so o aviso. Usada pelo custom_access_token_hook. SECURITY INVOKER e sem EXECUTE para anon/authenticated: quem chama e o hook (definer) e o service_role.';

revoke all on function public.tenant_access_state(uuid) from public, anon, authenticated;
grant execute on function public.tenant_access_state(uuid) to service_role;

-- 2. Hook do JWT --------------------------------------------------------------

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb;
  v_app_metadata jsonb;
  v_tenant_id uuid;
  v_tenant_role public.tenant_role;
  v_access text;
begin
  select tu.tenant_id, tu.role
    into v_tenant_id, v_tenant_role
  from public.tenant_users tu
  where tu.user_id = (event ->> 'user_id')::uuid
  order by tu.created_at
  limit 1;

  v_claims := coalesce(event -> 'claims', '{}'::jsonb);
  v_app_metadata := coalesce(v_claims -> 'app_metadata', '{}'::jsonb);

  if v_tenant_id is not null then
    v_access := public.tenant_access_state(v_tenant_id);
  end if;

  if v_tenant_id is null then
    v_app_metadata := ((v_app_metadata - 'tenant_id') - 'tenant_role') - 'tenant_access';
  elsif v_access = 'suspended' then
    v_app_metadata := ((v_app_metadata - 'tenant_id') - 'tenant_role')
      || jsonb_build_object('tenant_access', v_access);
  else
    v_app_metadata := v_app_metadata || jsonb_build_object(
      'tenant_id', v_tenant_id,
      'tenant_role', v_tenant_role,
      'tenant_access', v_access
    );
  end if;

  v_claims := jsonb_set(v_claims, '{app_metadata}', v_app_metadata);

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

comment on function public.custom_access_token_hook(jsonb) is
  'Auth Hook de custom access token: le tenant_users e grava tenant_id, tenant_role e tenant_access em app_metadata do JWT. Desde a 0134, escritorio com public.tenant_access_state = suspended recebe SO tenant_access = suspended, sem tenant_id nem tenant_role: a RLS inteira nega sem policy nenhuma mudar. Remove os tres claims quando o usuario nao tem vinculo, para que um token novo nunca herde tenant de um vinculo revogado. SECURITY DEFINER de proposito: precisa enxergar tenant_users e tenant_subscriptions sem que o hook vire refem de uma policy. LIMIT 1 porque nesta fase um usuario pertence a um escritorio - a PK composta de tenant_users ja deixa a porta aberta para varios, e o dia em que isso acontecer este hook precisa ganhar um criterio de escolha explicito, nao "o mais antigo".';

-- Os grants da 0006 continuam valendo (create or replace preserva). Repetidos
-- para quem ler so esta migration nao precisar procurar a outra.
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;

-- 3. O que a tela de suspenso precisa saber -----------------------------------
--
-- Sem tenant_id no token, o usuario suspenso nao le tenant_subscriptions nem
-- tenants. A tela 8 precisa do nome do escritorio, do motivo, da data e de
-- saber se quem esta ali e o Diretor (so ele tem o botao). Esta funcao
-- responde isso sobre auth.uid() e mais nada: nao recebe parametro, entao nao
-- ha como perguntar sobre escritorio alheio. O escritorio e escolhido pela
-- mesma regra do hook, para a tela nunca falar de um escritorio e o token de
-- outro.
--
-- Serve tambem a faixa de "Pagamento falhou" (tela 7), que a equipe inteira ve
-- com o prazo, e que nao-Diretor nao leria na tabela.

create or replace function public.my_tenant_access()
returns table (
  tenant_name text,
  access text,
  reason text,
  grace_until timestamptz,
  data_retained_until timestamptz,
  is_director boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with vinculo as (
    select tu.tenant_id
      from public.tenant_users tu
     where tu.user_id = (select auth.uid())
     order by tu.created_at
     limit 1
  )
  select
    t.name,
    public.tenant_access_state(t.id),
    case
      when s.status in ('canceled', 'incomplete_expired') then 'canceled'
      when s.status in ('past_due', 'unpaid', 'incomplete', 'paused') then 'payment'
      else null
    end,
    case when s.status in ('past_due', 'unpaid') then s.past_due_since + interval '7 days' end,
    case when s.status = 'canceled' then s.ended_at + interval '90 days' end,
    exists (
      select 1
        from public.collaborators c
       where c.tenant_id = t.id
         and c.user_id = (select auth.uid())
         and c.status = 'active'
         and c.role = 'director'
    )
  from vinculo v
  join public.tenants t on t.id = v.tenant_id
  left join public.tenant_subscriptions s on s.tenant_id = t.id;
$$;

comment on function public.my_tenant_access() is
  'Estado de acesso do escritorio do PROPRIO usuario (auth.uid()), para as telas que o token sozinho nao alimenta: escritorio suspenso (tela 8) e faixa de pagamento falhou (tela 7). Escritorio escolhido pela mesma regra do custom_access_token_hook (vinculo mais antigo). reason: payment | canceled | null. grace_until = fim da tolerancia de 7 dias; data_retained_until = fim da guarda de 90 dias. Zero linha = usuario sem vinculo. Nao recebe parametro de proposito. SECURITY DEFINER porque, suspenso, o usuario nao tem tenant_id no token e nao le tabela nenhuma.';

revoke all on function public.my_tenant_access() from public, anon;
grant execute on function public.my_tenant_access() to authenticated, service_role;
