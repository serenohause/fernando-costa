import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge-functions'
import { authKeys, useCurrentCollaborator, useCurrentTenant, useSession } from '@/features/auth/hooks'
import { nextPlanOf, seatLimitReached, tenantAccessFromToken, type SeatLimit } from './model'
import type { MyTenantAccess, Plan, TenantAccess, TenantSubscription } from './types'

/*
  TODA LEITURA E CHAMADA DA ASSINATURA NO APP (prototypes/assinatura.html,
  telas 5 a 9). Quem escreve assinatura é só o webhook do Stripe; daqui só se
  lê, se abre o portal e se pede o link de criar senha de novo.
*/

export const subscriptionKeys = {
  all: ['subscription'] as const,
  mine: () => [...subscriptionKeys.all, 'mine'] as const,
  plans: () => [...subscriptionKeys.all, 'plans'] as const,
  activeSeats: () => [...subscriptionKeys.all, 'active-seats'] as const,
  access: () => [...subscriptionKeys.all, 'access'] as const,
}

/* ── O estado de acesso ──────────────────────────────────────────────────── */

/* O claim do token da sessão: 'ok' | 'grace' | 'suspended', ou null (sem
   vínculo, ou token emitido antes da 0134). */
export function useTenantAccessClaim(): TenantAccess | null {
  const session = useSession().data
  return tenantAccessFromToken(session?.access_token)
}

/*
  public.my_tenant_access() (0134): nome do escritório, motivo, prazos e se
  quem pergunta é Diretor. É a única leitura que funciona com o escritório
  suspenso (sem tenant_id no token a RLS nega tudo), e é a que dá à equipe
  inteira o prazo da faixa de pagamento falhou.
*/
export function useMyTenantAccess(enabled: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.access(),
    enabled,
    queryFn: async (): Promise<MyTenantAccess | null> => {
      const { data, error } = await supabase.rpc('my_tenant_access')
      if (error) throw error
      return (data?.[0] as MyTenantAccess | undefined) ?? null
    },
  })
}

/*
  O TOKEN SÓ MUDA NA PRÓXIMA EMISSÃO. Suspender e regularizar valem quando o
  hook do JWT roda de novo, e o token vive até uma hora. Então quem acabou de
  pagar precisa de refresh — sem isto, "basta recarregar a página" (tela 8)
  seria mentira por até uma hora.
*/
export function useRefreshTenantAccess() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.auth.refreshSession()
      if (error) throw error
      return data.session
    },
    onSuccess: (session) => {
      if (session) queryClient.setQueryData(authKeys.session(), session)
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all })
    },
  })
}

/*
  QUANDO O CLAIM MUDA, TODO DADO EM CACHE FOI LIDO COM O TOKEN ANTERIOR.
  Suspenso → ok é o caso que importa: o colaborador foi lido com um token sem
  tenant_id, a RLS devolveu nada, e o cache diria "sem colaborador" (tela de
  acesso pendente) até alguém recarregar. Invalidar tudo, menos a própria
  sessão, faz o app reler com o token novo.
*/
export function useInvalidateOnAccessChange(claim: TenantAccess | null) {
  const queryClient = useQueryClient()
  const previous = useRef(claim)
  useEffect(() => {
    if (previous.current === claim) return
    previous.current = claim
    void queryClient.invalidateQueries({
      predicate: (query) => !(query.queryKey[0] === 'auth' && query.queryKey[1] === 'session'),
    })
  }, [claim, queryClient])
}

/* ── A assinatura do escritório (só Diretor lê: policy da 0136) ─────────── */

export function useMySubscription(enabled: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.mine(),
    enabled,
    queryFn: async (): Promise<TenantSubscription | null> => {
      const { data, error } = await supabase
        .from('tenant_subscriptions')
        .select('*, plan:plans(key, name, max_users, display_order, active)')
        .maybeSingle()
      if (error) throw error
      return (data as TenantSubscription | null) ?? null
    },
  })
}

export function usePlans(enabled: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.plans(),
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<Plan[]> => {
      const { data, error } = await supabase
        .from('plans')
        .select('key, name, max_users, display_order, active')
        .order('display_order', { ascending: true })
      if (error) throw error
      return data ?? []
    },
  })
}

/* Colaboradores em atividade, com ou sem login: a conta do limite (0135). */
export function useActiveSeatCount(enabled: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.activeSeats(),
    enabled,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from('collaborators')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active')
      if (error) throw error
      return count ?? 0
    },
  })
}

/*
  O LIMITE DO PLANO, PARA AS TELAS DE EQUIPE. Só o Diretor cadastra e aprova
  (RLS de collaborators), e só ele lê a assinatura, então só para ele isto
  liga. `limit` é null quando não há limite a mostrar (sem assinatura,
  cortesia, plano sem teto, ou ainda carregando): nesse caso a tela segue e o
  banco é quem recusa, se for o caso.
*/
export function useSeatLimit(): { full: boolean; limit: SeatLimit | null } {
  const isDirector = useCurrentCollaborator().data?.role === 'director'
  const sub = useMySubscription(isDirector).data ?? null
  const plans = usePlans(isDirector).data ?? []
  const active = useActiveSeatCount(isDirector).data
  const officeName = useCurrentTenant().data?.name ?? 'escritório'

  const full = seatLimitReached(sub, active)
  if (!sub?.plan || sub.plan.max_users == null || active === undefined) return { full, limit: null }
  return {
    full,
    limit: {
      officeName,
      planName: sub.plan.name,
      maxUsers: sub.plan.max_users,
      activeCount: active,
      nextPlan: nextPlanOf(sub.plan, plans),
    },
  }
}

/* ── Portal do Stripe e reenvio do link ─────────────────────────────────── */

/*
  Devolve a URL do portal. Quem chama abre a aba (ver openInNewTab): a aba
  precisa nascer no clique, antes da rede, senão o bloqueador de pop-up do
  navegador a recusa.
*/
export function useBillingPortal() {
  return useMutation({
    mutationFn: async () => {
      const { url } = await invokeEdgeFunction<{ url: string }>('billing-portal', {})
      if (typeof url !== 'string' || !url.startsWith('https://')) {
        throw new Error('O portal não devolveu um endereço válido.')
      }
      return url
    },
  })
}

/* Resposta sempre { status: 'sent' }: a função não conta quem é cliente. */
export function useResendSetupLink() {
  return useMutation({
    mutationFn: async (email: string) =>
      invokeEdgeFunction<{ status: 'sent' }>('resend-setup-link', { email: email.trim() }),
  })
}

/*
  Abre o portal numa aba nova, como diz a tela 6. A aba é aberta já no clique
  (vazia) e recebe o endereço quando ele chega; se a chamada falha, ela fecha.
  `opener = null` antes de navegar: a página do Stripe não alcança esta.
*/
export function openPortalInNewTab(getUrl: () => Promise<string>): Promise<void> {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  return getUrl().then(
    (url) => {
      if (tab) tab.location.href = url
      else window.location.assign(url)
    },
    (error) => {
      tab?.close()
      throw error
    },
  )
}

/* As funções da assinatura já respondem frase de tela (_shared/http.ts). O
   resto (rede, resposta estranha) vira uma frase nossa. */
export function describeSubscriptionError(error: unknown): string {
  if (error instanceof EdgeFunctionError) return error.message
  return 'Não foi possível concluir agora. Confira a conexão e tente de novo.'
}
