import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CreditCard, ExternalLink, Hourglass, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  describeSubscriptionError,
  openPortalInNewTab,
  useBillingPortal,
  useMySubscription,
  useMyTenantAccess,
  useTenantAccessClaim,
} from '../hooks'
import { addDays, daysUntil, GRACE_DAYS, shortDate, trialDates } from '../model'

/*
  AS FAIXAS DO TOPO (prototypes/assinatura.html, tela 7).

  Geometria de ImpersonationBanner.tsx: fixa no topo, largura toda, ALTURA
  FIXA h-14 (o shell desce por um número só), uma linha em qualquer largura;
  no celular a frase encurta, o prazo nunca. Cor de AsaasFaixa/StatusBadge, e
  não violeta: violeta é o MODO de sessão assumida.

  - trial: azul (informação), só Diretor, só nos últimos dias, com X que
    esconde até o dia seguinte. Quem decide se aparece é o AppLayout.
  - payment: rosa (problema), todo mundo, sem X; só o Diretor tem botão.
*/

export type BannerProps =
  | { kind: 'trial'; daysLeft: number; lastDay: Date; firstCharge: Date; onDismiss: () => void }
  | { kind: 'payment'; isDirector: boolean; failedAt: Date; deadline: Date }

const TONE = {
  info: {
    bar: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900',
    ink: 'text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  },
  error: {
    bar: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900',
    ink: 'text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900',
  },
} as const

function terminaEm(daysLeft: number, lastDay: Date): { long: string; short: string } {
  const dia = shortDate(lastDay)
  if (daysLeft <= 0) return { long: `Seu teste termina hoje, ${dia}.`, short: `Termina hoje, ${dia}` }
  const prazo = daysLeft === 1 ? '1 dia' : `${daysLeft} dias`
  return { long: `Seu teste termina em ${prazo}, em ${dia}.`, short: `Termina em ${prazo}, em ${dia}` }
}

export default function SubscriptionBanner({ top, ...props }: BannerProps & { top: string }) {
  const navigate = useNavigate()
  const portal = useBillingPortal()
  const tone = props.kind === 'trial' ? TONE.info : TONE.error

  return (
    <div
      /* Mesmo z da faixa de sessão assumida: acima do cabeçalho, abaixo dos
         overlays. */
      style={{ zIndex: 200, top }}
      className={cn(
        'fixed left-0 right-0 h-14 border-b flex items-center gap-3 px-3 sm:px-4 lg:px-6',
        tone.bar,
      )}
      role={props.kind === 'trial' ? 'status' : 'alert'}
    >
      <span
        className={cn(
          'shrink-0 w-9 h-9 rounded-xl bg-card border flex items-center justify-center',
          tone.ink,
        )}
        aria-hidden
      >
        {props.kind === 'trial' ? (
          <Hourglass className="w-[1.125rem] h-[1.125rem]" />
        ) : (
          <TriangleAlert className="w-[1.125rem] h-[1.125rem]" />
        )}
      </span>

      <div className="min-w-0 flex-1">
        <p className={cn('text-xs font-semibold uppercase tracking-wider', tone.ink)}>
          {props.kind === 'trial' ? 'Teste grátis' : 'Pagamento falhou'}
        </p>
        <p className="text-sm truncate text-foreground">
          {props.kind === 'trial' ? (
            <TrialMessage {...props} />
          ) : props.isDirector ? (
            <>
              <span className="hidden sm:inline">
                A cobrança de {shortDate(props.failedAt)} não foi aprovada. Regularize até{' '}
                {shortDate(props.deadline)} para o escritório não ser suspenso.
              </span>
              <span className="sm:hidden">Regularize até {shortDate(props.deadline)}</span>
            </>
          ) : (
            <>
              <span className="hidden sm:inline">
                O escritório será suspenso em {shortDate(props.deadline)} se a assinatura não for
                regularizada. Avise o Diretor.
              </span>
              <span className="sm:hidden">
                Suspensão em {shortDate(props.deadline)} · avise o Diretor
              </span>
            </>
          )}
        </p>
      </div>

      {props.kind === 'trial' && (
        <>
          <button
            type="button"
            onClick={() => navigate('/Settings?section=subscription')}
            className={cn(
              'shrink-0 inline-flex items-center gap-2 h-9 px-3 sm:px-4 rounded-lg border bg-card text-sm font-medium',
              tone.ink,
            )}
          >
            <CreditCard className="w-4 h-4" />
            <span className="hidden sm:inline">Ver assinatura</span>
            <span className="sm:hidden">Ver</span>
          </button>
          <button
            type="button"
            onClick={props.onDismiss}
            className={cn('shrink-0 p-1.5 rounded-lg', tone.ink)}
            aria-label="Esconder até amanhã"
          >
            <X className="w-4 h-4" />
          </button>
        </>
      )}

      {props.kind === 'payment' && props.isDirector && (
        <button
          type="button"
          disabled={portal.isPending}
          onClick={() =>
            openPortalInNewTab(() => portal.mutateAsync()).catch((error) =>
              toast.error(describeSubscriptionError(error)),
            )
          }
          className={cn(
            'shrink-0 inline-flex items-center gap-2 h-9 px-3 sm:px-4 rounded-lg border bg-card text-sm font-medium disabled:opacity-60',
            tone.ink,
          )}
        >
          <ExternalLink className="w-4 h-4" />
          <span className="hidden sm:inline">Regularizar pagamento</span>
          <span className="sm:hidden">Regularizar</span>
        </button>
      )}
    </div>
  )
}

function TrialMessage({
  daysLeft,
  lastDay,
  firstCharge,
}: {
  daysLeft: number
  lastDay: Date
  firstCharge: Date
}) {
  const texto = terminaEm(daysLeft, lastDay)
  return (
    <>
      <span className="hidden sm:inline">
        {texto.long} A primeira cobrança é no dia {shortDate(firstCharge)}.
      </span>
      <span className="sm:hidden">{texto.short}</span>
    </>
  )
}

/* ── "Esconder até amanhã" ─────────────────────────────────────────────── */

const DISMISS_KEY = 'hausone.faixa-teste-escondida'
const today = () => new Date().toLocaleDateString('sv-SE')

export function useTrialBannerDismissal() {
  const [dismissedOn, setDismissedOn] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY)
    } catch {
      return null
    }
  })
  return {
    dismissed: dismissedOn === today(),
    dismiss: () => {
      const value = today()
      try {
        localStorage.setItem(DISMISS_KEY, value)
      } catch {
        /* sem storage: esconde só até recarregar */
      }
      setDismissedOn(value)
    },
  }
}

/* ── Qual faixa, se alguma ─────────────────────────────────────────────── */

/* "Só nos 3 últimos dias" (protótipo, tela 7): o exemplo de lá é "termina em
   3 dias", então a faixa aparece quando faltam 3 dias ou menos. */
const TRIAL_WARNING_DAYS = 3

/*
  PAGAMENTO FALHOU vem do claim (`grace`) e de my_tenant_access(), que toda a
  equipe pode chamar: o prazo é o mesmo para todos. TESTE TERMINANDO vem da
  assinatura, que só o Diretor lê. A de pagamento ganha quando as duas
  valeriam (não valem ao mesmo tempo: teste não tem cobrança recusada).
*/
export function useSubscriptionBannerProps(isDirector: boolean): BannerProps | null {
  const claim = useTenantAccessClaim()
  const access = useMyTenantAccess(claim === 'grace').data ?? null
  const sub = useMySubscription(isDirector).data ?? null
  const { dismissed, dismiss } = useTrialBannerDismissal()

  if (claim === 'grace' && access?.reason === 'payment' && access.grace_until) {
    const deadline = new Date(access.grace_until)
    return { kind: 'payment', isDirector, deadline, failedAt: addDays(deadline, -GRACE_DAYS) }
  }

  if (isDirector && sub?.status === 'trialing' && !sub.cancel_at_period_end && !dismissed) {
    const dates = trialDates(sub)
    if (!dates) return null
    const daysLeft = daysUntil(dates.lastDay)
    if (daysLeft < 0 || daysLeft > TRIAL_WARNING_DAYS) return null
    return { kind: 'trial', daysLeft, lastDay: dates.lastDay, firstCharge: dates.firstCharge, onDismiss: dismiss }
  }

  return null
}
