import type { ReactNode } from 'react'
import { CalendarClock, CreditCard, ExternalLink, Gift, Info, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import ErrorState from '@/components/shared/ErrorState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import AsaasFaixa from '@/features/asaas/components/AsaasFaixa'
import { cn } from '@/lib/utils'
import {
  describeSubscriptionError,
  openPortalInNewTab,
  useActiveSeatCount,
  useBillingPortal,
  useMySubscription,
} from '../hooks'
import {
  accessEndsAt,
  addDays,
  DATA_RETENTION_DAYS,
  daysUntil,
  fullDate,
  GRACE_DAYS,
  planAmountLabel,
  shortDate,
  subscriptionView,
  trialDates,
  VIEW_BADGE,
  type SubscriptionTone,
} from '../model'
import type { TenantSubscription } from '../types'
import SeatsBar from './SeatsBar'

/*
  CONFIGURAÇÕES → ASSINATURA (prototypes/assinatura.html, tela 6). Só Diretor.

  Anatomia do bloco do Google Agenda em IntegrationsSection.tsx: ladrilho,
  título, Badge de estado no canto, faixa (AsaasFaixa), `dl` de dados, barra
  de usuários e um botão só, para o portal do Stripe. Trocar cartão, mudar de
  plano e cancelar moram lá; nada disso é refeito aqui.

  O QUE O PROTÓTIPO MOSTRA E ESTA TELA NÃO TEM DE ONDE TIRAR
    - "Cartão: Visa final 4242": a bandeira e o final do cartão não estão em
      tenant_subscriptions (o webhook não espelha), e o navegador não fala com
      o Stripe. O item sai da lista até o webhook guardar esse dado.
    - O valor da cobrança vem do preço de TABELA do plano
      (src/lib/plan-catalog.ts), não da fatura. Ver o cabeçalho de lá.
*/

const TONE_CLASS: Record<SubscriptionTone, string> = {
  blue: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  emerald:
    'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900',
  rose: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900',
  amber:
    'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900',
  neutral: 'bg-elevated text-soft border-border',
}

type Item = { label: string; value: string; note?: string | null }

function faltam(dias: number): string {
  if (dias <= 0) return 'Hoje é o último dia.'
  return dias === 1 ? 'Falta 1 dia.' : `Faltam ${dias} dias.`
}

function viewContent(sub: TenantSubscription) {
  const view = subscriptionView(sub)
  const amount = planAmountLabel(sub)
  const cycle = sub.billing_interval === 'year' ? 'Anual' : 'Mensal'
  const since = fullDate(new Date(sub.created_at))

  let faixa: ReactNode = null
  let items: Item[] = []
  let action: string | null = 'Gerenciar pagamento'

  if (view === 'trial') {
    const dates = trialDates(sub)
    if (dates) {
      faixa = (
        <AsaasFaixa
          tone="info"
          icon={Info}
          title={`Teste grátis até ${fullDate(dates.lastDay)}`}
          text={`${faltam(daysUntil(dates.lastDay))} A primeira cobrança${amount ? `, de ${amount},` : ''} é no dia ${shortDate(dates.firstCharge)} no cartão cadastrado. Cancelando antes, nada é cobrado.`}
        />
      )
      items.push({ label: 'Primeira cobrança', value: fullDate(dates.firstCharge), note: amount })
    }
    items.push({ label: 'Ciclo', value: cycle }, { label: 'Assinatura desde', value: since })
  } else if (view === 'active') {
    if (sub.current_period_end) {
      items.push({ label: 'Próxima cobrança', value: fullDate(new Date(sub.current_period_end)), note: amount })
    }
    items.push({ label: 'Ciclo', value: cycle }, { label: 'Assinatura desde', value: since })
  } else if (view === 'payment_failed') {
    action = 'Regularizar pagamento'
    if (sub.past_due_since) {
      const failed = new Date(sub.past_due_since)
      const deadline = addDays(failed, GRACE_DAYS)
      const left = daysUntil(deadline)
      faixa = (
        <AsaasFaixa
          tone="error"
          icon={TriangleAlert}
          title={`A cobrança de ${fullDate(failed)} não foi aprovada`}
          text={`Regularize até ${fullDate(deadline)}. Depois disso o escritório fica suspenso para toda a equipe, sem perder dado nenhum, até o pagamento entrar.`}
        />
      )
      items.push(
        { label: 'Cobrança recusada', value: fullDate(failed), note: amount },
        {
          label: 'Prazo para regularizar',
          value: fullDate(deadline),
          note: left <= 0 ? 'vence hoje' : left === 1 ? 'falta 1 dia' : `faltam ${left} dias`,
        },
      )
    }
    items.push({ label: 'Ciclo', value: cycle })
  } else if (view === 'canceling') {
    action = 'Reativar ou gerenciar'
    const end = accessEndsAt(sub)
    if (end) {
      const retained = addDays(end, DATA_RETENTION_DAYS)
      faixa = (
        <AsaasFaixa
          tone="warn"
          icon={CalendarClock}
          title={`A assinatura termina em ${fullDate(end)}`}
          text={`Até lá tudo funciona normalmente. Depois, o escritório fica sem acesso e os dados são guardados até ${fullDate(retained)}; em seguida são apagados. Mudou de ideia? Reative no portal.`}
        />
      )
      items.push(
        { label: 'Acesso até', value: fullDate(end) },
        { label: 'Próxima cobrança', value: 'Nenhuma' },
        { label: 'Dados guardados até', value: fullDate(retained) },
      )
    }
    items.push({ label: 'Assinatura desde', value: since })
  } else if (view === 'courtesy') {
    action = null
    faixa = (
      <AsaasFaixa
        tone="info"
        icon={Gift}
        title="Este escritório não tem cobrança"
        text="Não há plano nem cartão a gerenciar. Se um dia virar assinatura paga, ela aparece aqui."
      />
    )
    items = []
  } else {
    items.push({ label: 'Ciclo', value: cycle }, { label: 'Assinatura desde', value: since })
  }

  const title = view === 'courtesy' ? 'Cortesia' : `Plano ${sub.plan?.name ?? ''}`.trim()
  const maxUsers = view === 'courtesy' ? null : (sub.plan?.max_users ?? null)
  const sub_ =
    view === 'courtesy'
      ? 'Sem cobrança · sem limite de usuários'
      : `Cobrança ${cycle.toLowerCase()} · ${maxUsers == null ? 'sem limite de usuários' : `até ${maxUsers} usuários`}`

  return { view, faixa, items, action, title, subtitle: sub_, maxUsers }
}

export default function SubscriptionSection() {
  const subscriptionQuery = useMySubscription(true)
  const seatsQuery = useActiveSeatCount(true)
  const portal = useBillingPortal()
  const sub = subscriptionQuery.data ?? null

  const handlePortal = () => {
    openPortalInNewTab(() => portal.mutateAsync()).catch((error) =>
      toast.error(describeSubscriptionError(error)),
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Assinatura</h2>
        <p className="text-sm text-muted-foreground mt-1">
          O plano do escritório, a cobrança e quantas pessoas ele comporta. Só o Diretor vê esta
          seção.
        </p>
      </div>

      {subscriptionQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar a assinatura"
          description="O estado da assinatura não pôde ser lido agora."
          error={subscriptionQuery.error}
          onRetry={() => {
            void subscriptionQuery.refetch()
          }}
        />
      ) : subscriptionQuery.isLoading ? (
        <div className="h-48 bg-muted rounded-xl animate-pulse" />
      ) : sub ? (
        <SubscriptionBlock
          sub={sub}
          activeCount={seatsQuery.data}
          onPortal={handlePortal}
          portalPending={portal.isPending}
        />
      ) : null}
    </div>
  )
}

function SubscriptionBlock({
  sub,
  activeCount,
  onPortal,
  portalPending,
}: {
  sub: TenantSubscription
  activeCount: number | undefined
  onPortal: () => void
  portalPending: boolean
}) {
  const content = viewContent(sub)
  const badge = VIEW_BADGE[content.view]

  return (
    <section className="bg-card rounded-xl border border-border p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-elevated flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5 text-muted-foreground" />
          </div>
          <div>
            <h3 className="font-medium text-foreground">{content.title}</h3>
            <p className="text-sm text-muted-foreground mt-0.5">{content.subtitle}</p>
          </div>
        </div>
        <Badge variant="outline" className={cn('shrink-0', TONE_CLASS[badge.tone])}>
          {badge.label}
        </Badge>
      </div>

      {content.faixa && <div className="mt-4">{content.faixa}</div>}

      {content.items.length > 0 && (
        <dl className="mt-4 grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          {content.items.map((item) => (
            <div key={item.label}>
              <dt className="text-faint text-xs uppercase tracking-wider">{item.label}</dt>
              <dd className="text-foreground mt-0.5 tabular-nums">
                {item.value}
                {item.note && (
                  <small className="block text-xs text-muted-foreground">{item.note}</small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {activeCount !== undefined && (
        <SeatsBar className="mt-4" used={activeCount} max={content.maxUsers} />
      )}

      {content.action && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button onClick={onPortal} disabled={portalPending}>
            <ExternalLink className="w-4 h-4" />
            {content.action}
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            Abre o portal do Stripe numa aba nova. Lá você troca o cartão, muda de plano ou cancela.
          </p>
        </div>
      )}
    </section>
  )
}
