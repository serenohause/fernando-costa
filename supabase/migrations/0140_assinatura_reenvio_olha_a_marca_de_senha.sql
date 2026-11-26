-- Assinatura: o reenvio do link de senha olha a MARCA de senha provisoria, e
-- nao o hash.
--
-- DE ONDE VEIO
--   A 0139 decidia "ainda nao definiu senha" por auth.users.encrypted_password
--   vazio. Medido em dev, no primeiro Diretor criado pelo webhook: o Auth grava
--   um hash bcrypt (60 caracteres) mesmo quando a conta e criada SEM senha pela
--   Admin API. O criterio nunca casava, e o "Mandar o link de novo" nao
--   mandaria nada para ninguem.
--
-- O CRITERIO NOVO: user_metadata.senha_provisoria = true
--   E a marca que o app ja usa (AppLayout trava o sistema enquanto ela existir)
--   e que a tela de criar senha apaga NA MESMA chamada que grava a senha
--   (useTrocarSenhaProvisoria, src/features/auth/hooks.ts). O webhook cria o
--   Diretor com ela. Ou seja: marca presente = a pessoa ainda nao escolheu a
--   senha dela.
--
--   user_metadata e editavel pelo proprio dono da conta. Isso nao abre nada:
--   religar a marca em si mesmo so faz o link de criar senha poder ser mandado
--   para o PROPRIO e-mail, e o resto do recorte continua (Diretor active de
--   escritorio vindo de assinatura com o mesmo e-mail).
--
-- Mesma assinatura, mesmo grant; so o criterio de senha muda.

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
     and (u.raw_user_meta_data ->> 'senha_provisoria') = 'true'
   order by u.created_at
   limit 1
$BODY$;

comment on function public.subscription_setup_link_target(text) is
  'Id do Diretor que pode receber de novo o link de criar senha (resend-setup-link): conta viva com user_metadata.senha_provisoria = true (ainda nao escolheu a senha; a tela de criar senha apaga a marca), Diretor active de um escritorio que veio de subscription_intent convertida com o mesmo e-mail. Nulo para qualquer outro caso. So service_role (0139, criterio de senha corrigido na 0140).';

revoke all on function public.subscription_setup_link_target(text) from public, anon, authenticated;
grant execute on function public.subscription_setup_link_target(text) to service_role;
