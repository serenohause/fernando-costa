import type { Tables } from '@/lib/database.types'

export type Plan = Pick<Tables<'plans'>, 'key' | 'name' | 'max_users' | 'display_order' | 'active'>

export type TenantSubscription = Tables<'tenant_subscriptions'> & { plan: Plan | null }

/* O claim `app_metadata.tenant_access` do JWT (migration 0134). */
export type TenantAccess = 'ok' | 'grace' | 'suspended'

/* Uma linha de public.my_tenant_access() (0134): o escritório do próprio usuário. */
export type MyTenantAccess = {
  tenant_name: string
  access: string
  reason: 'payment' | 'canceled' | null
  grace_until: string | null
  data_retained_until: string | null
  is_director: boolean
}
