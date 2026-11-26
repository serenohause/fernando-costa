-- Assinatura: incomplete conta como grace por 48h, e nao para sempre.
--
-- DE ONDE VEIO
--   A 0134 tratava incomplete como grace sem prazo, confiando que o Stripe
--   expira o primeiro pagamento pendente em ~23h e manda
--   customer.subscription.updated com incomplete_expired. Se esse evento se
--   perder (webhook fora do ar alem das retentativas, endpoint trocado, evento
--   descartado por erro), a linha fica incomplete e o escritorio fica com
--   acesso completo sem nunca ter pago. O banco precisa de um teto proprio.
--
-- O PRAZO: 48h
--   O dobro do que o Stripe da. Folga para webhook atrasado e fuso, e curto o
--   bastante para nao virar mes gratis.
--
-- O RELOGIO: updated_at, e nao created_at
--   tenant_subscriptions tem UMA linha por escritorio (tenant_id e a PK). Quem
--   cancelou e assina de novo REUSA a linha: a assinatura nova nasce
--   incomplete numa linha com created_at de meses atras. Com created_at, esse
--   escritorio cairia em suspended no mesmo segundo em que entrou em
--   incomplete, sem as horas de 3DS/boleto que o Stripe da. updated_at e
--   carimbado pelo gatilho set_updated_at em toda escrita, inclusive na que
--   poe o status em incomplete.
--   O custo, aceito: updated_at mede a ULTIMA escrita, e nao a entrada no
--   status. Webhook que reescreve a linha ainda incomplete empurra o prazo.
--   Isso so acontece enquanto o Stripe manda eventos dessa assinatura, e ele
--   para de mandar quando ela expira - que e exatamente o caso que esta
--   migration fecha. O teto real e "48h depois do ultimo evento", e evento
--   duplicado nao conta (stripe_webhook_events, 0133).
--
-- Nada mais muda: mesma assinatura, mesmo grant, mesmo corpo fora do ramo de
-- incomplete (conferido contra a 0134).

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
    when s.status = 'incomplete' then
      case when now() <= s.updated_at + interval '48 hours' then 'grace' else 'suspended' end
    when s.status = 'canceled' then
      case when s.ended_at > now() then 'ok' else 'suspended' end
    else 'suspended'
  end
  from (select p_tenant_id as id) t
  left join public.tenant_subscriptions s on s.tenant_id = t.id;
$$;

comment on function public.tenant_access_state(uuid) is
  'Estado de acesso do escritorio, lido de tenant_subscriptions: ok | grace | suspended. A REGRA: (1) SEM linha de assinatura = ok - escritorio criado por comando antes da assinatura existir nao pode cair por causa dela; (2) courtesy, trialing, active = ok (cancel_at_period_end continua active ate o fim do periodo); (3) past_due e unpaid = grace ate 7 dias depois de past_due_since, suspended depois - unpaid entra na mesma conta porque a regua de retentativa do Stripe pode chegar a unpaid antes dos 7 dias, e a tolerancia prometida e de 7 dias; (4) incomplete = grace ate 48h depois de updated_at, suspended depois (0138): o Stripe expira sozinho em 23h e manda incomplete_expired, e o prazo cobre o evento perdido; updated_at e nao created_at porque a linha e reusada quando o escritorio assina de novo; (5) canceled = suspended quando ended_at ja passou (os 90 dias de guarda contam dali, mas sem acesso); (6) incomplete_expired e paused = suspended. grace tem acesso completo; e so o aviso. Usada pelo custom_access_token_hook. SECURITY INVOKER e sem EXECUTE para anon/authenticated: quem chama e o hook (definer) e o service_role.';

revoke all on function public.tenant_access_state(uuid) from public, anon, authenticated;
grant execute on function public.tenant_access_state(uuid) to service_role;
