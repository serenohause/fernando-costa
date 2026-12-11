import type { FinancialStatusCounts, FinancialStatusFilter, FinancialSummary } from './types'

/*
  OS RECORTES DE STATUS DO FINANCEIRO, em um lugar só e sem dependência de
  Supabase/React — é o que deixa `npm run test:financeiro-status` importar este
  arquivo direto no Node.

  OS TRÊS RECORTES SÃO DISJUNTOS, e somam "Todos":

  - Em atraso → `is_overdue`, que vem da view: `status <> 'paid' and
    due_date < current_date` (`is_financial_overdue`, migration 0046).
  - Previsto  → não pago E ainda não vencido: `status <> 'paid'` e NÃO
    `is_overdue`. O "hoje" é o mesmo do atraso porque o predicado é a negação
    do `is_overdue` que o banco já calculou, e não uma segunda comparação de
    data feita aqui com o relógio do navegador.
  - Pago/Recebido → `status = 'paid'`.

  REGRA TROCADA POR DECISÃO DO USUÁRIO EM 2026-12-10. Até então "Previsto" era
  `status <> 'paid'`, vencido ou não, herdado do original (que testa
  `'Previsto' || 'Pendente'`): parcela vencida e não paga contava em "Previsto"
  E em "Em atraso", e os chips não somavam o "Todos". Agora "Previsto" é o que
  ainda vai entrar no prazo; o vencido está só em "Em atraso".

  O QUE CONTINUA DA CORREÇÃO ANTERIOR: o predicado é "diferente de pago", e não
  "igual a `forecast`". Com o teste do original, a parcela `renegotiated` que
  ainda não venceu não aparecia em recorte nenhum — só em "Todos". Aqui ela é
  "Previsto" enquanto não vence e "Em atraso" depois, e status novo no enum já
  nasce contando.

  SÓ LEITURA: nada aqui muda o `status` gravado nem regra de escrita. O valor
  `forecast` no banco continua sendo o que o formulário grava.
*/
export type FinancialLike = { value: number; status: string; is_overdue: boolean }

export const isFinancialPaid = (row: Pick<FinancialLike, 'status'>) => row.status === 'paid'

export const isFinancialForecast = (row: Pick<FinancialLike, 'status' | 'is_overdue'>) =>
  row.status !== 'paid' && !row.is_overdue

export const isFinancialOverdue = (row: Pick<FinancialLike, 'is_overdue'>) => row.is_overdue

/* O chip de status escolhido, aplicado sobre a lista completa do recorte. */
export function filterFinancialByStatus<T extends FinancialLike>(
  rows: T[],
  status: FinancialStatusFilter,
): T[] {
  if (status === 'overdue') return rows.filter(isFinancialOverdue)
  if (status === 'paid') return rows.filter(isFinancialPaid)
  if (status === 'pending') return rows.filter(isFinancialForecast)
  return rows
}

/*
  OS QUATRO CARTÕES — Total, Recebido/Pago, Previsto, Em atraso — como o original
  os calcula (AccountsReceivable.jsx:196-205 e AccountsPayable.jsx:504-513), com
  os recortes de cima.

  POR QUE É FUNÇÃO PURA SOBRE AS LINHAS, E NÃO UMA CONSULTA DE AGREGAÇÃO.

  No original os cartões somam `filteredData` — exatamente as linhas que a tabela
  mostra, DEPOIS de todos os filtros, inclusive o de texto que roda em memória.
  Uma consulta separada de soma teria que repetir cada um desses filtros, e
  bastaria um deles divergir para os cartões pararem de descrever a tabela logo
  abaixo deles. Somando as mesmas linhas que a tela desenha, não há como divergir.

  CONSEQUÊNCIA QUE VEM DO ORIGINAL E FICA: escolher um status muda os cartões.
  Com "Pago" selecionado, "Total" passa a ser o total pago e "Previsto" vira zero,
  porque `filteredData` já está recortado. A tela chama esta função com a mesma
  lista que renderiza — se ela filtra texto em memória, filtra ANTES de chamar.

  Com os recortes disjuntos, Total = Recebido + Previsto + Em atraso.

  Uma correção pequena em relação ao original: `overdue` sai de `is_overdue`, do
  banco, e não de `new Date(due_date) < new Date()`. As duas linhas do original
  que calculam atraso na soma (`stats`) e na contagem (`statusCounts`) usam
  critérios DIFERENTES entre si — uma compara com "agora", a outra com
  meia-noite — o que faz cartão e crachá discordarem por algumas horas por dia.

  ATENÇÃO: a Visão Geral (dashboards/list.ts) também chama esta função, mas só
  lê `total` (o "Previsto" do painel, por vencimento). O Recebido e o Pago do
  painel contam pela data de pagamento desde 2026-12-11 e não saem daqui
  (`paidBetween`, dashboards/overview.ts).
*/
function sum(rows: FinancialLike[]): number {
  return rows.reduce((total, row) => total + (row.value ?? 0), 0)
}

export function summarizeFinancial(rows: FinancialLike[]): FinancialSummary {
  return {
    total: sum(rows),
    paid: sum(rows.filter(isFinancialPaid)),
    pending: sum(rows.filter(isFinancialForecast)),
    overdue: sum(rows.filter(isFinancialOverdue)),
  }
}

/* Os números entre parênteses nos botões de status
   (AccountsReceivable.jsx:207-217). Mesmos recortes. */
export function countFinancialByStatus(rows: FinancialLike[]): FinancialStatusCounts {
  return {
    all: rows.length,
    overdue: rows.filter(isFinancialOverdue).length,
    paid: rows.filter(isFinancialPaid).length,
    pending: rows.filter(isFinancialForecast).length,
  }
}

/*
  A ORDEM DA LISTA DE RECEBÍVEIS: vencimento crescente, desempate pela ordem de
  cadastro (`created_at` crescente) e, por fim, `id` — a mesma chave que o
  `.order()` do hook manda ao banco, para a lista paginada e a lista mesclada da
  busca (cliente + projeto) saírem na mesma ordem.

  Decisão do usuário em 2026-12-10. O original ordena por criação decrescente
  (`sortedReceivables`, AccountsReceivable.jsx:219-226). Pagamentos usa a mesma
  chave (`sortPayables`).
*/
type ReceivableOrderable = { due_date: string; created_at: string; id: string }

export function compareReceivables(a: ReceivableOrderable, b: ReceivableOrderable): number {
  return (
    a.due_date.localeCompare(b.due_date) ||
    a.created_at.localeCompare(b.created_at) ||
    a.id.localeCompare(b.id)
  )
}
