-- Assinatura: quem pode receber de novo o link de criar senha.
--
-- DE ONDE VEIO
--   prototypes/assinatura.html, telas 4 e 5: "Mandar o link de novo" e "Este
--   link venceu - digite o e-mail da assinatura e mandamos um novo". Sem isso,
--   quem nao recebeu o e-mail fica sem saida nenhuma. A edge function publica
--   resend-setup-link chama esta funcao para decidir se manda, e responde igual
--   nos dois casos (a resposta nao revela se o e-mail existe).
--
-- O RECORTE: SO O DIRETOR NASCIDO POR ASSINATURA, E SO ANTES DA PRIMEIRA SENHA
--   A porta e publica. Aberta para qualquer conta, ela seria um disparador de
--   "redefinir senha" para todo usuario do sistema, cliente real incluido. O
--   recorte deixa passar exatamente quem a tela 4 descreve:
--     - conta do Auth com o e-mail, viva;
--     - SEM senha ainda (encrypted_password vazio): o webhook cria o Diretor
--       sem senha, e a primeira que ele define fecha esta porta para sempre.
--       Depois disso, perdeu a senha = recuperacao de senha, que e outro fluxo;
--     - colaborador Diretor active, ligado a essa conta;
--     - num escritorio que veio de uma subscription_intent convertida com o
--       MESMO e-mail. Escritorio criado por comando nao entra: o Diretor de la
--       nasce com senha.
--
-- POR QUE FUNCAO DE BANCO
--   encrypted_password mora em auth.users, que a Data API nao expoe, e a Admin
--   API nao diz se o usuario tem senha. Mesmo arranjo da 0108
--   (find_auth_user_by_email): SECURITY DEFINER, parametro nomeado, devolve so
--   o id, e so service_role executa.

create or replace function public.subscription_setup_link_target(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $BODY$
  select u.id
    from auth.users u
    join public.collaborators c
      on c.user_id = u.id
     and c.role = 'director'
     and c.status = 'active'
    join public.subscription_intents i
      on i.tenant_id = c.tenant_id
     and i.status = 'converted'
     and lower(i.email::text) = lower(u.email)
   where lower(u.email) = lower(btrim(p_email))
     and u.deleted_at is null
     and coalesce(u.encrypted_password, '') = ''
   order by u.created_at
   limit 1
$BODY$;

comment on function public.subscription_setup_link_target(text) is
  'Id do Diretor que pode receber de novo o link de criar senha (resend-setup-link): conta viva SEM senha, Diretor active de um escritorio que veio de subscription_intent convertida com o mesmo e-mail. Nulo para qualquer outro caso. So service_role (0139).';

revoke all on function public.subscription_setup_link_target(text) from public, anon, authenticated;
grant execute on function public.subscription_setup_link_target(text) to service_role;
