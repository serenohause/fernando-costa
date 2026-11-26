/*
  OS TRÊS PLANOS COMO A VITRINE OS MOSTRA: nome, limite e preço.

  POR QUE ISTO EXISTE, SE HÁ A TABELA `plans`
    `plans` (migration 0133) guarda chave, nome, limite de usuários e as lookup
    keys do Stripe, e é o que o banco usa para recusar cadastro acima do
    limite. Ela NÃO guarda preço: o valor em reais mora no Stripe, criado por
    scripts/stripe-setup.mjs. O que a tela mostra de preço precisa vir de algum
    lugar, e não há leitura de preço do Stripe para o navegador (nem deveria
    haver só para pintar um número).

    Então o preço de vitrine fica aqui, UMA vez, e é lido pela LP (lp/lp.js e
    lp/assinar.js, que já alcançam src/ pelo alias `@`, como fazem com a
    máscara de telefone) e pela tela de Assinatura do app.

  MUDAR PREÇO É MUDAR TRÊS LUGARES, e nenhum deles avisa o outro:
    1. scripts/stripe-setup.mjs (o que o Stripe cobra de verdade);
    2. este arquivo;
    3. o markup da seção 8-A de lp/index.html (o estado mensal, que existe sem
       JavaScript).

  O QUE ESTE VALOR NÃO É: o valor da fatura. Assinatura feita antes de um
  reajuste continua cobrada pelo preço antigo no Stripe, e esta tabela mostra o
  novo. Enquanto o webhook não espelhar o valor da assinatura, a tela do app
  mostra o preço de tabela do plano.

  Rascunho aprovado no protótipo (prototypes/assinatura.html): R$ 199 / 399 /
  799 por mês, anual = 10 meses.
*/

export type PlanKey = 'essencial' | 'profissional' | 'escritorio'
export type BillingCycle = 'mensal' | 'anual'

export type PlanCatalogEntry = {
  name: string
  limitLabel: string
  monthlyCents: number
}

export const PLAN_CATALOG: Record<PlanKey, PlanCatalogEntry> = {
  essencial: { name: 'Essencial', limitLabel: 'Até 5 usuários', monthlyCents: 19900 },
  profissional: { name: 'Profissional', limitLabel: 'Até 15 usuários', monthlyCents: 39900 },
  escritorio: { name: 'Escritório', limitLabel: 'Sem limite de usuários', monthlyCents: 79900 },
}

/* Anual = dez mensalidades (decisão do usuário: dois meses de desconto). */
export const YEARLY_MONTHS = 10

export function isPlanKey(value: unknown): value is PlanKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLAN_CATALOG, value)
}

export function planPriceCents(key: PlanKey, cycle: BillingCycle): number {
  const monthly = PLAN_CATALOG[key].monthlyCents
  return cycle === 'anual' ? monthly * YEARLY_MONTHS : monthly
}

/* "R$ 1.990" ou "R$ 1.990,00": o `brl` do protótipo, com o mesmo espaço. */
export function formatBrl(cents: number, withCents = false): string {
  return (
    'R$ ' +
    (cents / 100).toLocaleString('pt-BR', {
      minimumFractionDigits: withCents ? 2 : 0,
      maximumFractionDigits: withCents ? 2 : 0,
    })
  )
}
