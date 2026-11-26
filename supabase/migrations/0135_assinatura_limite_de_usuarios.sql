-- Assinatura: o limite de usuarios do plano e recusado pelo BANCO.
--
-- DE ONDE VEIO
--   Decisao do usuario de 26/11/2026: "O limite conta todo colaborador em
--   atividade, com ou sem login. A trava fica no cadastro de colaborador, na
--   aprovacao de acesso e na volta de Ferias/Afastado para Ativo." E "limite de
--   usuarios conferido no servidor".
--
-- POR QUE TRIGGER, E NAO CONFERENCIA EM CADA CAMINHO
--   Sao tres caminhos que hoje escrevem colaborador active: o formulario de
--   Novo Membro (policy de INSERT, cliente direto), approve_access_request
--   (0013) e a troca de status na edicao. Mais os scripts com service_role.
--   Conferir em cada um e esperar que o quarto caminho, quando existir, lembre
--   de conferir tambem. O trigger fica na unica porta que todos atravessam.
--   Vale para service_role inclusive: plano e plano, e o comando create-tenant
--   cria um Diretor so.
--
-- O QUE CONTA
--   Linha de collaborators com status active no tenant, tenha user_id ou nao.
--   Ferias e Afastado nao contam: e justamente a volta deles que e conferida.
--
-- O QUE NAO TEM LIMITE
--   Escritorio sem linha de assinatura (criado antes desta feature, e os de
--   teste em dev), cortesia, e plano com max_users nulo.
--
-- O QUE O TRIGGER NAO FAZ
--   Nao desativa ninguem. Escritorio que desce de plano com mais gente ativa do
--   que o novo teto continua funcionando; so nao ativa mais ninguem ate caber.
--   Tirar gente do ar por causa de cobranca e decisao que o usuario nao tomou.
--
-- CONCORRENCIA
--   Duas pessoas cadastrando o quinto membro ao mesmo tempo contariam quatro
--   cada uma e passariam as duas. O advisory lock por escritorio serializa: o
--   segundo espera o primeiro terminar, e em READ COMMITTED a contagem seguinte
--   ja enxerga o que o primeiro gravou. Mesma forma da 0069
--   (project_issues_assign_number).
--
-- O ERRO
--   P0001 com a mensagem estavel 'seat_limit_reached', no padrao da 0013. A tela
--   (prototypes/assinatura.html, tela 9) mostra o mesmo texto do dialog de
--   limite cheio. O teto vai no DETAIL para a frase poder citar o numero.

create or replace function public.enforce_collaborator_seat_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.subscription_status;
  v_max integer;
  v_active integer;
begin
  if new.status <> 'active' then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'active' and old.tenant_id = new.tenant_id then
    return new;
  end if;

  select s.status, p.max_users
    into v_status, v_max
    from public.tenant_subscriptions s
    left join public.plans p on p.key = s.plan_key
   where s.tenant_id = new.tenant_id;

  if not found or v_status = 'courtesy' or v_max is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtext('public.collaborators.seat_limit'),
    hashtext(new.tenant_id::text)
  );

  select count(*)
    into v_active
    from public.collaborators c
   where c.tenant_id = new.tenant_id
     and c.status = 'active'
     and c.id <> new.id;

  if v_active >= v_max then
    raise exception 'seat_limit_reached'
      using errcode = 'P0001',
            detail = format('max_users=%s', v_max),
            hint = 'O plano do escritorio chegou ao limite de colaboradores ativos. Mudar de plano no portal do Stripe, ou deixar alguem em Ferias/Afastado.';
  end if;

  return new;
end;
$$;

comment on function public.enforce_collaborator_seat_limit() is
  'Recusa ativar colaborador acima de plans.max_users (P0001 seat_limit_reached, teto no DETAIL). Dispara em INSERT active e em UPDATE que leva a active (volta de Ferias/Afastado, aprovacao de acesso) ou muda de tenant. Conta todo colaborador active do tenant, com ou sem login (decisao do usuario). Sem limite para escritorio sem assinatura, cortesia e plano com max_users nulo. Advisory lock por tenant contra dois cadastros simultaneos. SECURITY DEFINER para contar o escritorio inteiro e ler a assinatura sem depender da RLS de quem cadastra. Nao desativa ninguem quando o plano desce.';

revoke all on function public.enforce_collaborator_seat_limit() from public, anon, authenticated;

create trigger collaborators_seat_limit
  before insert or update of status, tenant_id on public.collaborators
  for each row
  when (new.status = 'active')
  execute function public.enforce_collaborator_seat_limit();
