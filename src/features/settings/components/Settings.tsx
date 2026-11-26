import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Columns3, CreditCard, Plug, Tag, Wrench } from 'lucide-react'
import { useCurrentCollaborator, useMenuPermissions } from '@/features/auth/hooks'
import SubscriptionSection from '@/features/subscription/components/SubscriptionSection'
import { useMySubscription, useRefreshTenantAccess } from '@/features/subscription/hooks'
import ServiceTypesSection from './ServiceTypesSection'
import IntegrationsSection from './IntegrationsSection'
import KanbanSection from './KanbanSection'
import OperationalTagsSection from './OperationalTagsSection'

/*
  MÓDULO NOVO, SEM ORIGINAL DE REFERÊNCIA.

  Configurações não existe no base44: é o lugar pedido para o escritório mexer no
  que antes só uma migration mudava. A primeira opção são os tipos de serviço do
  Pipeline (0084) e outras virão — daí a coluna de seções à esquerda desde já, em
  vez de uma tela única que precisaria ser desmontada na segunda opção.

  AUTORIZAÇÃO: quem escreve é `can_edit_menu('settings')`, e quem decide de
  verdade é a RLS de `service_types`. Aqui só se decide o que aparece.
*/
const SECTIONS = [
  {
    key: 'service_types',
    label: 'Tipos de Serviço',
    description: 'Opções de serviço do Pipeline',
    icon: Wrench,
  },
  {
    key: 'kanban',
    label: 'Quadros',
    description: 'Etapas do Fluxo do Projeto',
    tour: 'settings-kanban',
    icon: Columns3,
  },
  {
    key: 'operational_tags',
    label: 'Status Operacional',
    description: 'Crachás do cartão do quadro',
    tour: 'settings-tags',
    icon: Tag,
  },
  {
    key: 'integrations',
    label: 'Integrações',
    description: 'Google Agenda e chaves de automação',
    tour: 'settings-integrations',
    icon: Plug,
  },
] as const

/*
  ASSINATURA (prototypes/assinatura.html, tela 6): por último, e só para o
  Diretor. Quem decide de verdade é a policy de tenant_subscriptions (0136);
  aqui só se decide o item.

  ESCRITÓRIO SEM LINHA DE ASSINATURA NÃO VÊ O ITEM. É o escritório criado por
  comando antes da assinatura existir (ver 0133): sem plano, sem limite, sem
  cobrança. O protótipo não desenhou esse caso, e uma seção vazia diria menos
  que nenhuma. Erro de leitura mostra o item, com o erro dentro.
*/
const SUBSCRIPTION_SECTION = {
  key: 'subscription',
  label: 'Assinatura',
  description: 'Plano, pagamento e usuários',
  icon: CreditCard,
} as const

type SectionKey = (typeof SECTIONS)[number]['key'] | 'subscription'

export default function Settings() {
  const { canEdit } = useMenuPermissions('settings')
  const [searchParams, setSearchParams] = useSearchParams()
  const [section, setSection] = useState<SectionKey>(
    searchParams.get('section') === 'subscription' ? 'subscription' : 'service_types',
  )

  const isDirector = useCurrentCollaborator().data?.role === 'director'
  const subscriptionQuery = useMySubscription(isDirector)
  const showSubscription = isDirector && (Boolean(subscriptionQuery.data) || subscriptionQuery.isError)
  const sections = showSubscription ? [...SECTIONS, SUBSCRIPTION_SECTION] : SECTIONS

  /*
    A VOLTA DO PORTAL DO STRIPE cai aqui (return_url de billing-portal:
    /Settings?section=subscription). O que mudou lá chega pelo webhook, e o
    token só reflete na próxima emissão: refresh agora, e o parâmetro sai da
    URL para um F5 não repetir.
  */
  const refreshAccess = useRefreshTenantAccess()
  const { mutate: refresh } = refreshAccess
  useEffect(() => {
    if (searchParams.get('section') !== 'subscription') return
    refresh()
    const next = new URLSearchParams(searchParams)
    next.delete('section')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, refresh])

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-foreground">Configurações</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Ajustes do escritório que valem para todo o sistema
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <nav className="lg:w-64 shrink-0" data-tour="settings-sections">
          <div className="bg-card rounded-xl border border-border p-2 space-y-1">
            {sections.map((item) => {
              const Icon = item.icon
              const active = item.key === section
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSection(item.key)}
                  aria-current={active ? 'page' : undefined}
                  data-tour={'tour' in item ? item.tour : undefined}
                  className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-start gap-3 ${
                    active
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-elevated hover:text-foreground'
                  }`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>
                    <span className="block text-sm font-medium">{item.label}</span>
                    <span className="block text-xs text-faint mt-0.5">{item.description}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </nav>

        <div className="flex-1 min-w-0">
          {section === 'service_types' && <ServiceTypesSection canEdit={canEdit} />}
          {section === 'kanban' && <KanbanSection canEdit={canEdit} />}
          {section === 'operational_tags' && <OperationalTagsSection canEdit={canEdit} />}
          {section === 'integrations' && <IntegrationsSection canEdit={canEdit} />}
          {section === 'subscription' && showSubscription && <SubscriptionSection />}
        </div>
      </div>
    </div>
  )
}
