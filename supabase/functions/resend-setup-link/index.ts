/*
  resend-setup-link — "Mandar o link de novo" (prototypes/assinatura.html,
  telas 4 e 5).

  PORTA PÚBLICA, verify_jwt = false: quem pede ainda não tem senha, então não
  tem sessão. O que segura a porta:
    1. dois limites contados no banco (0027): por origem, e por e-mail (com
       hash, para public_endpoint_hits não guardar endereço). O segundo é o que
       impede de usar a porta para encher a caixa de alguém trocando de IP;
    2. o recorte de public.subscription_setup_link_target (0139/0140): só o
       Diretor nascido por assinatura que ainda não escolheu a senha (marca
       user_metadata.senha_provisoria, que a tela de criar senha apaga). Para
       qualquer outro e-mail, nada sai;
    3. a resposta é a MESMA nos dois casos, { status: 'sent' }, e o envio
       corre depois da resposta (EdgeRuntime.waitUntil), para o tempo de
       resposta também não contar quem é cliente. A tela diz "Se o e-mail tiver
       conta no HausOne, o link chega em alguns minutos" (tela 5).

  O e-mail sai pelo Supabase Auth (_shared/setup-link.ts), que ainda não tem
  SMTP próprio: hoje o envio pode falhar, e a falha vai só para o log.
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
import { enforceRateLimit } from '../_shared/rate-limit.ts'
import { sendSetupLink } from '../_shared/setup-link.ts'
import { serviceClient } from '../_shared/supabase.ts'

const FN = 'resend-setup-link'

const BodySchema = z.object({
  email: z.email().max(254).transform((v) => v.trim().toLowerCase()),
})

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse(req)

  try {
    assertPost(req)
    const admin = serviceClient()

    await enforceRateLimit(req, admin, { limit: 5, windowSeconds: 600, scope: FN })

    const parsed = BodySchema.safeParse(await readJsonBody(req))
    if (!parsed.success) throw new HttpError(400, 'invalid_field', 'Informe um e-mail válido.')
    const email = parsed.data.email

    /* 3 por hora por endereço. O Auth ainda tem o dele (um pedido por minuto
       por e-mail), mas esse responde com erro, e erro aqui viraria oráculo. */
    await enforceRateLimit(req, admin, {
      limit: 3,
      windowSeconds: 3600,
      scope: `${FN}-email`,
      identidade: `email:${await sha256Hex(email)}`,
    })

    const work = (async () => {
      const { data: userId, error } = await admin.rpc('subscription_setup_link_target', { p_email: email })
      if (error) {
        console.error(`[${FN}] conferir alvo: ${error.code} ${error.message}`)
        return
      }
      if (!userId) return
      const sent = await sendSetupLink(admin, email)
      if (!sent.ok) console.error(`[${FN}] link nao saiu (user ${userId}): ${sent.reason}`)
      else console.log(`[${FN}] link reenviado (user ${userId})`)
    })()

    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(work)
    else await work

    return jsonResponse(req, { status: 'sent' })
  } catch (error) {
    return errorResponse(req, error, FN)
  }
})
