/*
  start-subscription — o formulário da LP (prototypes/assinatura.html, tela 2)
  vira um Stripe Checkout.

  PORTA PÚBLICA, verify_jwt = false, no desenho de capture-lead: quem preenche
  não tem login. O que segura a porta:
    1. limite de requisições por origem contado no banco (0027);
    2. corpo recortado pelo schema abaixo, com teto de 64 KB (readJsonBody);
    3. toda escrita com service_role, em tabela sem policy de escrita (0133/0136);
    4. o plano é conferido AQUI: plano inexistente ou fora de venda é recusado
       no servidor (a policy de anon em plans filtra active, mas a 0136 avisa
       que aquilo é vitrine e não barreira);
    5. o preço sai do Stripe pela lookup key do plano, nunca do corpo.

  ESTA FUNÇÃO NÃO CRIA ESCRITÓRIO. Ela grava a intenção e abre o Checkout. Quem
  cria é o stripe-webhook, depois de o Stripe confirmar o cartão.

  E-MAIL QUE JÁ TEM CONTA NO HAUSONE: RECUSADO, COM FRASE GENÉRICA
    E-mail é global no Auth, e um escritório novo para quem já tem conta poria
    a pessoa em dois escritórios (o hook do JWT escolhe o vínculo mais antigo,
    0134) e cobraria uma assinatura que ela não consegue usar. Então não segue
    para o pagamento.

    A resposta é 409 `email_unavailable`, "Se você já tem conta no HausOne,
    entre pelo login." Isso CONFIRMA, para quem pergunta, que o e-mail tem
    conta: não há resposta neutra possível aqui, porque o caminho normal devolve
    a URL do Checkout e o recusado não pode devolver. A única forma neutra seria
    avisar por e-mail, e o projeto ainda não manda e-mail. Aceito porque: o
    cadastro aberto do Auth (disable_signup = false) já responde a mesma
    pergunta para quem souber perguntar; a frase não diz de qual escritório nem
    com que papel; e o limite de requisições abaixo é mais apertado que o do
    lead, o que torna varredura em massa cara. Quando o Resend existir, a troca
    é responder sempre igual e mandar "você já tem conta" por e-mail.

  O QUE VOLTA: { url } do Checkout. A intenção guarda o id da sessão.
*/

import { z } from 'npm:zod@4.6.7'
import {
  assertPost,
  errorResponse,
  HttpError,
  jsonResponse,
  preflightResponse,
  readJsonBody,
} from '../_shared/http.ts'
import { findAuthUserIdByEmail } from '../_shared/provision-tenant.ts'
import { enforceRateLimit } from '../_shared/rate-limit.ts'
import { appUrl } from '../_shared/setup-link.ts'
import { stripeRequest } from '../_shared/stripe.ts'
import { serviceClient } from '../_shared/supabase.ts'

const FN = 'start-subscription'

/* Decisão do usuário: 14 dias de teste com cartão. */
const TRIAL_DAYS = 14

/* Rótulo do intervalo na URL de volta, no mesmo vocabulário das lookup keys. */
const INTERVAL_SLUG = { month: 'mensal', year: 'anual' } as const

const BodySchema = z.object({
  /* Limites iguais aos checks de subscription_intents (0133). */
  office_name: z.string().trim().min(1).max(160),
  contact_name: z.string().trim().min(1).max(120),
  email: z.email().max(254).transform((v) => v.trim().toLowerCase()),
  plan: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  interval: z.enum(['month', 'year']),
  terms_version: z.string().regex(/^[A-Za-z0-9._-]{1,40}$/),
  /* Armadilha de robô, a mesma do formulário de lead (.pote). Gente não vê. */
  observacao_extra: z.string().max(500).optional(),
})

const FRASES: Record<string, string> = {
  office_name: 'Informe o nome do escritório.',
  contact_name: 'Informe o seu nome.',
  email: 'Informe um e-mail válido.',
  plan: 'Escolha um plano.',
  interval: 'Escolha mensal ou anual.',
  terms_version: 'É preciso aceitar os termos para seguir.',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse(req)

  try {
    assertPost(req)
    const admin = serviceClient()

    /* Mais apertado que o do lead (10/min): cada envio válido abre uma sessão
       no Stripe, e a recusa de e-mail com conta é uma pergunta que não deve
       poder ser feita em massa. Quem volta do Checkout sem pagar e tenta de
       novo cabe com folga. */
    await enforceRateLimit(req, admin, { limit: 8, windowSeconds: 600, scope: FN })

    const parsed = BodySchema.safeParse(await readJsonBody(req))
    if (!parsed.success) {
      const campo = String(parsed.error.issues[0]?.path?.[0] ?? '')
      throw new HttpError(400, 'invalid_field', FRASES[campo] ?? 'Um dos campos preenchidos não foi aceito.')
    }
    const body = parsed.data

    if (body.observacao_extra !== undefined && body.observacao_extra.trim() !== '') {
      console.warn(`[${FN}] armadilha de robo preenchida; nada gravado.`)
      throw new HttpError(400, 'invalid_field', 'Um dos campos preenchidos não foi aceito.')
    }

    const { data: plan, error: planError } = await admin
      .from('plans')
      .select('key, active, stripe_lookup_key_monthly, stripe_lookup_key_yearly')
      .eq('key', body.plan)
      .maybeSingle()
    if (planError) {
      console.error(`[${FN}] ler plano: ${planError.code} ${planError.message}`)
      throw new HttpError(500, 'internal_error', 'Não foi possível abrir o pagamento agora.')
    }
    if (!plan || plan.active !== true) {
      throw new HttpError(400, 'plan_unavailable', 'Este plano não está disponível. Escolha outro.')
    }

    if (await findAuthUserIdByEmail(admin, body.email)) {
      throw new HttpError(
        409,
        'email_unavailable',
        'Este e-mail não pode ser usado numa assinatura nova. Se você já tem conta no HausOne, entre pelo login.',
      )
    }

    const lookupKey = body.interval === 'month' ? plan.stripe_lookup_key_monthly : plan.stripe_lookup_key_yearly
    const prices = await stripeRequest('GET', 'prices', { 'lookup_keys[]': lookupKey, active: 'true', limit: 1 })
    const price = prices.data?.[0]
    if (!price || price.recurring?.interval !== body.interval) {
      console.error(`[${FN}] preco ativo nao encontrado para ${lookupKey}`)
      throw new HttpError(500, 'internal_error', 'Não foi possível abrir o pagamento agora.')
    }

    const { data: intent, error: intentError } = await admin
      .from('subscription_intents')
      .insert({
        office_name: body.office_name,
        contact_name: body.contact_name,
        email: body.email,
        plan_key: plan.key,
        billing_interval: body.interval,
        terms_version: body.terms_version,
        terms_accepted_at: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (intentError) {
      /* code e message; nunca details (traz a linha: nome e e-mail). */
      console.error(`[${FN}] gravar intencao: ${intentError.code} ${intentError.message}`)
      if (intentError.code === '23514') {
        throw new HttpError(400, 'invalid_field', 'Confira os dados: escritório, nome e e-mail são obrigatórios.')
      }
      throw new HttpError(500, 'internal_error', 'Não foi possível abrir o pagamento agora.')
    }

    const base = appUrl()
    const cancelUrl = new URL('/lp/assinar/', base)
    cancelUrl.searchParams.set('plano', plan.key)
    cancelUrl.searchParams.set('ciclo', INTERVAL_SLUG[body.interval])
    cancelUrl.searchParams.set('checkout', 'cancelado')

    let session
    try {
      session = await stripeRequest(
        'POST',
        'checkout/sessions',
        {
          mode: 'subscription',
          line_items: [{ price: price.id, quantity: 1 }],
          subscription_data: {
            trial_period_days: TRIAL_DAYS,
            metadata: { intent_id: intent.id, plan_key: plan.key },
          },
          payment_method_collection: 'always',
          customer_email: body.email,
          locale: 'pt-BR',
          tax_id_collection: { enabled: 'true' },
          metadata: { intent_id: intent.id },
          client_reference_id: intent.id,
          /* {CHECKOUT_SESSION_ID} é marcador do Stripe, trocado por ele. */
          success_url: `${base}/assinatura/confirmada?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: cancelUrl.toString(),
        },
        { idempotencyKey: `checkout-${intent.id}` },
      )
    } catch (error) {
      console.error(`[${FN}] criar checkout: ${(error as Error).message}`)
      /* A intenção não chegou ao Stripe: não fica de lixo pendente. */
      await admin.from('subscription_intents').delete().eq('id', intent.id)
      throw new HttpError(502, 'payment_unavailable', 'Não foi possível abrir o pagamento agora. Tente de novo em instantes.')
    }

    const { error: updateError } = await admin
      .from('subscription_intents')
      .update({ stripe_checkout_session_id: session.id })
      .eq('id', intent.id)
    if (updateError) {
      /* O webhook acha a intenção pelo metadata.intent_id mesmo sem isto; não
         vale derrubar quem já está a um clique do pagamento. */
      console.error(`[${FN}] gravar id da sessao: ${updateError.code} ${updateError.message}`)
    }

    if (typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) {
      console.error(`[${FN}] sessao sem url esperada`)
      throw new HttpError(502, 'payment_unavailable', 'Não foi possível abrir o pagamento agora.')
    }

    return jsonResponse(req, { url: session.url })
  } catch (error) {
    return errorResponse(req, error, FN)
  }
})
