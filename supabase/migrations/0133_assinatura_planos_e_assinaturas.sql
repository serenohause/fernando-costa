-- Assinatura self-service pela LP, com Stripe: as tabelas.
--
-- DE ONDE VEIO
--   Decisoes do usuario de 26/11/2026 (docs/ARCHITECTURE.md, "Assinatura
--   self-service pela LP"). Escritorio passa a nascer no webhook do Stripe, e
--   o banco precisa saber tres coisas que ate aqui nao existiam: que planos ha,
--   em que pe esta a assinatura de cada escritorio, e quais eventos do Stripe
--   ja foram tratados. Mais uma quarta, de antes de haver escritorio: o
--   formulario da LP que levou ao Checkout.
--
-- TRES DAS QUATRO NAO TEM tenant_id, E CADA UMA POR UM MOTIVO
--   - plans: e dado do PRODUTO, igual para todo escritorio. Uma linha por
--     escritorio seria o mesmo catalogo copiado N vezes, e o primeiro reajuste
--     esqueceria um.
--   - stripe_webhook_events: o evento chega antes de se saber de qual
--     escritorio ele e (o checkout.session.completed e justamente o que CRIA o
--     escritorio), e ninguem alem da edge function le a tabela. Mesmo
--     precedente da 0027 (public_endpoint_hits): sem GRANT, sem leitor.
--   - subscription_intents: quem preencheu o formulario ainda nao tem login nem
--     escritorio. Mesmo precedente da 0112 (product_leads), e pelo mesmo
--     motivo guarda dado pessoal. tenant_id existe, mas NULLABLE: e preenchido
--     quando o pagamento vira escritorio, e serve para rastrear de qual
--     formulario cada escritorio veio.
--   A quarta, tenant_subscriptions, e de escritorio e leva tenant_id como chave
--   primaria: uma assinatura por escritorio, e a PK ja e o indice que comeca
--   por tenant_id.
--
-- O QUE MORA NO STRIPE E O QUE MORA AQUI
--   Preco mora no Stripe (scripts/stripe-setup.mjs). Aqui ficam o limite de
--   usuarios, que o banco precisa para recusar cadastro (0135), e as lookup
--   keys dos precos - estaveis entre o modo de teste e o real, ao contrario do
--   id price_..., e por isso cabem numa migration que roda nos dois ambientes.
--
-- TODA ESCRITA E DO WEBHOOK
--   Nenhuma das quatro tem caminho de escrita pelo cliente. Status de
--   assinatura escrito por tela seria escritorio se dando "active" sozinho.
--
-- RLS: LIGADA E SEM POLICY NENHUMA, E SEM GRANT PARA anon/authenticated
--   Nascem fechadas de proposito (mesmo arranjo da 0006): escrever policy e
--   do rls-guardian. O que cada uma precisa, para ele:
--   - plans: SELECT para anon e authenticated (e vitrine da LP). Sem filtro
--     por `active`: assinatura antiga aponta para plano desativado e o Diretor
--     precisa ler o nome dele.
--   - tenant_subscriptions: SELECT para o Diretor do tenant do JWT, no mesmo
--     criterio das telas so-de-Diretor (public.is_tenant_director()).
--   - subscription_intents: SELECT para public.is_platform_admin().
--   - stripe_webhook_events: nada. Fica sem GRANT nem policy.
--   Escrita em todas: so service_role.

-- 1. Enums --------------------------------------------------------------------
--
-- Convencao do projeto (0001): valor em ingles, rotulo em portugues so na UI.

create type public.subscription_status as enum (
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
  'courtesy'
);

comment on type public.subscription_status is
  'Os oito status de Subscription do Stripe, com o MESMO texto (o webhook copia sem traduzir, e traducao no meio e onde um status novo do Stripe se perderia), mais courtesy: escritorio sem assinatura no Stripe e fora da suspensao (decisao do usuario para o escritorio Fernando Costa). De/para da UI: trialing=Em teste, active=Ativa, past_due=Pagamento falhou, canceled=Cancelada, courtesy=Cortesia. O que cada um significa para o acesso esta em public.tenant_access_state (0134).';

create type public.subscription_interval as enum ('month', 'year');

comment on type public.subscription_interval is
  'Periodicidade da cobranca, com o texto do recurring.interval do Stripe. Anual = dez mensalidades (decisao do usuario).';

create type public.subscription_intent_status as enum ('pending', 'paid', 'expired', 'converted');

comment on type public.subscription_intent_status is
  'Etapa do formulario da LP. pending = enviado, Checkout aberto; paid = Checkout concluido, escritorio ainda nao criado; expired = sessao do Checkout expirou sem pagamento; converted = escritorio criado (tenant_id preenchido). paid e converted sao separados de proposito: se a criacao do escritorio falhar depois do pagamento, a linha fica em paid, e e a lista que alguem precisa olhar.';

-- 2. Planos -------------------------------------------------------------------

create table public.plans (
  key text primary key,
  name text not null,
  -- null = sem limite. Nao e zero nem 9999: "sem limite" precisa ser
  -- distinguivel de "limite alto" para a tela escrever a frase certa.
  max_users integer,
  stripe_lookup_key_monthly text not null,
  stripe_lookup_key_yearly text not null,
  display_order integer not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint plans_key_format check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  constraint plans_name_not_blank check (btrim(name) <> '' and char_length(name) <= 60),
  constraint plans_max_users_positive check (max_users is null or max_users > 0),
  -- Mesmo formato que scripts/stripe-setup.mjs gera: hausone_<plano>_<mensal|anual>.
  -- Fechado para que um erro de digitacao aqui nao aponte em silencio para um
  -- preco que nao existe.
  constraint plans_lookup_monthly_format
    check (stripe_lookup_key_monthly = 'hausone_' || key || '_mensal'),
  constraint plans_lookup_yearly_format
    check (stripe_lookup_key_yearly = 'hausone_' || key || '_anual'),
  constraint plans_lookup_monthly_unique unique (stripe_lookup_key_monthly),
  constraint plans_lookup_yearly_unique unique (stripe_lookup_key_yearly),
  constraint plans_display_order_unique unique (display_order)
);

comment on table public.plans is
  'Catalogo de planos do produto. Tabela GLOBAL, sem tenant_id: e o mesmo catalogo para todo escritorio (ver cabecalho da 0133). Os planos diferem SO no numero de usuarios (decisao do usuario); preco mora no Stripe, achado pelas lookup keys. Escrita por migration; leitura e vitrine (LP e app).';

comment on column public.plans.max_users is
  'Teto de colaboradores com status active, com ou sem login (decisao do usuario). null = sem limite. Aplicado por public.enforce_collaborator_seat_limit (0135). Nao conferido contra metadata.max_users do produto no Stripe: e o banco que recusa, e o metadata e so espelho para quem olha o painel do Stripe.';

comment on column public.plans.active is
  'Plano a venda. Falso tira da vitrine sem quebrar quem ja assina: a FK de tenant_subscriptions continua valendo.';

create trigger plans_set_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

insert into public.plans (key, name, max_users, stripe_lookup_key_monthly, stripe_lookup_key_yearly, display_order)
values
  ('essencial',    'Essencial',    5,    'hausone_essencial_mensal',    'hausone_essencial_anual',    1),
  ('profissional', 'Profissional', 15,   'hausone_profissional_mensal', 'hausone_profissional_anual', 2),
  ('escritorio',   'Escritório',   null, 'hausone_escritorio_mensal',   'hausone_escritorio_anual',   3);

alter table public.plans enable row level security;
revoke all on table public.plans from anon, authenticated;
grant all on table public.plans to service_role;

-- 3. Assinatura do escritorio -------------------------------------------------

create table public.tenant_subscriptions (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  plan_key text references public.plans (key) on update cascade on delete restrict,
  status public.subscription_status not null,
  billing_interval public.subscription_interval,

  stripe_customer_id text,
  stripe_subscription_id text,

  trial_end timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,

  -- Quando o pagamento falhou PELA PRIMEIRA VEZ nesta sequencia. O webhook so
  -- preenche se estiver vazio e limpa quando a assinatura volta a active: e
  -- daqui que contam os 7 dias de tolerancia, e uma segunda falha no meio
  -- deles nao pode zerar o relogio.
  past_due_since timestamptz,
  -- canceled_at e ended_at sao os dois campos do Stripe, e nao sao a mesma
  -- coisa: canceled_at e quando alguem pediu o cancelamento (pode ser "no fim
  -- do periodo"); ended_at e quando a assinatura deixou de valer. Os 90 dias
  -- de guarda contam do ended_at.
  canceled_at timestamptz,
  ended_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Cortesia nao passa pelo Stripe; todo o resto passa, e sem os ids o portal
  -- de pagamento e o webhook nao teriam o que achar.
  constraint tenant_subscriptions_courtesy_has_no_stripe
    check (status <> 'courtesy' or (stripe_subscription_id is null and billing_interval is null)),
  constraint tenant_subscriptions_paid_has_stripe
    check (
      status = 'courtesy'
      or (plan_key is not null
          and billing_interval is not null
          and stripe_customer_id is not null
          and stripe_subscription_id is not null)
    ),
  -- Sem esta data o prazo de tolerancia nao tem de onde contar, e a funcao de
  -- acesso teria que adivinhar. Melhor o webhook falhar alto.
  constraint tenant_subscriptions_past_due_has_since
    check (status not in ('past_due', 'unpaid') or past_due_since is not null),
  constraint tenant_subscriptions_canceled_has_end
    check (status <> 'canceled' or ended_at is not null),
  constraint tenant_subscriptions_customer_format
    check (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,250}$'),
  constraint tenant_subscriptions_subscription_format
    check (stripe_subscription_id is null or stripe_subscription_id ~ '^sub_[A-Za-z0-9]{1,250}$'),
  constraint tenant_subscriptions_subscription_unique unique (stripe_subscription_id)
);

comment on table public.tenant_subscriptions is
  'Assinatura do escritorio, uma por tenant (tenant_id e a PK). Espelho do Subscription do Stripe, escrito so pelo webhook com service_role; o Stripe e a fonte da verdade e esta linha e o que o banco consulta sem sair para a rede. Escritorio SEM linha aqui e escritorio criado por comando antes desta feature, e continua com acesso e sem limite (ver 0134 e 0135). Cortesia (status courtesy) e linha sem Stripe, fora da suspensao e sem limite. Apagar o tenant leva a assinatura junto.';

comment on column public.tenant_subscriptions.plan_key is
  'Plano assinado. Nulo so em cortesia, e cortesia nao tem limite de usuarios.';

comment on column public.tenant_subscriptions.cancel_at_period_end is
  'Cancelamento pedido no portal do Stripe e ainda nao efetivado. O status continua active ate current_period_end; a tela mostra "Cancelada no fim do periodo".';

-- O webhook acha o escritorio pelo customer (eventos de fatura nao trazem a
-- subscription em todo caso).
create index tenant_subscriptions_customer_idx on public.tenant_subscriptions (stripe_customer_id);

create trigger tenant_subscriptions_set_updated_at
  before update on public.tenant_subscriptions
  for each row execute function public.set_updated_at();

alter table public.tenant_subscriptions enable row level security;
revoke all on table public.tenant_subscriptions from anon, authenticated;
grant all on table public.tenant_subscriptions to service_role;

-- 4. Eventos do Stripe ja tratados --------------------------------------------

create table public.stripe_webhook_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text,
  error text,

  constraint stripe_webhook_events_id_format check (id ~ '^evt_[A-Za-z0-9]{1,250}$'),
  constraint stripe_webhook_events_type_format check (type ~ '^[a-z0-9_.]{1,100}$'),
  constraint stripe_webhook_events_result_values
    check (result is null or result in ('processed', 'ignored', 'failed')),
  constraint stripe_webhook_events_processed_has_result
    check ((processed_at is null) = (result is null)),
  constraint stripe_webhook_events_error_len check (error is null or char_length(error) <= 2000)
);

comment on table public.stripe_webhook_events is
  'Idempotencia do webhook do Stripe. O Stripe reentrega o mesmo evento (timeout, retry, reenvio manual) e o checkout.session.completed CRIA escritorio: tratar duas vezes seria dois escritorios para um pagamento. A edge function insere o id antes de agir; conflito na PK = ja visto. Tabela GLOBAL, sem tenant_id (ver cabecalho da 0133), sem GRANT para anon nem authenticated e sem policy: so service_role le e escreve. O payload NAO e guardado - traz e-mail e nome de quem pagou, e o Stripe ja o guarda.';

comment on column public.stripe_webhook_events.result is
  'processed = agiu; ignored = tipo de evento que nao interessa, ou evento mais velho que o estado ja gravado; failed = deu erro e o Stripe vai reentregar. Linha em failed e reprocessada na reentrega, e por isso processed_at e result andam juntos.';

-- A unica leitura alem da PK: "o que falhou recentemente".
create index stripe_webhook_events_result_received_idx
  on public.stripe_webhook_events (result, received_at desc);

alter table public.stripe_webhook_events enable row level security;
revoke all on table public.stripe_webhook_events from anon, authenticated;
grant all on table public.stripe_webhook_events to service_role;

-- 5. Intencao de assinatura (o formulario da LP) ------------------------------

create table public.subscription_intents (
  id uuid primary key default gen_random_uuid(),
  office_name text not null,
  contact_name text not null,
  email extensions.citext not null,
  plan_key text not null references public.plans (key) on update cascade on delete restrict,
  billing_interval public.subscription_interval not null,

  -- Qual texto dos termos a pessoa aceitou, e quando. A versao e o que permite
  -- responder "o que ela aceitou?" depois que os termos mudarem.
  terms_version text not null,
  terms_accepted_at timestamptz not null,

  stripe_checkout_session_id text,
  stripe_customer_id text,
  status public.subscription_intent_status not null default 'pending',
  tenant_id uuid references public.tenants (id) on delete set null,

  paid_at timestamptz,
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint subscription_intents_office_name_len
    check (btrim(office_name) <> '' and char_length(office_name) <= 160),
  constraint subscription_intents_contact_name_len
    check (btrim(contact_name) <> '' and char_length(contact_name) <= 120),
  -- citext: regex com ~*, nunca ~ (ver 0001 e 0112).
  constraint subscription_intents_email_format
    check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint subscription_intents_email_len check (char_length(email) <= 254),
  constraint subscription_intents_terms_version_format
    check (terms_version ~ '^[A-Za-z0-9._-]{1,40}$'),
  constraint subscription_intents_checkout_format
    check (stripe_checkout_session_id is null or stripe_checkout_session_id ~ '^cs_[A-Za-z0-9_]{1,250}$'),
  constraint subscription_intents_customer_format
    check (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,250}$'),
  constraint subscription_intents_checkout_unique unique (stripe_checkout_session_id),
  -- A data da conversao, e nao o tenant_id, porque o tenant_id vira nulo
  -- quando o escritorio e apagado (90 dias depois do cancelamento) e a venda
  -- continua tendo acontecido.
  constraint subscription_intents_converted_has_converted_at
    check ((status = 'converted') = (converted_at is not null)),
  constraint subscription_intents_paid_has_paid_at
    check (status not in ('paid', 'converted') or paid_at is not null)
);

comment on table public.subscription_intents is
  'Formulario da LP antes do pagamento: quem quer assinar, que plano, que termos aceitou, e qual sessao do Stripe Checkout isso abriu. Sem tenant_id obrigatorio: quem preencheu ainda nao tem escritorio (mesmo precedente da 0112, product_leads). Guarda dado pessoal. Escrita so pelas edge functions com service_role; leitura so service_role e equipe do produto (is_platform_admin). tenant_id e preenchido na conversao e vira nulo se o escritorio for apagado - a linha fica como historico de venda, mas um converted cujo tenant sumiu continua contando como venda feita.';

comment on column public.subscription_intents.tenant_id is
  'Escritorio que este formulario virou. Nulo ate a conversao. Unica coluna de tenant desta tabela, e nao e de isolamento: ninguem de escritorio le esta tabela.';

create index subscription_intents_status_created_idx
  on public.subscription_intents (status, created_at desc);
create index subscription_intents_email_idx on public.subscription_intents (email);
create index subscription_intents_tenant_created_idx
  on public.subscription_intents (tenant_id, created_at)
  where tenant_id is not null;

create trigger subscription_intents_set_updated_at
  before update on public.subscription_intents
  for each row execute function public.set_updated_at();

alter table public.subscription_intents enable row level security;
revoke all on table public.subscription_intents from anon, authenticated;
grant all on table public.subscription_intents to service_role;

-- 6. Escritorio Fernando Costa: cortesia --------------------------------------
--
-- Decisao do usuario: sem Stripe e fora da suspensao. Achado pelo slug, que e
-- como o resto do repo o identifica (scripts/import-base44.mjs), e nao por
-- uuid: o uuid e outro em cada banco.
--
-- Em DEV este insert nao acha ninguem e nao faz nada: la so existem os
-- escritorios de teste (supabase/seed/tenants.mjs), e eles ficam SEM linha de
-- assinatura de proposito. Sem linha = acesso ok e sem limite, que e o
-- comportamento de escritorio criado antes desta feature - exatamente o que os
-- seeds e os testes existentes esperam. E o seed do modulo 1 apaga e recria
-- esses tenants: uma linha posta aqui sumiria no primeiro `npm run seed`
-- (cascade) e o ambiente mudaria de comportamento sem ninguem ter pedido. Teste
-- que precise de assinatura cria a propria, dentro da transacao.

insert into public.tenant_subscriptions (tenant_id, status)
select t.id, 'courtesy'
  from public.tenants t
 where t.slug = 'fernando-costa'
on conflict (tenant_id) do nothing;
