/*
  Escritório novo a partir de uma assinatura paga: os mesmos passos de
  scripts/create-tenant.mjs, com o desfazer no mesmo espírito.

  OS PASSOS, NA MESMA ORDEM DO COMANDO
    1. tenants (slug gerado do nome, único);
    2. usuário do Auth do Diretor, com e-mail confirmado e SEM senha: quem
       define é a própria pessoa, pelo link de criar senha. user_metadata leva
       senha_provisoria = true, que é a trava que o app já tem (AppLayout): se
       ela entrar por qualquer link sem passar pela tela de senha, cai nela;
    3. collaborators: Diretor `active`, sem passar por access_requests. É a
       mesma exceção do comando, pelo mesmo motivo (ovo e galinha, ver
       docs/ARCHITECTURE.md "Como se cadastra um escritório novo");
    4. tenant_users com role owner (é dele que sai o claim do JWT);
    5. collaborator_permissions: view e edit em todo menu folha, como o
       comando grava, pelo motivo que ele explica (a matriz da tela);
    6. tenant_subscriptions, com o estado lido do Stripe. DEPOIS do
       colaborador: o gatilho de limite (0135) não acha assinatura e deixa o
       primeiro Diretor entrar sem contar.
  Domínio de e-mail não entra: o comando só cadastra com --email-domain
  explícito e conferido por gente; aqui ninguém confere.

  POR QUE NÃO É O MESMO ARQUIVO DO COMANDO
    O comando é Node com diário em disco, sinais e confirmação digitada, e os
    passos dele estão costurados nisso. Extrair o miolo para um módulo que Node
    e Deno importem juntos mexeria no script que cria escritório em produção
    para ganhar seis inserts. A regra que tem que bater (quais linhas, com quais
    valores) está aqui e lá; quem mudar uma muda a outra.

  O DESFAZER
    Igual ao destroyPartial do comando: pergunta ao banco, não a uma lista em
    memória. O tenant sai pelo id (cascateia colaborador, vínculo, permissões,
    assinatura e o quadro, que a 0137 destravou) e o usuário do Auth sai à
    parte, porque auth.users não cascateia com tenants. O e-mail foi conferido
    livre antes do passo 2, então um usuário com esse e-mail achado no desfazer
    é o que esta execução criou, mesmo que a resposta do createUser não tenha
    voltado.
*/

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.111.0'
import type { SubscriptionRow } from './subscription.ts'

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('email_already_registered')
    this.name = 'EmailAlreadyRegisteredError'
  }
}

export function slugBase(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return base === '' ? 'escritorio' : base
}

export async function findAuthUserIdByEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const { data, error } = await admin.rpc('find_auth_user_by_email', { p_email: email })
  if (error) throw new Error(`find_auth_user_by_email: ${error.code} ${error.message}`)
  return (data as string | null) ?? null
}

async function insertTenantWithFreeSlug(admin: SupabaseClient, name: string) {
  const base = slugBase(name)
  for (let attempt = 1; attempt <= 25; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`
    const { data, error } = await admin
      .from('tenants')
      .insert({ name, slug })
      .select('id, slug')
      .single()
    if (!error) return data as { id: string; slug: string }
    if (error.code !== '23505') throw new Error(`criar tenant: ${error.code} ${error.message}`)
  }
  /* 25 escritórios com o mesmo nome: sufixo aleatório, e o unique decide. */
  const slug = `${base}-${crypto.randomUUID().slice(0, 8)}`
  const { data, error } = await admin.from('tenants').insert({ name, slug }).select('id, slug').single()
  if (error) throw new Error(`criar tenant: ${error.code} ${error.message}`)
  return data as { id: string; slug: string }
}

async function undo(admin: SupabaseClient, tenantId: string | null, email: string): Promise<string[]> {
  const leftovers: string[] = []
  if (tenantId) {
    const { error } = await admin.from('tenants').delete().eq('id', tenantId)
    if (error) leftovers.push(`tenant ${tenantId}: ${error.code} ${error.message}`)
  }
  try {
    const userId = await findAuthUserIdByEmail(admin, email)
    if (userId) {
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) leftovers.push(`auth user ${userId}: ${error.message}`)
    }
  } catch (e) {
    leftovers.push(`procurar auth user: ${(e as Error).message}`)
  }
  return leftovers
}

export type ProvisionInput = {
  officeName: string
  directorName: string
  directorEmail: string
  subscription: SubscriptionRow
  /* Último passo, dentro do desfazer: marcar o formulário como convertido. */
  afterCreate: (ids: { tenantId: string }) => Promise<void>
}

export type ProvisionResult = { tenantId: string; slug: string; userId: string; collaboratorId: string }

export async function provisionTenant(admin: SupabaseClient, input: ProvisionInput): Promise<ProvisionResult> {
  const email = input.directorEmail.trim().toLowerCase()

  if (await findAuthUserIdByEmail(admin, email)) throw new EmailAlreadyRegisteredError()

  const { data: menus, error: menusError } = await admin.from('menus').select('key, parent_key')
  if (menusError) throw new Error(`ler menus: ${menusError.code} ${menusError.message}`)
  const groupKeys = new Set(menus.map((m) => m.parent_key).filter(Boolean))
  const leafKeys = menus.filter((m) => !groupKeys.has(m.key)).map((m) => m.key as string)

  let tenantId: string | null = null
  try {
    const tenant = await insertTenantWithFreeSlug(admin, input.officeName.trim())
    tenantId = tenant.id

    const { data: created, error: userError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: input.directorName.trim(), senha_provisoria: true },
    })
    if (userError || !created.user) throw new Error(`criar usuario do Diretor: ${userError?.message ?? 'sem usuario'}`)
    const userId = created.user.id

    const { data: collaborator, error: collaboratorError } = await admin
      .from('collaborators')
      .insert({
        tenant_id: tenant.id,
        user_id: userId,
        name: input.directorName.trim(),
        role: 'director',
        area: null,
        email,
        status: 'active',
      })
      .select('id')
      .single()
    if (collaboratorError) throw new Error(`criar colaborador: ${collaboratorError.code} ${collaboratorError.message}`)

    const { error: linkError } = await admin
      .from('tenant_users')
      .insert({ tenant_id: tenant.id, user_id: userId, role: 'owner' })
    if (linkError) throw new Error(`vincular Diretor: ${linkError.code} ${linkError.message}`)

    const { error: permError } = await admin.from('collaborator_permissions').insert(
      leafKeys.map((key) => ({
        tenant_id: tenant.id,
        collaborator_id: collaborator.id,
        menu_key: key,
        can_view: true,
        can_edit: true,
      })),
    )
    if (permError) throw new Error(`gravar permissoes: ${permError.code} ${permError.message}`)

    const { error: subError } = await admin
      .from('tenant_subscriptions')
      .insert({ tenant_id: tenant.id, ...input.subscription })
    if (subError) throw new Error(`gravar assinatura: ${subError.code} ${subError.message}`)

    await input.afterCreate({ tenantId: tenant.id })

    return { tenantId: tenant.id, slug: tenant.slug, userId, collaboratorId: collaborator.id }
  } catch (error) {
    const leftovers = await undo(admin, tenantId, email)
    if (leftovers.length > 0) {
      /* Só ids e códigos: nada de nome nem e-mail no log. */
      console.error('[provision-tenant] DESFAZER INCOMPLETO, limpar a mao:', leftovers.join(' | '))
    }
    throw error
  }
}
