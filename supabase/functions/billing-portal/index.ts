/*
  billing-portal — abre o portal do cliente do Stripe para o Diretor
  (prototypes/assinatura.html: "Gerenciar pagamento" na tela 6, "Regularizar
  pagamento" na tela 8).

  verify_jwt = true, e o usuário é conferido de novo contra o Auth
  (requireUser). Só Diretor `active`.

  O ESCRITÓRIO SAI DO VÍNCULO, NÃO DO CLAIM DO JWT
    Escritório suspenso recebe token SEM tenant_id (0134), e é justamente o
    Diretor do suspenso quem mais precisa desta função: é por aqui que ele
    paga. Então o tenant é escolhido pela mesma regra do hook do JWT e de
    my_tenant_access() (vínculo mais antigo em tenant_users), e a função de
    Diretor é conferida em collaborators naquele tenant. Nada do corpo decide.

  O QUE O PORTAL DEIXA FAZER mora na configuração dele (metadata
  hausone=portal, scripts/stripe-setup.mjs): trocar cartão, ver faturas, mudar
  de plano, cancelar no fim do período. Nada disso é refeito aqui; o que mudar
  volta pelo webhook.

  return_url: <APP_URL>/Settings?section=subscription.
*/

import {
  assertPost,
  errorResponse,
  HttpError,
  jsonResponse,
  preflightResponse,
} from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/rate-limit.ts'
import { appUrl } from '../_shared/setup-link.ts'
import { stripeRequest } from '../_shared/stripe.ts'
import { requireUser, serviceClient } from '../_shared/supabase.ts'

const FN = 'billing-portal'

async function portalConfigurationId(): Promise<string> {
  const list = await stripeRequest('GET', 'billing_portal/configurations', { active: 'true', limit: 100 })
  const config = (list.data ?? []).find((c: { metadata?: Record<string, string> }) => c.metadata?.hausone === 'portal')
  if (!config) throw new Error('configuracao do portal (metadata hausone=portal) nao encontrada no Stripe')
  return config.id
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse(req)

  try {
    assertPost(req)
    const admin = serviceClient()
    const user = await requireUser(req, admin)

    await enforceRateLimit(req, admin, { limit: 10, windowSeconds: 300, scope: FN, identidade: `user:${user.id}` })

    const { data: link, error: linkError } = await admin
      .from('tenant_users')
      .select('tenant_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (linkError) {
      console.error(`[${FN}] ler vinculo: ${linkError.code} ${linkError.message}`)
      throw new HttpError(500, 'internal_error', 'Não foi possível verificar a permissão.')
    }

    const FORBIDDEN = new HttpError(403, 'forbidden', 'Só o Diretor do escritório gerencia a assinatura.')
    if (!link) throw FORBIDDEN

    const { data: collaborator, error: collabError } = await admin
      .from('collaborators')
      .select('id')
      .eq('tenant_id', link.tenant_id)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .eq('role', 'director')
      .maybeSingle()
    if (collabError) {
      console.error(`[${FN}] ler colaborador: ${collabError.code} ${collabError.message}`)
      throw new HttpError(500, 'internal_error', 'Não foi possível verificar a permissão.')
    }
    if (!collaborator) throw FORBIDDEN

    const { data: sub, error: subError } = await admin
      .from('tenant_subscriptions')
      .select('status, stripe_customer_id')
      .eq('tenant_id', link.tenant_id)
      .maybeSingle()
    if (subError) {
      console.error(`[${FN}] ler assinatura: ${subError.code} ${subError.message}`)
      throw new HttpError(500, 'internal_error', 'Não foi possível abrir o portal agora.')
    }
    if (!sub || sub.status === 'courtesy' || !sub.stripe_customer_id) {
      throw new HttpError(409, 'no_subscription', 'Este escritório não tem assinatura no Stripe.')
    }

    let session
    try {
      session = await stripeRequest('POST', 'billing_portal/sessions', {
        customer: sub.stripe_customer_id,
        configuration: await portalConfigurationId(),
        locale: 'pt-BR',
        return_url: `${appUrl()}/Settings?section=subscription`,
      })
    } catch (error) {
      console.error(`[${FN}] criar sessao do portal: ${(error as Error).message}`)
      throw new HttpError(502, 'portal_unavailable', 'Não foi possível abrir o portal agora. Tente de novo em instantes.')
    }

    return jsonResponse(req, { url: session.url })
  } catch (error) {
    return errorResponse(req, error, FN)
  }
})
