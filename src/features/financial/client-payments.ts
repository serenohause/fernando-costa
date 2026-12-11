import { PAYMENT_METHOD, labelOf } from '../../lib/enums.ts'
import { privateName } from '../../lib/privacy.ts'
import { cmpDate, passes, type ListFilterConfig, type ListFilterState } from '../../lib/list-filter.ts'
import type { ClientListScope, RecorteDef } from './recortes.ts'
import { compareReceivables, isFinancialOverdue, isFinancialPaid } from './status.ts'
import type { ReceivableRow } from './types'

/*
  O FILTRO DA LISTA "PARCELAS" DOS PAGAMENTOS DO CLIENTE, num lugar só.

  Mora aqui, e não dentro de ClientPayments.tsx, porque TRÊS coisas precisam da
  mesma régua: a lista da página, os cartões "A vencer"/"Em atraso" acima dela
  (que seguem a busca e os menus) e a janela que "Ver as N" e os cartões abrem
  (`cli.<recorte>.<cliente>` com `.q-`/`.p-`/`.k-`/`.f-`). Se cada uma tivesse a
  sua, o número da página e o da janela voltariam a discordar.

  Arquivo puro: o teste Node importa daqui.
*/

export type ClientPaymentView = 'receber' | 'atraso' | 'previsto' | 'recebidas'

export const paidKey = (row: ReceivableRow) => row.payment_date ?? row.due_date
export const contractLabel = (row: ReceivableRow) =>
  row.contract ? `Contrato ${row.contract.contract_number}` : null
export const methodLabel = (row: ReceivableRow) =>
  row.payment_method ? labelOf(PAYMENT_METHOD, row.payment_method) : null
export const installmentLabel = (row: ReceivableRow) =>
  row.installment_number
    ? row.installment_total
      ? `${row.installment_number}/${row.installment_total}`
      : String(row.installment_number)
    : null

const byDue = (a: ReceivableRow, b: ReceivableRow) => compareReceivables(a, b)

export const CLIENT_PAYMENTS_FILTER: ListFilterConfig<ReceivableRow> = {
  text: (row) => [row.description, installmentLabel(row), row.project?.name, contractLabel(row), methodLabel(row)],
  dims: [
    {
      key: 'situacao',
      label: 'Situação',
      many: 'situações',
      view: true,
      get: (row) =>
        isFinancialPaid(row) ? 'recebidas' : isFinancialOverdue(row) ? ['receber', 'atraso'] : ['receber', 'previsto'],
      options: [
        { value: 'receber', label: 'A receber', sorts: ['vencimento', 'valor'] },
        { value: 'atraso', label: 'Em atraso', tone: 'rose', sorts: ['vencimento', 'valor'] },
        { value: 'previsto', label: 'A vencer', tone: 'blue', sorts: ['vencimento', 'valor'] },
        { value: 'recebidas', label: 'Recebidas', tone: 'emerald', sorts: ['pagamento', 'vencimento', 'valor'] },
      ],
    },
    {
      key: 'projeto',
      label: 'Projeto',
      many: 'projetos',
      none: 'projeto',
      get: (row) =>
        row.project ? { value: row.project.id, label: privateName('project', row.project.id, row.project.name) } : null,
    },
    {
      key: 'contrato',
      label: 'Contrato',
      many: 'contratos',
      none: 'contrato',
      get: (row) => (row.contract ? { value: row.contract.id, label: contractLabel(row)! } : null),
    },
    {
      key: 'forma',
      label: 'Forma de pagamento',
      many: 'formas',
      none: 'forma',
      get: (row) => (row.payment_method ? { value: row.payment_method, label: methodLabel(row)! } : null),
    },
  ],
  sorts: [
    { key: 'vencimento', label: 'Vencimento', dir: 'mais antigo primeiro', cmp: byDue },
    {
      key: 'valor',
      label: 'Valor',
      dir: 'maior primeiro',
      cmp: (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0) || byDue(a, b),
    },
    {
      key: 'pagamento',
      label: 'Pagamento',
      dir: 'mais recente primeiro',
      cmp: (a, b) => cmpDate(paidKey(b), paidKey(a)) || b.id.localeCompare(a.id),
    },
  ],
  money: (row) => Number(row.value ?? 0),
  noun: ['parcela', 'parcelas'],
}

/* A busca e os menus da lista, SEM a visão (Situação): é o que os cartões e o
   recorte carregam — a situação, cada um diz a sua. */
export function clientScopeOf(state: ListFilterState): { search: string; scope: ClientListScope } {
  return {
    search: state.q.trim(),
    scope: {
      projects: state.sel.projeto ?? [],
      contracts: state.sel.contrato ?? [],
      methods: state.sel.forma ?? [],
    },
  }
}

/* A linha passa na busca e nos menus da lista (a visão fica de fora). */
export function passesClientScope(row: ReceivableRow, state: ListFilterState): boolean {
  return passes(row, state, CLIENT_PAYMENTS_FILTER, { sel: 'situacao' })
}

/* O recorte `cli.` com `.q-`/`.p-`/`.k-`/`.f-` aplicado às linhas do cliente. */
export function applyClientRecorteScope(rows: ReceivableRow[], def: Pick<RecorteDef, 'search' | 'clientScope'>) {
  const scope = def.clientScope
  if (!def.search && !scope?.projects.length && !scope?.contracts.length && !scope?.methods.length) return rows
  const state: ListFilterState = {
    q: def.search,
    sel: { projeto: scope?.projects ?? [], contrato: scope?.contracts ?? [], forma: scope?.methods ?? [] },
    tog: {},
    sort: null,
  }
  return rows.filter((row) => passesClientScope(row, state))
}
