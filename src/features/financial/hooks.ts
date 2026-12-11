import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addMonths } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { fetchAllPages, mergeById } from '@/lib/fetch-all'
import { accentInsensitivePattern } from '@/lib/search-pattern'
import type { TablesInsert } from '@/lib/database.types'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import { contractKeys } from '@/features/contracts/hooks'
import {
  financialCategoryInputSchema,
  payableInputSchema,
  receivableInputSchema,
} from './schemas'
import type {
  AccountPayable,
  ContractRef,
  DeleteRecurringOption,
  FinancialCategory,
  FinancialCategoryInput,
  FinancialStatusFilter,
  GeneratedInstallments,
  MonthYear,
  NamedRef,
  PayableFilters,
  PayableInput,
  PayableRow,
  ReceivableFilters,
  ReceivableInput,
  ReceivableRow,
} from './types'
import { compareReceivables } from './status'
import { belongsToClient, clientReceivablesOrFilter, serializeRecorte, type RecorteDef } from './recortes'
import { applyClientRecorteScope } from './client-payments'
import { rangeOf, type DateRange } from '@/lib/period'

export const financialKeys = {
  all: ['financial'] as const,
  receivables: () => [...financialKeys.all, 'receivables'] as const,
  receivableList: (filters: ReceivableFilters) =>
    [...financialKeys.receivables(), filters] as const,
  payables: () => [...financialKeys.all, 'payables'] as const,
  payableList: (filters: PayableFilters) => [...financialKeys.payables(), filters] as const,
  /* DENTRO de `payables()`: a contagem do grupo muda a cada exclusão, e quem
     invalida a lista depois de apagar precisa derrubar o número junto. */
  recurrenceGroup: (parentId: string) =>
    [...financialKeys.payables(), 'recurrence-group', parentId] as const,
  categories: () => [...financialKeys.all, 'categories'] as const,
}

/* `AccountReceivable.list('-due_date')` é como o original carrega as telas — a
   lista inteira. Aqui já vem recortada por mês, então o teto é folga. */
const LIST_LIMIT = 500

const ACCOUNT_ERROR_MESSAGES: DatabaseErrorMessages = {
  accounts_receivable_contract_installment_key:
    'Esta parcela já existe para este contrato. Se está gerando as parcelas de novo, apague as anteriores antes — o sistema não duplica parcela.',
  /*
    `accounts_receivable_contract_installment_key`. A parcela 3 de um contrato só
    existe uma vez. É a proteção que a migration 0041 escolheu no lugar da
    consulta prévia do original (Contracts.jsx:655), que não impede nada quando
    dois cliques passam pelo teste ao mesmo tempo.
  */
  '23505': 'Já existe uma parcela com esse número neste contrato.',
  '23503':
    'O cliente, o contrato ou o projeto informado não existe mais neste escritório.',
  '23502': 'Falta um campo obrigatório: descrição, valor e vencimento.',
  /*
    Os checks das migrations 0040 e 0041. Os schemas normalizam antes de gravar,
    então chegar aqui significa gravação vinda de outro caminho — a frase existe
    para não virar nome de constraint na tela.
  */
  '23514':
    'A conta está num estado que o sistema não aceita. Confira o valor, o status, a data de pagamento e o plano de recorrência.',
}

const CATEGORY_ERROR_MESSAGES: DatabaseErrorMessages = {
  financial_categories_tenant_id_type_name_key:
    'Já existe uma categoria com este nome para este tipo (receita ou despesa). Use a que existe, ou escolha outro nome.',
  /* `financial_categories_tenant_id_type_name_key`. */
  '23505': 'Já existe uma categoria com esse nome para esse tipo.',
  '23502': 'Falta um campo obrigatório: nome e tipo.',
  '23514': 'O nome da categoria não pode ficar em branco.',
}

/*
  DUAS funções, e não uma. `23505` significa coisas diferentes em cada tabela
  deste módulo — parcela duplicada num caso, nome de categoria repetido no outro
  — e uma frase que tentasse cobrir os dois não diria nada a ninguém.
*/
export function describeDatabaseError(error: unknown): string {
  return describeError(error, ACCOUNT_ERROR_MESSAGES)
}

export function describeCategoryError(error: unknown): string {
  return describeError(error, CATEGORY_ERROR_MESSAGES)
}

function useTenantId() {
  const { data } = useCurrentCollaborator()
  return data?.tenant_id
}

/* ── Datas ─────────────────────────────────────────────────────────────── */

/*
  `YYYY-MM-DD` no fuso LOCAL, como `getTodayISO`/`formatDateISO` do original
  (dateUtils.jsx). `toISOString().slice(0,10)` daria o dia errado em Goiânia
  depois das 21h — é o mesmo erro que a migration 0043 registra do lado do banco.
*/
function toISODate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayISO(): string {
  return toISODate(new Date())
}

/*
  O recorte de mês das duas telas: primeiro e último dia, pela data de
  VENCIMENTO (AccountsReceivable.jsx:140-153).

  A DIFERENÇA EM RELAÇÃO AO ORIGINAL É ONDE O FILTRO RODA. Lá a carteira inteira
  desce para o navegador e é peneirada em memória, a cada troca de mês; aqui é
  WHERE, e existe índice para ele desde a 0041
  (`accounts_receivable_tenant_id_due_date_idx`). O recorte é o mesmo, mês a mês,
  inclusive nas bordas.
*/
export function monthRange({ year, month }: MonthYear) {
  const first = new Date(year, month, 1)
  const last = new Date(year, month + 1, 0)
  return { from: toISODate(first), to: toISODate(last) }
}

export function monthYearOf(date: Date): MonthYear {
  return { year: date.getFullYear(), month: date.getMonth() }
}

export function dateOfMonthYear({ year, month }: MonthYear): Date {
  return new Date(year, month, 1)
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  AS DUAS LISTAS LEEM DAS VIEWS, e não das tabelas.

  `accounts_receivable_status` / `accounts_payable_status` (migration 0043) são
  a linha mais `is_overdue` — e, no caso das despesas, mais `generated_count`.
  Assim o "Em atraso" que a lista mostra, o que o filtro usa, o que o cartão soma
  e o que o módulo 10 vai somar são literalmente o mesmo cálculo, feito por
  `public.is_financial_overdue`. No original essa mesma expressão está copiada em
  seis lugares.

  As views são SECURITY INVOKER: a RLS da tabela vale para quem consulta. Leitura
  larga por decisão das policies da 0042 — qualquer colaborador ativo do
  escritório lê a carteira; quem esconde Recebíveis e Pagamentos da sidebar é a
  permissão de menu, não a RLS.

  Os `*_name` do base44 saíram do schema (0041, item 1) e voltam como embed. O
  nome do relacionamento é o da CONSTRAINT porque as FK são compostas
  `(coluna, tenant_id)`.
*/
const RECEIVABLES_SELECT = `
  *,
  client:clients!accounts_receivable_client_id_fkey(id, name),
  contract:contracts!accounts_receivable_contract_id_fkey(id, contract_number),
  project:projects!accounts_receivable_project_id_fkey(id, name)
`

const PAYABLES_SELECT = `
  *,
  project:projects!accounts_payable_project_id_fkey(id, name)
`

/*
  As OPÇÕES da consulta, separadas do hook: a Visão Geral precisa das listas de
  SEIS meses de uma vez (o fluxo de caixa) e usa `useQueries` com estas mesmas
  opções — mesma chave, mesmo cache, mesmo número da tela de Recebíveis.
*/
export function receivablesQueryOptions(filters: ReceivableFilters) {
  const { from, to } = monthRange(filters.period)

  return {
    queryKey: financialKeys.receivableList(filters),
    queryFn: async (): Promise<ReceivableRow[]> => {
      let query = supabase
        .from('accounts_receivable_status')
        .select(RECEIVABLES_SELECT)
        .gte('due_date', from)
        .lte('due_date', to)

      query = applyStatusFilter(query, filters.status)

      /* `sortedReceivables` do original (AccountsReceivable.jsx:219-226): mais
         recentes primeiro, por data de criação. */
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(LIST_LIMIT)

      if (error) throw error
      return (data ?? []) as unknown as ReceivableRow[]
    },
  }
}

export function useReceivables(filters: ReceivableFilters) {
  return useQuery(receivablesQueryOptions(filters))
}

export function payablesQueryOptions(filters: PayableFilters) {
  const { from, to } = monthRange(filters.period)

  return {
    queryKey: financialKeys.payableList(filters),
    queryFn: async (): Promise<PayableRow[]> => {
      let query = supabase
        .from('accounts_payable_status')
        .select(PAYABLES_SELECT)
        .gte('due_date', from)
        .lte('due_date', to)

      /* O botão "Mostrar Recorrentes" (AccountsPayable.jsx:443-445): linha-MÃE
         ou ocorrência gerada. */
      if (filters.recurringOnly) {
        query = query.or('is_recurring.eq.true,recurrence_parent_id.not.is.null')
      }

      /*
        FILTRO QUE NÃO EXISTE NO ORIGINAL. Nenhuma das duas telas do base44
        recorta por categoria — a de pagamentos tem mês, texto, status e "só
        recorrentes". Ele existe aqui porque foi pedido para a camada de dados;
        `'all'` é o padrão e é o que reproduz a tela atual.
      */
      if (filters.category !== 'all') {
        query = query.eq('category', filters.category)
      }

      query = applyStatusFilter(query, filters.status)

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(LIST_LIMIT)

      if (error) throw error
      return (data ?? []) as unknown as PayableRow[]
    },
  }
}

export function usePayables(filters: PayableFilters) {
  return useQuery(payablesQueryOptions(filters))
}

/* ── Listas do padrão de filtro (prototypes/filtros.html) ──────────────── */

/*
  AS TELAS DE RECEBÍVEIS E PAGAMENTOS, DEPOIS DO PADRÃO DE FILTRO.

  O QUE VAI PARA O BANCO: o período (por vencimento, `gte`/`lte`), a busca e os
  campos de "Filtros" (Projeto; em Pagamentos, também "só recorrentes"). Antes a
  busca era `Array.filter` sobre o mês carregado; agora é WHERE, e funciona
  igual com "Todo o período".

  A BUSCA É SEM ACENTO E ATRAVESSA O EMBED. "Cliente, projeto" são nomes de
  OUTRAS tabelas, e o PostgREST não faz `or` entre a coluna da linha e a de um
  embed. Então são duas leituras do mesmo recorte — uma com o cliente (ou o
  fornecedor) batendo, outra com o projeto batendo, cada uma com `!inner` no
  embed filtrado — juntas sem repetir. O padrão sem acento é o de
  src/lib/search-pattern.ts (`imatch`), porque não existe coluna sem acento
  nessas tabelas e criar uma seria migration.

  O QUE FICA NO CLIENTE: o STATUS. A lista vem COMPLETA para o recorte (em
  páginas, src/lib/fetch-all.ts), e dela saem as contagens dos chips — que
  respeitam busca, período e Filtros, e NÃO o próprio status (decisão do
  protótipo) — e o recorte do chip escolhido. Fazer o status no banco pediria
  quatro contagens a mais por troca de filtro para responder o que a lista já
  sabe. Os cartões de total somam o que a tabela mostra, como sempre.

  A ORDEM continua a de antes: criação decrescente (`id` só desempata, para a
  paginação não pular linha).

  As chaves ficam DENTRO de `receivables()`/`payables()`: toda escrita do módulo
  já invalida esses prefixos, então a lista filtrada atualiza junto.
*/
export type ReceivableListFilters = {
  range: { from: string; to: string } | null
  search: string
  projectId: string
  /* Qual data o período recorta (`?por=pagamento`): o VENCIMENTO, padrão de
     sempre, ou a data de PAGAMENTO — a que os recortes "Recebido"/"Pago" da
     janela de detalhe usam, e o link "Ver na tela" leva junto. Por pagamento,
     só entra o que foi pago dentro do período. */
  dateBy?: 'due' | 'payment'
  /* O status como WHERE — só o recorte da janela de detalhe manda; as telas
     filtram o chip em memória, sobre a lista inteira do período. */
  status?: FinancialStatusFilter
  /* `?cliente=` (o "Abrir em Contas a Receber" do detalhe do cliente): as
     parcelas DO CLIENTE na régua de `belongsToClient` — a gravada com ele, e a
     sem cliente de um projeto dele. Por id, e não pela busca por nome: "Ana
     Rocha" na busca casava "Luana Rocha". */
  clientId?: string
}

export type PayableListFilters = ReceivableListFilters & { recurringOnly: boolean }

const receivablesSelect = (inner: 'client' | 'project' | null) => `
  *,
  client:clients!accounts_receivable_client_id_fkey${inner === 'client' ? '!inner' : ''}(id, name),
  contract:contracts!accounts_receivable_contract_id_fkey(id, contract_number),
  project:projects!accounts_receivable_project_id_fkey${inner === 'project' ? '!inner' : ''}(id, name)
`

const payablesSelect = (inner: 'project' | null) => `
  *,
  project:projects!accounts_payable_project_id_fkey${inner === 'project' ? '!inner' : ''}(id, name)
`

/* As OPÇÕES separadas do hook pelo mesmo motivo de `receivablesQueryOptions`:
   a Visão Geral lê vários intervalos de uma vez (`useQueries`), com a mesma
   chave e o mesmo cache das telas do financeiro. */
export function receivableListQueryOptions(filters: ReceivableListFilters) {
  return {
    queryKey: [...financialKeys.receivables(), 'filtered', filters] as const,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ReceivableRow[]> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''
      const clientId = filters.clientId || null
      const clientProjectIds = clientId ? await projectIdsOfClient(clientId) : []

      const read = (inner: 'client' | 'project' | null) =>
        fetchAllPages<ReceivableRow>((from, to) => {
          let query = supabase.from('accounts_receivable_status').select(receivablesSelect(inner))
          if (clientId) query = query.or(clientReceivablesOrFilter(clientId, clientProjectIds))
          if (filters.range) {
            const column = filters.dateBy === 'payment' ? 'payment_date' : 'due_date'
            query = query.gte(column, filters.range.from).lte(column, filters.range.to)
          }
          if (filters.projectId) query = query.eq('project_id', filters.projectId)
          if (filters.status) query = applyStatusFilter(query, filters.status)
          if (inner) query = query.filter(`${inner}.name`, 'imatch', pattern)
          /* Vencimento crescente, desempate por criação: `compareReceivables`
             (status.ts), a mesma chave da lista mesclada da busca. */
          return query
            .order('due_date')
            .order('created_at')
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: ReceivableRow[] | null; error: unknown }>
        })

      const ofClient = (rows: ReceivableRow[]) =>
        clientId ? rows.filter((row) => belongsToClient(row, clientId, clientProjectIds)) : rows

      if (!pattern) return ofClient(await read(null))
      const [byClient, byProject] = await Promise.all([read('client'), read('project')])
      return ofClient(mergeById(byClient, byProject).sort(compareReceivables))
    },
  }
}

async function projectIdsOfClient(clientId: string): Promise<string[]> {
  const { data, error } = await supabase.from('projects').select('id').eq('client_id', clientId)
  if (error) throw error
  return (data ?? []).map((project) => project.id)
}

export function payableListQueryOptions(filters: PayableListFilters) {
  return {
    queryKey: [...financialKeys.payables(), 'filtered', filters] as const,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PayableRow[]> => {
      const pattern = filters.search ? accentInsensitivePattern(filters.search) : ''

      /* Fornecedor é coluna da própria linha (`supplier_name`); projeto é embed. */
      const read = (by: 'supplier' | 'project' | null) =>
        fetchAllPages<PayableRow>((from, to) => {
          let query = supabase
            .from('accounts_payable_status')
            .select(payablesSelect(by === 'project' ? 'project' : null))
          if (filters.range) {
            const column = filters.dateBy === 'payment' ? 'payment_date' : 'due_date'
            query = query.gte(column, filters.range.from).lte(column, filters.range.to)
          }
          if (filters.projectId) query = query.eq('project_id', filters.projectId)
          /* "Recorrentes" (o antigo botão "Mostrar Recorrentes",
             AccountsPayable.jsx:443-445): linha-MÃE ou ocorrência gerada. */
          if (filters.recurringOnly) {
            query = query.or('is_recurring.eq.true,recurrence_parent_id.not.is.null')
          }
          if (filters.status) query = applyStatusFilter(query, filters.status)
          if (by === 'supplier') query = query.filter('supplier_name', 'imatch', pattern)
          if (by === 'project') query = query.filter('project.name', 'imatch', pattern)
          return query
            .order('due_date')
            .order('created_at')
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: PayableRow[] | null; error: unknown }>
        })

      if (!pattern) return read(null)
      const [bySupplier, byProject] = await Promise.all([read('supplier'), read('project')])
      return mergeById(bySupplier, byProject).sort(compareReceivables)
    },
  }
}

export function useReceivableList(filters: ReceivableListFilters) {
  return useQuery(receivableListQueryOptions(filters))
}

export function usePayableList(filters: PayableListFilters) {
  return useQuery(payableListQueryOptions(filters))
}

/* Os recortes em memória (chips, cartões, contagens) e a ordem de Recebíveis
   moram em `status.ts`, sem Supabase, para o teste Node importar. Reexportados
   daqui porque é de onde as telas e a Visão Geral sempre importaram. */
export {
  compareReceivables,
  countFinancialByStatus,
  filterFinancialByStatus,
  summarizeFinancial,
} from './status'

/*
  Os quatro botões de status, traduzidos para WHERE — os MESMOS recortes de
  `status.ts` (ver o comentário lá), do lado do banco:

  - `overdue`  → `is_overdue`, que é "não pago e vencido" (migration 0046).
  - `paid`     → `status = 'paid'`.
  - `pending`  → `status <> 'paid'` E `is_overdue = false`: não pago e ainda não
    vencido. Disjunto de `overdue`.

  POR QUE `<> 'paid'` E NÃO `= 'forecast'`: com o teste do original
  (`'Previsto' || 'Pendente'`; 'Pendente' não é valor de status em lugar nenhum
  do base44), a parcela `renegotiated` que ainda NÃO VENCEU não aparecia em
  recorte nenhum — só em "Todos". O predicado de dinheiro que não entrou é
  "diferente de pago", como na migration 0046, e status novo no enum já nasce
  contando.

  O QUE MUDOU EM 2026-12-10, POR DECISÃO DO USUÁRIO: até então `pending` era só
  `status <> 'paid'` — parcela vencida e não paga contava NOS DOIS recortes,
  "Previsto" e "Em atraso", como no original. Agora "Previsto" é só o que ainda
  não venceu, e os recortes somam "Todos".
*/
/*
  UMA função para as duas listas, e não a mesma cadeia de `if` copiada nas duas:
  o recorte é o mesmo, e a única coisa que muda entre recebíveis e pagamentos é
  a view consultada. As duas views têm as mesmas colunas `status` e `is_overdue`,
  e é só isso que este tipo exige de quem chama.
*/
type StatusFilterable<T> = {
  eq(column: 'status', value: 'paid'): T
  eq(column: 'is_overdue', value: boolean): T
  neq(column: 'status', value: 'paid'): T
}

function applyStatusFilter<T extends StatusFilterable<T>>(
  query: T,
  status: FinancialStatusFilter,
): T {
  if (status === 'overdue') return query.eq('is_overdue', true)
  if (status === 'paid') return query.eq('status', 'paid')
  if (status === 'pending') return query.neq('status', 'paid').eq('is_overdue', false)
  return query
}

/*
  A ORDEM DA LISTA DE PAGAMENTOS: a mesma de Recebíveis — vencimento crescente,
  desempate pela ordem de cadastro e por `id` (`compareReceivables`).

  Decisão do usuário em 2026-12-10. O original (AccountsPayable.jsx:722-736)
  jogava "Folha" para o fim e ordenava o resto por criação decrescente; as duas
  telas-irmãs passam a ler na mesma ordem, a do vencimento.
*/
export function sortPayables(rows: PayableRow[]): PayableRow[] {
  return [...rows].sort(compareReceivables)
}


/*
  "ESTE ESCRITÓRIO NÃO TEM NENHUMA CONTA" É OUTRA PERGUNTA, e as duas telas
  precisam dela.

  O original decide entre os dois vazios olhando a lista COMPLETA
  (AccountsReceivable.jsx:722): sem nenhuma conta cadastrada ele mostra o
  EmptyState com o botão "Adicionar Conta"; com contas, mas nenhuma no recorte
  atual, ele mostra a tabela com "Nenhuma conta encontrada com os filtros
  aplicados". São mensagens diferentes porque são situações diferentes — uma pede
  cadastro, a outra pede mudar o filtro.

  Como o recorte de mês passou a ser WHERE, a lista que a tela recebe não
  responde mais essa pergunta. Estas duas consultas respondem: `head: true`, ou
  seja, a contagem viaja no cabeçalho e nenhuma linha desce.

  E A MESMA CONSULTA DÁ O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html):
  com o recorte da tela sem busca e sem Filtros — o mesmo período, a mesma data
  de referência e o mesmo chip —, quantas contas há. Sem recorte, é o total do
  escritório, e "nenhuma" é `0`. Lê a view de status, a mesma da lista
  (SECURITY INVOKER: a RLS da tabela vale), porque o chip precisa de
  `is_overdue`.
*/
export type FinancialCountFilters = {
  range?: DateRange | null
  dateBy?: 'due' | 'payment'
  status?: FinancialStatusFilter
}

function useFinancialRowCount(
  view: 'accounts_receivable_status' | 'accounts_payable_status',
  key: readonly unknown[],
  filters: FinancialCountFilters,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...key, 'count', filters],
    enabled,
    queryFn: async (): Promise<number> => {
      let query = supabase.from(view).select('id', { count: 'exact', head: true })
      if (filters.range) {
        const column = filters.dateBy === 'payment' ? 'payment_date' : 'due_date'
        query = query.gte(column, filters.range.from).lte(column, filters.range.to)
      }
      if (filters.status) query = applyStatusFilter(query, filters.status)
      const { count, error } = await query

      if (error) throw error
      return count ?? 0
    },
  })
}

export function useReceivableCount(filters: FinancialCountFilters = {}, enabled = true) {
  return useFinancialRowCount('accounts_receivable_status', financialKeys.receivables(), filters, enabled)
}

export function usePayableCount(filters: FinancialCountFilters = {}, enabled = true) {
  return useFinancialRowCount('accounts_payable_status', financialKeys.payables(), filters, enabled)
}

/*
  OS DOIS NÚMEROS DO DIÁLOGO DE EXCLUSÃO DE RECORRÊNCIA, contados sobre o GRUPO
  INTEIRO — e é uma correção em relação ao que estava aqui.

  O original conta em memória, sobre a lista completa de despesas, que lá desce
  toda para o navegador (AccountsPayable.jsx:418-435). Como o recorte de mês
  virou WHERE, a lista que a tela tem é de UM MÊS: a mesma conta em memória
  anunciava "1 pagamento futuro" para uma recorrência de dois anos, enquanto a
  exclusão — que roda no banco, sobre o grupo todo (`useDeleteRecurringPayables`)
  — apagava as vinte e quatro. Confirmação destrutiva que sub-relata o estrago é
  instrução falsa, então a contagem passou a ser consulta.

  `head: true` nas duas: a contagem viaja no cabeçalho e nenhuma linha desce.

  OS DOIS RECORTES SÃO OS DA EXCLUSÃO, e não "o grupo" genérico:

  - futuras = as OCORRÊNCIAS que `all_future` apaga (mesma recorrência, vencendo
    de hoje em diante, não pagas). A linha-MÃE fica de fora porque ela não é
    apagada, só encerrada — contá-la diria "será excluído" sobre uma linha que
    continua lá.
  - pagas = as do grupo inteiro, mãe inclusive, que é o que a exclusão preserva.
*/
export type RecurrenceGroupStats = { futureCount: number; paidCount: number }

export function useRecurrenceGroupStats(parentId: string | null | undefined) {
  return useQuery({
    queryKey: financialKeys.recurrenceGroup(parentId ?? ''),
    enabled: Boolean(parentId),
    queryFn: async (): Promise<RecurrenceGroupStats> => {
      if (!parentId) return { futureCount: 0, paidCount: 0 }
      const today = todayISO()

      const [future, paid] = await Promise.all([
        supabase
          .from('accounts_payable')
          .select('id', { count: 'exact', head: true })
          .eq('recurrence_parent_id', parentId)
          .gte('due_date', today)
          .neq('status', 'paid'),
        supabase
          .from('accounts_payable')
          .select('id', { count: 'exact', head: true })
          .or(`id.eq.${parentId},recurrence_parent_id.eq.${parentId}`)
          .eq('status', 'paid'),
      ])

      if (future.error) throw future.error
      if (paid.error) throw paid.error

      return { futureCount: future.count ?? 0, paidCount: paid.count ?? 0 }
    },
  })
}

/*
  Categorias financeiras. ATENÇÃO: nenhuma tela do original lê esta entidade
  (migration 0041) — não há de onde portar uma. A leitura existe porque a tabela
  existe; a tela que a consumir é decisão do usuário.
*/
export function useFinancialCategories() {
  return useQuery({
    queryKey: financialKeys.categories(),
    queryFn: async (): Promise<FinancialCategory[]> => {
      const { data, error } = await supabase
        .from('financial_categories')
        .select('*')
        .order('type')
        .order('name')

      if (error) throw error
      return data ?? []
    },
  })
}

/* ── Agregados dos cartões do topo ─────────────────────────────────────── */

/* `summarizeFinancial` e `countFinancialByStatus` estão em `status.ts`
   (reexportados acima). */

/* ── Escrita: conta a receber ──────────────────────────────────────────── */

export function useCreateReceivable() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: ReceivableInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = receivableInputSchema.parse(input)

      const { data, error } = await supabase
        .from('accounts_receivable')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
    },
  })
}

/*
  O PARCELAMENTO MANUAL DO FORMULÁRIO, EM UMA GRAVAÇÃO SÓ.

  O original manda as N parcelas num `bulkCreate` (AccountsReceivable.jsx:111).
  A tela daqui vinha chamando `useCreateReceivable` em sequência, uma requisição
  por parcela: falha no meio — no limite de tamanho, na RLS, na unicidade
  `(tenant_id, contract_id, installment_number)` — deixava as parcelas anteriores
  criadas e a pessoa com meio parcelamento gravado, sem nada para desfazer.

  UM `insert` COM O ARRAY é um único INSERT no Postgres, e portanto uma única
  transação: ou entram todas, ou não entra nenhuma. Não é RPC nova nem migration
  — é o mesmo recurso que a geração de ocorrências de despesa recorrente já usa
  (`useCreatePayable`).

  As parcelas DE CONTRATO continuam sendo `generate_contract_installments`
  (migration 0044): lá a soma precisa fechar com o valor assinado e a bandeira do
  contrato muda na mesma transação. Aqui os valores são digitados um a um na
  tela, e o total é o que a pessoa escreveu.
*/
export function useCreateReceivableInstallments() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (inputs: ReceivableInput[]) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')

      const rows = inputs.map((input) => ({
        ...receivableInputSchema.parse(input),
        tenant_id: tenantId,
      }))

      const { data, error } = await supabase.from('accounts_receivable').insert(rows).select('id')

      if (error) throw error
      /* INSERT barrado pela policy levanta erro (42501), diferente de UPDATE e
         DELETE; a conferência existe para o caso de o retorno vir vazio por
         outro caminho e a tela anunciar parcelas que não existem. */
      assertRowAffected(
        data,
        'Nenhuma parcela foi criada. É preciso permissão de edição em Recebíveis.',
      )
      return data.length
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
    },
  })
}

export function useUpdateReceivable() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: ReceivableInput }) => {
      const parsed = receivableInputSchema.parse(input)

      const { data, error } = await supabase
        .from('accounts_receivable')
        .update(parsed)
        .eq('id', id)
        .select('id')

      if (error) throw error
      /*
        Escrita negada pela RLS em UPDATE não vira erro: a linha só não é
        alcançada e o PostgREST devolve zero linhas. Sem esta conferência a tela
        diria "atualizada com sucesso" e nada teria mudado.
      */
      assertRowAffected(
        data,
        'Nenhuma conta foi alterada. É preciso permissão de edição em Recebíveis.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
    },
  })
}

export function useDeleteReceivable() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('accounts_receivable')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma conta foi excluída. É preciso permissão de edição em Recebíveis.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
    },
  })
}

/*
  "Marcar como Pago" do menu de cada linha (AccountsReceivable.jsx:95-102): status
  e data do dia, na MESMA escrita.

  No original são um `update` só também, mas o banco agora cobra os dois juntos
  (`accounts_receivable_payment_date_matches_status_check`) — o que impede o
  estado que o original produz quando alguém muda só o status pelo formulário:
  parcela "Paga" sem data, que some de todo relatório por período.
*/
export function useMarkReceivablePaid() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('accounts_receivable')
        .update({ status: 'paid', payment_date: todayISO() })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A conta não foi marcada como paga. É preciso permissão de edição em Recebíveis.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
    },
  })
}

/* ── Escrita: conta a pagar ────────────────────────────────────────────── */

/*
  Criar despesa, e — quando ela é recorrente — gerar as ocorrências na sequência,
  como o original faz (AccountsPayable.jsx:127-147).

  POR QUE ISTO NÃO É UMA FUNÇÃO DE BANCO, ao contrário das parcelas de contrato:
  a recorrência não tem soma que precise fechar com um valor assinado. Cada
  ocorrência vale o mesmo que a mãe, e a policy de INSERT da 0042 já registra que
  a geração é INSERT comum feito pela tela.

  DOIS PALPITES DO ORIGINAL QUE O BANCO AGORA IMPEDE, e por isso saíram daqui:
  quando faltava a data de início ele usava `due_date` (linha 152), e quando a
  frequência não batia com o mapa ele assumia mensal (linha 171). Os dois geram
  lançamento financeiro em data que ninguém pediu — `recurrence_plan_check` cobra
  frequência e início, e o schema recusa antes.
*/
const RECURRENCE_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
}

/*
  O TETO DE 120 É DO ORIGINAL (AccountsPayable.jsx:171), e o comportamento dele
  também: sem `recurrence_count` e sem data de término, uma recorrência mensal
  gera 119 ocorrências — dez anos de lançamentos. Fica como está, e fica
  registrado: o formulário oferece os dois limites como opcionais, então é um
  estado alcançável hoje, no sistema em produção.
*/
const MAX_OCCURRENCES = 120

/*
  AS OCORRÊNCIAS SAEM DO VENCIMENTO DA MÃE, e não de `recurrence_start_date`.
  A mãe É a primeira ocorrência e mora no `due_date`; partir do início gerava
  ocorrência repetida no mês da mãe quando os dois campos divergiam (dado antigo,
  de antes do schema forçar início = vencimento).
*/
function occurrenceRows(parent: AccountPayable): TablesInsert<'accounts_payable'>[] {
  const frequency = parent.recurrence_frequency
  const startDate = parent.due_date
  if (!frequency || !startDate) return []

  const monthsToAdd = RECURRENCE_MONTHS[frequency]
  const [year, month, day] = startDate.split('-').map(Number)
  let current = new Date(year, month - 1, day)

  const endDate = parent.recurrence_end_date
  const count = parent.recurrence_count
  const maxIterations = count ?? MAX_OCCURRENCES

  const rows: TablesInsert<'accounts_payable'>[] = []
  for (let iteration = 1; iteration < maxIterations; iteration += 1) {
    current = addMonths(current, monthsToAdd)
    const due = toISODate(current)

    if (endDate && due > endDate) break

    rows.push({
      tenant_id: parent.tenant_id,
      supplier_name: parent.supplier_name,
      project_id: parent.project_id,
      category: parent.category,
      description: parent.description,
      value: parent.value,
      due_date: due,
      status: 'forecast',
      payment_method: parent.payment_method,
      /* Competência é o MÊS da ocorrência, presa ao dia 1 (migration 0041). No
         original é o texto `format(currentDate, 'MM/yyyy')`. */
      competence_month: `${due.slice(0, 7)}-01`,
      recurrence_parent_id: parent.id,
      /* Ocorrência não é mãe: `accounts_payable_occurrence_is_not_recurring_check`.
         O original grava o mesmo `is_recurring: false` (linha 205). */
      is_recurring: false,
    })
  }

  return rows
}

export function useCreatePayable() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: PayableInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = payableInputSchema.parse(input)

      const { data: parent, error } = await supabase
        .from('accounts_payable')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('*')
        .single()

      if (error) throw error
      if (!parent.is_recurring) return { id: parent.id, generated: 0 }

      const rows = occurrenceRows(parent)
      if (rows.length === 0) return { id: parent.id, generated: 0 }

      const { error: occurrenceError } = await supabase.from('accounts_payable').insert(rows)
      /*
        A mãe já existe neste ponto. Se as ocorrências falharem, o erro sobe — e
        a tela precisa dizer isso, porque o original engole a falha do
        `bulkCreate` no meio da mutation e mostra "criado com sucesso" para uma
        recorrência que não gerou nada.
      */
      if (occurrenceError) throw occurrenceError

      return { id: parent.id, generated: rows.length }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/*
  Editar despesa. `updateAll` é o "Atualizar também todos os pagamentos
  recorrentes futuros desta série" do formulário (AccountPayableForm.jsx:358-371).

  O recorte dos futuros é o do original (AccountsPayable.jsx:237-242): mesma
  recorrência, vencimento de hoje em diante, e ainda não pagos. As colunas
  regravadas nos irmãos são as que o original regrava, MENOS `responsible_id` e
  `responsible_name`, que não existem no schema (migration 0041, item 7).

  O vencimento NÃO é propagado, como no original: cada ocorrência tem a sua data.
*/
export function useUpdatePayable() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      input,
      current,
      updateAll = false,
    }: {
      id: string
      input: PayableInput
      current: AccountPayable
      updateAll?: boolean
    }) => {
      const parsed = payableInputSchema.parse(input)

      const { data, error } = await supabase
        .from('accounts_payable')
        .update(parsed)
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma conta foi alterada. É preciso permissão de edição em Pagamentos.',
      )

      if (!updateAll || !current.recurrence_parent_id) return { id, updatedCount: 1 }

      /*
        UMA requisição para os irmãos, e não uma por linha como no original
        (`Promise.all` de N updates, linha 245): aqui todas recebem os MESMOS
        valores, então um único UPDATE com `in`/`gte`/`neq` faz o serviço. A FK
        composta de `recurrence_parent_id` é o que garante que o grupo alcançado
        nunca sai do escritório.
      */
      const { data: siblings, error: siblingsError } = await supabase
        .from('accounts_payable')
        .update({
          supplier_name: parsed.supplier_name,
          category: parsed.category,
          description: parsed.description,
          value: parsed.value,
          payment_method: parsed.payment_method,
          project_id: parsed.project_id,
        })
        .eq('recurrence_parent_id', current.recurrence_parent_id)
        .neq('id', id)
        .gte('due_date', todayISO())
        .neq('status', 'paid')
        .select('id')

      if (siblingsError) throw siblingsError
      return { id, updatedCount: (siblings?.length ?? 0) + 1 }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/*
  Excluir despesa avulsa, ou a ocorrência escolhida
  (AccountsPayable.jsx:279-292).

  Apagar a linha-MÃE de uma recorrência com ocorrências vivas falha na FK, de
  propósito (migration 0041): a tela precisa dizer o que fazer com os filhos, e
  ela já oferece essa escolha — ver `useDeleteRecurringPayables`.
*/
export function useDeletePayable() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('accounts_payable')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma conta foi excluída. É preciso permissão de edição em Pagamentos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/*
  As duas opções do DeleteRecurringDialog (AccountsPayable.jsx:294-350).

  `single` apaga só a linha escolhida e a recorrência continua.

  `all_future` apaga, do grupo inteiro, o que vence de hoje em diante e não está
  pago, e encerra a recorrência na linha-mãe. O grupo é resolvido com
  `recurrence_parent_id || id`, um único nível — que é o que o original assume
  (linha 419) e o que
  `accounts_payable_occurrence_is_not_recurring_check` garante no banco.

  ORDEM IMPORTA: as ocorrências saem ANTES da mãe, senão a FK recusa. O original
  apaga tudo em `Promise.all`, sem ordem definida, e depende de a mãe raramente
  estar no conjunto.
*/
export function useDeleteRecurringPayables() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      account,
      option,
    }: {
      account: AccountPayable
      option: DeleteRecurringOption
    }) => {
      if (option === 'single') {
        const { data, error } = await supabase
          .from('accounts_payable')
          .delete()
          .eq('id', account.id)
          .select('id')

        if (error) throw error
        assertRowAffected(
          data,
          'Nenhuma conta foi excluída. É preciso permissão de edição em Pagamentos.',
        )
        return { deleted: 1 }
      }

      const parentId = account.recurrence_parent_id ?? account.id
      const today = todayISO()

      const { data: children, error: childrenError } = await supabase
        .from('accounts_payable')
        .delete()
        .eq('recurrence_parent_id', parentId)
        .gte('due_date', today)
        .neq('status', 'paid')
        .select('id')

      if (childrenError) throw childrenError

      /*
        A mãe só é encerrada; ela não é apagada mesmo quando o vencimento dela
        também é futuro. É o que o original faz (linha 328-333) — encerrar
        preserva o histórico das ocorrências já pagas, que apontam para ela.
      */
      const { data: parent, error: parentError } = await supabase
        .from('accounts_payable')
        .update({ recurrence_status: 'ended' })
        .eq('id', parentId)
        .eq('is_recurring', true)
        .select('id')

      if (parentError) throw parentError

      assertRowAffected(
        [...(children ?? []), ...(parent ?? [])],
        'Nada foi excluído. É preciso permissão de edição em Pagamentos.',
      )
      return { deleted: children?.length ?? 0 }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/*
  "Marcar como Pago" da tela de Pagamentos, que passa por um diálogo pedindo a
  forma de pagamento (MarkAsPaidDialog.jsx). Quando ninguém escolhe, o original
  mantém a forma que já estava na linha (linha 360).

  AS TRÊS COLUNAS DE AUDITORIA DO ORIGINAL — `paid_by_user_id`,
  `paid_by_user_name`, `paid_at` (linhas 362-364) — NÃO EXISTEM no schema: elas
  não estão declaradas na entidade `AccountPayable` do base44, ou seja, o
  original grava campos que a própria entidade não tem. Quem quiser auditoria de
  pagamento precisa de colunas de verdade, e isso é migration nova.
*/
export function useMarkPayablePaid() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      account,
      paymentMethod,
    }: {
      account: AccountPayable
      paymentMethod?: AccountPayable['payment_method']
    }) => {
      const { data, error } = await supabase
        .from('accounts_payable')
        .update({
          status: 'paid',
          payment_date: todayISO(),
          payment_method: paymentMethod ?? account.payment_method,
        })
        .eq('id', account.id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A conta não foi marcada como paga. É preciso permissão de edição em Pagamentos.',
      )
      return account.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/*
  DESFAZER O PAGAMENTO — não existe no original, em nenhuma das duas telas.

  Foi pedido para a camada de dados, e é o gesto simétrico do "Marcar como Pago":
  status volta a `forecast` e a data sai junto, porque o check
  `*_payment_date_matches_status_check` cobra os dois lados. Desfazer só o status
  deixaria data de pagamento em conta prevista, que é um dos estados que o base44
  aceita e a migration 0041 recusa.

  NENHUMA TELA DEVE GANHAR ESSE BOTÃO SEM DECISÃO DO USUÁRIO: no sistema atual,
  marcar como pago é irreversível pela interface, e acrescentar o caminho de
  volta muda o que a equipe pode fazer com um lançamento já conciliado.

  `table` é a metade que muda entre as duas telas; o resto é idêntico.
*/
function useUndoPayment(table: 'accounts_receivable' | 'accounts_payable', menu: string) {
  const queryClient = useQueryClient()
  const scope =
    table === 'accounts_receivable' ? financialKeys.receivables() : financialKeys.payables()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from(table)
        .update({ status: 'forecast', payment_date: null })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        `O pagamento não foi desfeito. É preciso permissão de edição em ${menu}.`,
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scope })
    },
  })
}

export function useUndoReceivablePayment() {
  return useUndoPayment('accounts_receivable', 'Recebíveis')
}

export function useUndoPayablePayment() {
  return useUndoPayment('accounts_payable', 'Pagamentos')
}

/*
  Pausar, reativar e encerrar a recorrência (AccountsPayable.jsx:527-549). Um
  UPDATE de uma coluna só, na linha-MÃE.

  Pausar não apaga as ocorrências já geradas; encerrar é o estado final que a
  exclusão em lote também deixa.
*/
export function useSetRecurrenceStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string
      status: NonNullable<AccountPayable['recurrence_status']>
    }) => {
      const { data, error } = await supabase
        .from('accounts_payable')
        .update({ recurrence_status: status })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A recorrência não foi alterada. É preciso permissão de edição em Pagamentos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.payables() })
    },
  })
}

/* ── Escrita: categorias financeiras ───────────────────────────────────── */

export function useCreateFinancialCategory() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: FinancialCategoryInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = financialCategoryInputSchema.parse(input)

      const { data, error } = await supabase
        .from('financial_categories')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.categories() })
    },
  })
}

export function useUpdateFinancialCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: FinancialCategoryInput }) => {
      const parsed = financialCategoryInputSchema.parse(input)

      const { data, error } = await supabase
        .from('financial_categories')
        .update(parsed)
        .eq('id', id)
        .select('id')

      if (error) throw error
      /* A escrita de categoria é presa ao menu `payables` (migration 0042): ela
         não tem item próprio na sidebar e é cadastro de apoio das despesas. */
      assertRowAffected(
        data,
        'Nenhuma categoria foi alterada. É preciso permissão de edição em Pagamentos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.categories() })
    },
  })
}

/*
  Apagar categoria. Não há FK de `accounts_payable` para cá — a categoria da
  despesa é enum, gravado na própria linha — então a exclusão não órfã nada, o
  que também quer dizer que ela não é barrada por nada. A migration 0042 registra
  que a tela precisa avisar.
*/
export function useDeleteFinancialCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('financial_categories')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma categoria foi excluída. É preciso permissão de edição em Pagamentos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.categories() })
    },
  })
}

/* ── Geração das parcelas do contrato ──────────────────────────────────── */

/*
  Os erros de negócio de `public.generate_contract_installments` (migration
  0044). Todos saem como P0001 com mensagem ESTÁVEL — a função foi escrita assim
  justamente para que a tradução vivesse aqui e não dependesse do texto do
  Postgres.

  `not_authorized` é o caso que precisa aparecer: a função é SECURITY DEFINER e
  confere `can_edit_menu('receivables')` POR DENTRO, então a recusa chega como
  erro da chamada, e não como zero linhas afetadas. Engolir isso deixaria a tela
  dizendo que gerou parcelas para quem não pode gerar nenhuma.
*/
const INSTALLMENT_ERRORS: Record<string, string> = {
  not_authorized:
    'Você não tem permissão para gerar as parcelas deste contrato. É preciso permissão de edição em Recebíveis.',
  contract_not_found: 'Contrato não encontrado neste escritório.',
  installment_plan_missing:
    'O contrato não tem plano de parcelamento. Preencha número de parcelas, primeiro vencimento e periodicidade no contrato.',
  total_value_not_positive:
    'O valor total do contrato precisa ser maior que zero. Se o serviço foi entregue sem cobrança, marque "Bonificação" no diálogo de gerar parcelas.',
  /*
    O contrário do anterior, e a guarda contra o clique errado: marcar
    bonificação num contrato que TEM valor geraria todas as parcelas valendo
    zero e ligaria `installments_generated`, apagando a cobrança inteira sem
    erro nenhum e sem deixar tentar de novo (migration 0095).
  */
  complimentary_requires_zero_total:
    'Só é possível marcar bonificação em contrato com valor total zero. Este contrato tem valor — se a intenção é não cobrar, zere o valor total no contrato antes.',
  installment_value_too_small:
    'O valor do contrato é pequeno demais para esse número de parcelas.',
  installments_already_generated:
    'As parcelas deste contrato já foram geradas. Nenhuma parcela nova foi criada.',
}

/*
  "Gerar Parcelas" do menu de cada contrato (Contracts.jsx:651-717), agora em UMA
  transação no banco.

  O QUE A FUNÇÃO CORRIGE, e por isso a tela não faz mais nada disso:

  1. A soma das parcelas passa a ser EXATAMENTE o valor do contrato — a divisão
     acontece em centavos inteiros, com o resto na primeira parcela. A divisão
     simples do original erra centavos, e a diferença aparece na conciliação
     bancária meses depois.
  2. As parcelas e a bandeira `installments_generated` são a mesma transação. No
     original são duas requisições, e uma falha no meio deixa parcelas criadas
     com a bandeira apagada — o próximo clique cria tudo de novo.
  3. A proteção contra duplicata é a unicidade `(tenant_id, contract_id,
     installment_number)`, e não a consulta prévia do original, que dois cliques
     rápidos atravessam.

  Invalida também a lista de CONTRATOS: a bandeira que a linha mostra
  ("Geradas / Pendente") muda dentro desta mesma transação.
*/
export function useGenerateContractInstallments() {
  const queryClient = useQueryClient()

  return useMutation({
    /*
      `complimentary` é BONIFICAÇÃO: serviço entregue sem cobrança (migration
      0095). Vai como argumento explícito e nunca é inferido do valor zero — a
      função exige total zero para aceitá-lo, mas quem decide que aquele zero é
      deliberado é a pessoa na tela, não o número.
    */
    mutationFn: async ({
      contractId,
      complimentary = false,
    }: {
      contractId: string
      complimentary?: boolean
    }): Promise<GeneratedInstallments> => {
      const { data, error } = await supabase.rpc('generate_contract_installments', {
        p_contract_id: contractId,
        p_complimentary: complimentary,
      })

      if (error) {
        const known = INSTALLMENT_ERRORS[error.message]
        if (known) throw new WriteError(known)
        throw error
      }

      return data as unknown as GeneratedInstallments
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financialKeys.receivables() })
      void queryClient.invalidateQueries({ queryKey: contractKeys.all })
    },
  })
}

/* ── Janela de detalhe (prototypes/janelas.html) ───────────────────────── */

/*
  A FICHA DA PARCELA lê UMA parcela da view (o `is_overdue` é o mesmo da
  lista), com o que a seção "Origem" desenha: o contrato com tipo, parcelamento,
  valor e status; o cliente com tipo e telefone; o projeto pelo nome (a linha
  dele pede fase e progresso, e isso vem de `useProjectSummary`).

  As chaves ficam DENTRO de `receivables()`/`payables()`: editar, marcar como
  pago ou emitir cobrança por cima da ficha invalida esses prefixos, e a ficha
  se atualiza junto com a lista.
*/
export type ReceivableContractRef = ContractRef & {
  contract_type: string
  installment_count: number | null
  total_value: number
  status: string
  installments_generated: boolean
}

export type ReceivableClientRef = NamedRef & { client_type: string | null; phone: string }

export type ReceivableDetail = ReceivableRow & {
  client: ReceivableClientRef | null
  contract: ReceivableContractRef | null
}

const RECEIVABLE_DETAIL_SELECT = `
  *,
  client:clients!accounts_receivable_client_id_fkey(id, name, client_type, phone),
  contract:contracts!accounts_receivable_contract_id_fkey(id, contract_number, contract_type, installment_count, total_value, status, installments_generated),
  project:projects!accounts_receivable_project_id_fkey(id, name)
`

export function useReceivableDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...financialKeys.receivables(), 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<ReceivableDetail | null> => {
      const { data, error } = await supabase
        .from('accounts_receivable_status')
        .select(RECEIVABLE_DETAIL_SELECT)
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return (data ?? null) as unknown as ReceivableDetail | null
    },
  })
}

export function usePayableDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: [...financialKeys.payables(), 'detail', id] as const,
    enabled: Boolean(id),
    queryFn: async (): Promise<PayableRow | null> => {
      const { data, error } = await supabase
        .from('accounts_payable_status')
        .select(PAYABLES_SELECT)
        .eq('id', id!)
        .maybeSingle()
      if (error) throw error
      return (data ?? null) as unknown as PayableRow | null
    },
  })
}

/*
  As parcelas de UM contrato ou de UM projeto, na ordem do vencimento. A ficha
  do contrato lista as geradas; a do projeto soma recebido/previsto/em atraso a
  partir delas, com os recortes de `status.ts`.
*/
export function useReceivablesOf(by: { contractId?: string | null; projectId?: string | null }) {
  const column = by.contractId ? 'contract_id' : 'project_id'
  const value = by.contractId ?? by.projectId ?? null
  return useQuery({
    queryKey: [...financialKeys.receivables(), 'of', column, value] as const,
    enabled: Boolean(value),
    queryFn: async (): Promise<ReceivableRow[]> =>
      fetchAllPages<ReceivableRow>(
        (from, to) =>
          supabase
            .from('accounts_receivable_status')
            .select(RECEIVABLES_SELECT)
            .eq(column, value!)
            .order('due_date')
            .order('installment_number')
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: ReceivableRow[] | null; error: unknown }>,
      ),
  })
}

/*
  AS LINHAS DE UM RECORTE FINANCEIRO (janela de detalhe, `recorte:<id>`).

  A MESMA CONSULTA DAS TELAS (`receivableListQueryOptions` /
  `payableListQueryOptions`): período pela data que o recorte conta, projeto,
  busca sem acento em cliente/fornecedor e projeto, "Recorrentes" — e o status
  como WHERE, pela mesma regra dos chips (`applyStatusFilter`). Assim o cartão
  que somou a lista da tela abre a janela que soma o mesmo, e a regra de
  `rowInRecorte` (recortes.ts) continua sendo a que o teste confere.

  O intervalo é o do FILTRO, e não o visível: "Recebido" do mês corrente não
  tem pagamento no futuro, e "Previsto" não tem linha vencida antes de hoje —
  o status já corta isso.

  Em ordem da data que o recorte conta. Sem `placeholderData`: trocar de recorte
  não pode mostrar a lista do anterior. A chave fica dentro de
  `receivables()`/`payables()`: dar baixa numa parcela aberta a partir do
  recorte tira a linha dele.
*/
/*
  O RECORTE POR CLIENTE (`cli.<recorte>.<cliente>`): as parcelas do cliente na
  régua do "Valor Total Faturado" do detalhe dele (`useClientHistory`) — a
  gravada com o cliente, e a sem cliente de um projeto dele. Mesmo `or`, mesmo
  `belongsToClient`, então a janela soma o número do cartão. Sem status, todas:
  é a lista da seção Pagamentos (`useClientReceivables`), que os cartões somam.
*/
async function clientReceivableRows(
  clientId: string,
  status: RecorteDef['status'] | undefined,
): Promise<ReceivableRow[]> {
  const projectIds = await projectIdsOfClient(clientId)
  const rows = await fetchAllPages<ReceivableRow>((from, to) => {
    let query = supabase
      .from('accounts_receivable_status')
      .select(receivablesSelect(null))
      .or(clientReceivablesOrFilter(clientId, projectIds))
    if (status === 'open') query = query.neq('status', 'paid')
    else if (status && status !== 'all') query = applyStatusFilter(query, status)
    return query
      .order('due_date')
      .order('created_at')
      .order('id')
      .range(from, to) as unknown as PromiseLike<{ data: ReceivableRow[] | null; error: unknown }>
  })
  return rows.filter((row) => belongsToClient(row, clientId, projectIds))
}

export function useRecorteRows<S extends RecorteDef['side']>(
  def: (RecorteDef & { side: S }) | null,
  today: string,
) {
  const side = def?.side ?? 'receber'
  return useQuery({
    queryKey: [
      ...(side === 'receber' ? financialKeys.receivables() : financialKeys.payables()),
      'recorte',
      def ? serializeRecorte(def, today) : null,
      today,
    ] as const,
    enabled: def !== null,
    queryFn: async (): Promise<S extends 'receber' ? ReceivableRow[] : PayableRow[]> => {
      const d = def!
      const base = {
        range: rangeOf(d.period, today),
        search: d.search,
        projectId: d.projectId ?? d.scopeProjectId ?? '',
        clientId: d.scopeClientId ?? undefined,
        dateBy: d.dateBy,
        /* `open` só existe no recorte por cliente (parseRecorte). */
        status: d.status === 'all' || d.status === 'open' ? undefined : d.status,
      }
      const rows: (ReceivableRow | PayableRow)[] = d.clientId
        ? applyClientRecorteScope(await clientReceivableRows(d.clientId, d.status), d)
        : d.side === 'receber'
          ? await receivableListQueryOptions(base).queryFn()
          : await payableListQueryOptions({ ...base, recurringOnly: d.recurringOnly }).queryFn()
      const column = d.dateBy === 'payment' ? 'payment_date' : 'due_date'
      const key = (row: ReceivableRow | PayableRow) => row[column] ?? row.due_date ?? ''
      const sorted = [...rows].sort(
        (a, b) =>
          key(a).localeCompare(key(b)) ||
          (a.due_date ?? '').localeCompare(b.due_date ?? '') ||
          a.id.localeCompare(b.id),
      )
      return sorted as S extends 'receber' ? ReceivableRow[] : PayableRow[]
    },
  })
}

/*
  AS PARCELAS DE UM CLIENTE, todas, para a seção Pagamentos do detalhe dele
  (prototypes/cliente.html). A mesma leitura dos recortes `cli.` que os cartões
  abrem, sem status: os cartões e a lista somam estas linhas com as regras de
  `status.ts`, e a janela soma as mesmas linhas com o status no WHERE.

  A chave mora dentro de `receivables()`: dar baixa numa parcela (pela ficha
  dela, aberta daqui) atualiza a seção.
*/
export function useClientReceivables(clientId: string | null | undefined) {
  return useQuery({
    queryKey: [...financialKeys.receivables(), 'client', clientId] as const,
    enabled: Boolean(clientId),
    queryFn: () => clientReceivableRows(clientId!, undefined),
  })
}
