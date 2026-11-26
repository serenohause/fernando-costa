-- Assinatura self-service: as policies das quatro tabelas da 0133.
--
-- DE ONDE VEIO
--   A 0133 criou plans, tenant_subscriptions, stripe_webhook_events e
--   subscription_intents com RLS ligada, sem policy e sem grant para anon nem
--   authenticated, e deixou no cabecalho o que cada uma precisa. Esta migration
--   escreve exatamente isso, e nada de escrita: toda escrita das quatro e do
--   webhook e das edge functions, com service_role, que nao passa por policy.
--
-- O DESENHO, TABELA A TABELA
--   - plans: leitura publica. anon so ve plano a venda (active); authenticated
--     ve todos. Ver a secao 1 para o porque da diferenca.
--   - tenant_subscriptions: so o Diretor do tenant do JWT le, e so a do proprio
--     escritorio. Nao-Diretor nao le nem a propria: a faixa de "Pagamento
--     falhou" que a equipe ve sai de public.my_tenant_access() (0134), que
--     entrega o prazo e nao o resto da linha.
--   - subscription_intents: so a equipe do produto (is_platform_admin), como
--     product_leads (0112). Dado pessoal de quem ainda nao e cliente.
--   - stripe_webhook_events: nada. Nem grant, nem policy (secao 4).
--
-- POR QUE GRANT E POLICY, OS DOIS
--   Regra da 0007: RLS sem GRANT da "permission denied"; GRANT sem RLS entrega
--   a tabela. O grant aqui e SO de SELECT, para que uma escrita tentada por
--   authenticated morra no privilegio (42501 sem passar pela RLS), e nao numa
--   policy que alguem um dia alargue sem perceber que ela era a unica barreira.

-- 1. plans --------------------------------------------------------------------
--
-- POR QUE anon FILTRA active E authenticated NAO
--   anon e a vitrine da LP: plano retirado de venda nao tem o que fazer la, e
--   mostrar ao mundo um plano que o Checkout vai recusar so convida a pergunta
--   "por que nao consigo assinar este?". authenticated precisa de todos: a
--   assinatura antiga aponta para plano desativado (a FK continua valendo, 0133)
--   e a tela de Assinatura do Diretor le o nome e o limite DELE. Filtrar active
--   para authenticated quebraria essa tela no dia do primeiro reajuste.
--   Nenhuma coluna de plans e sensivel: nome, limite, ordem e as lookup keys do
--   Stripe, que sao rotulo de preco e nao credencial (sem a chave secreta, uma
--   lookup key nao abre nada). Por isso o grant e da tabela inteira.
--
-- O filtro de active para anon NAO e controle de seguranca, e nao pode virar:
-- quem abre o Checkout e a edge function, e e ela que precisa recusar plano
-- inativo do lado do servidor.

grant select on table public.plans to anon, authenticated;

create policy plans_select_anon_active
  on public.plans
  for select
  to anon
  using (active);

comment on policy plans_select_anon_active on public.plans is
  'Vitrine da LP: visitante sem login ve so plano a venda. Nao e barreira de seguranca (nada em plans e sensivel); quem recusa plano inativo no Checkout e a edge function.';

create policy plans_select_authenticated
  on public.plans
  for select
  to authenticated
  using (true);

comment on policy plans_select_authenticated on public.plans is
  'Catalogo inteiro para quem esta logado, inclusive plano desativado: a assinatura antiga continua apontando para ele e o Diretor precisa ler o nome e o limite do proprio plano. Tabela global, sem tenant_id (0133): nao ha escritorio para isolar.';

-- 2. tenant_subscriptions -----------------------------------------------------
--
-- Mesmo criterio das telas so-de-Diretor (0012): tenant do JWT e
-- is_tenant_director(), que ja embute colaborador active no tenant do JWT. Os
-- dois termos sao necessarios e nenhum sobra: so o tenant deixaria a equipe
-- inteira ler ids do Stripe e datas de cobranca; so o Diretor, sem o tenant,
-- leria a assinatura de todo escritorio.
--
-- Escritorio suspenso: sem tenant_id no token (0134), auth_tenant_id() e null e
-- esta policy nao casa nada, nem para o Diretor. E de proposito - a tela de
-- suspenso le my_tenant_access(), que nao depende do token.

grant select on table public.tenant_subscriptions to authenticated;

create policy tenant_subscriptions_select_director
  on public.tenant_subscriptions
  for select
  to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.is_tenant_director())
  );

comment on policy tenant_subscriptions_select_director on public.tenant_subscriptions is
  'So o Diretor (colaborador active com funcao director) do escritorio do JWT le, e so a assinatura desse escritorio. Sem policy de escrita e sem grant de escrita: status escrito por tela seria escritorio se dando active sozinho. Quem escreve e o webhook do Stripe, com service_role.';

-- 3. subscription_intents -----------------------------------------------------
--
-- Mesmo cuidado de product_leads (0112): nome e e-mail de quem preencheu o
-- formulario e ainda nao e cliente de ninguem. Nao e dado de escritorio, e
-- Diretor de escritorio nao casa a clausula. A coluna tenant_id desta tabela
-- NAO e de isolamento (0133): e o rastro de qual formulario virou qual
-- escritorio, e por isso a policy nao pergunta por ela - perguntar daria ao
-- Diretor o e-mail e os termos aceitos por quem assinou, que hoje so a equipe
-- do produto precisa ver.

grant select on table public.subscription_intents to authenticated;

create policy subscription_intents_select_platform
  on public.subscription_intents
  for select
  to authenticated
  using ((select public.is_platform_admin()));

comment on policy subscription_intents_select_platform on public.subscription_intents is
  'So a equipe do produto (public.platform_admins) le, como product_leads. Colaborador de escritorio - inclusive Diretor do escritorio que o formulario virou - le zero linha. Escrita so pelas edge functions, com service_role.';

-- 4. stripe_webhook_events ----------------------------------------------------
--
-- Nada, e isso e a policy: sem grant e sem policy, igual a public_endpoint_hits
-- (0027). So a edge function do webhook le e escreve. O revoke repete o da 0133
-- para quem ler so esta migration nao precisar procurar a outra.

revoke all on table public.stripe_webhook_events from anon, authenticated;

-- 5. Funcoes da 0134 ----------------------------------------------------------
--
-- Conferidas, e repetidas aqui para a fotografia de privilegio da feature ficar
-- num lugar so:
--   - tenant_access_state(uuid) recebe um tenant QUALQUER e responde o estado
--     dele. Exposta a authenticated, seria oraculo de "este escritorio esta
--     inadimplente?" sobre escritorio alheio. Fica so para service_role (e para
--     o hook e my_tenant_access, que sao definer e chamam como dono).
--   - my_tenant_access() nao recebe parametro e responde sobre auth.uid():
--     authenticated sim, anon nao.

revoke all on function public.tenant_access_state(uuid) from public, anon, authenticated;
grant execute on function public.tenant_access_state(uuid) to service_role;

revoke all on function public.my_tenant_access() from public, anon;
grant execute on function public.my_tenant_access() to authenticated, service_role;
