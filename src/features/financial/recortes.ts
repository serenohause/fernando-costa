import {
  MES_LONGO,
  formatBr,
  periodToParams,
  presetToPeriod,
  rangeOf,
  samePeriod,
  type DateRange,
  type Period,
} from '../../lib/period.ts'

/*
  OS RECORTES FINANCEIROS — "a lista por trás de um número" (prototypes/
  janelas.html, RECORTE).

  O id do recorte viaja na URL da janela (`?ficha=recorte:<id>`), então ele é
  texto, curto e legível:

    recebido.2026-12          parcelas pagas em dezembro (por PAGAMENTO)
    previsto.2026-12          parcelas a vencer em dezembro (por vencimento)
    atraso                    parcelas vencidas e não pagas, todo o período
    pago.2026-12              contas a pagar pagas em dezembro (por PAGAMENTO)
    pagar-previsto.2026-12    contas a pagar a vencer em dezembro
    pagar-atraso              contas a pagar vencidas e não pagas
    todas.2026-12             todas as parcelas que vencem em dezembro
    pagar-todas.2026-12       todas as contas a pagar que vencem em dezembro
    proj.recebido.<projeto>   o mesmo, recortado pelo projeto, todo o período
    cli.recebido.<cliente>    parcelas pagas do cliente, todo o período — o
                              "Valor Total Faturado" do detalhe do cliente
    cli.previsto.<cliente>    parcelas do cliente a vencer (cartão "A vencer"
                              da seção Pagamentos do detalhe do cliente)
    cli.atraso.<cliente>      parcelas do cliente vencidas e não pagas
    cli.receber.<cliente>     a vencer + em atraso do cliente ("A receber",
                              o "Ver as N a receber" da mesma seção)

  O recorte `cli.` aceita, depois do cliente, a busca e os menus da lista
  "Parcelas" do detalhe do cliente (client-payments.ts), para o cartão e o
  "Ver as N" abrirem a janela que soma o número que mostram:
  `.q-<busca>`, `.p-<projeto>[,<projeto>…]`, `.k-<contrato>[,…]` e
  `.f-<forma>[,…]`.

  O período é `AAAA-MM`, `AAAA-MM-DD_AAAA-MM-DD` ou `todo` (o padrão quando
  falta). "Recebido" e "Pago" contam pela DATA DE PAGAMENTO; os outros, pelo
  VENCIMENTO — é a regra do protótipo, e é a mesma que a tela de destino aplica
  quando recebe `?por=pagamento`.

  OS MODIFICADORES, depois do período, em qualquer ordem — o que deixa um número
  JÁ CONTADO por outra régua abrir a lista que soma exatamente ele:

    .venc / .pag      troca o critério de data. As telas do financeiro (sem
                      `?por=pagamento`) contam o recebido e o pago pelo
                      VENCIMENTO: `recebido.2026-12.venc` é a parcela paga que
                      vence em dezembro, o número do cartão. A Visão Geral conta
                      pelo PAGAMENTO desde 2026-12-11 e abre o id sem
                      modificador (`recebido.2026-12`).
    .p-<projeto>      o filtro Projeto da tela (com o período, ao contrário de
                      `proj.`, que é a porta da ficha do projeto).
    .q-<busca>        a busca da tela, com `encodeURIComponent` e o ponto
                      escrito `%2E` (o ponto separa os pedaços do id).
    .rec              "Recorrentes", só em contas a pagar.
    .cl-<cliente>     o filtro Cliente de Recebíveis (`?cliente=`), na régua
                      de `belongsToClient`.

  Um número tem de abrir a lista que soma ELE: um cartão que diz R$ 3.850 e
  abre uma janela que soma R$ 5.100 é pior que um cartão que não abre.

  Os recortes de status são os de `status.ts`, do lado do banco: `paid`,
  `pending` (não pago E não vencido) e `overdue` (`is_overdue`). Disjuntos.

  Arquivo puro: o teste Node importa daqui.
*/

export type RecorteSide = 'receber' | 'pagar'
/* `open` (não pago, vencido ou não) só existe na porta `cli.receber`. */
export type RecorteStatus = 'paid' | 'pending' | 'overdue' | 'open' | 'all'
export type RecorteDateBy = 'payment' | 'due'

export type RecorteDef = {
  side: RecorteSide
  status: RecorteStatus
  dateBy: RecorteDateBy
  period: Period
  /* A porta `proj.` da ficha do projeto: todo o período, título com o nome. */
  projectId: string | null
  /* A porta `cli.` do detalhe do cliente: todo o período, título com o nome.
     Só existe no id `cli.`; nos outros a chave nem aparece. */
  clientId?: string
  /* O filtro Projeto, a busca e "Recorrentes" da tela de origem. */
  scopeProjectId: string | null
  search: string
  recurringOnly: boolean
  /* O filtro Cliente de Recebíveis (`.cl-`). */
  scopeClientId?: string | null
  /* Os menus da lista do detalhe do cliente (só no `cli.`). */
  clientScope?: ClientListScope
}

export type ClientListScope = { projects: string[]; contracts: string[]; methods: string[] }

const LIST_TOKEN = /^[\w-]+(,[\w-]+)*$/

type Kind = { side: RecorteSide; status: RecorteStatus }

const KINDS: Record<string, Kind> = {
  recebido: { side: 'receber', status: 'paid' },
  previsto: { side: 'receber', status: 'pending' },
  atraso: { side: 'receber', status: 'overdue' },
  todas: { side: 'receber', status: 'all' },
  pago: { side: 'pagar', status: 'paid' },
  'pagar-previsto': { side: 'pagar', status: 'pending' },
  'pagar-atraso': { side: 'pagar', status: 'overdue' },
  'pagar-todas': { side: 'pagar', status: 'all' },
}

/*
  AS PORTAS DO DETALHE DO CLIENTE (prototypes/cliente.html, seção Pagamentos):
  os cartões "A vencer" e "Em atraso", o "Valor Total Faturado" e o "Ver as N"
  da lista. `receber` (a vencer + em atraso) só existe aqui — nas telas do
  financeiro "a receber" não é recorte.
*/
const CLI_KINDS: Record<string, Kind> = {
  recebido: { side: 'receber', status: 'paid' },
  previsto: { side: 'receber', status: 'pending' },
  atraso: { side: 'receber', status: 'overdue' },
  receber: { side: 'receber', status: 'open' },
}

const ALL: Period = { k: 'all' }

function kindName({ side, status }: Kind, kinds: Record<string, Kind> = KINDS): string {
  return Object.keys(kinds).find((k) => kinds[k].side === side && kinds[k].status === status)!
}

/* O critério que o recorte usa quando o id não diz: pago conta pelo
   pagamento; o resto, pelo vencimento. */
function defaultDateBy(status: RecorteStatus): RecorteDateBy {
  return status === 'paid' ? 'payment' : 'due'
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const PERIOD_TOKEN = /^(todo|\d{4}-\d{2}|\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2})$/

function parsePeriodToken(token: string | undefined): Period | null {
  if (!token || token === 'todo') return ALL
  const month = /^(\d{4})-(\d{2})$/.exec(token)
  if (month) {
    const m = Number(month[2])
    if (m < 1 || m > 12) return null
    return { k: 'month', y: Number(month[1]), m }
  }
  const [from, to] = token.split('_')
  if (from && to && ISO.test(from) && ISO.test(to)) {
    return from <= to ? { k: 'custom', from, to } : { k: 'custom', from: to, to: from }
  }
  return null
}

function periodToken(period: Period, today: string): string {
  if (period.k === 'month') return `${period.y}-${String(period.m).padStart(2, '0')}`
  const range = rangeOf(period, today)
  if (!range) return 'todo'
  return `${range.from}_${range.to}`
}

/* A busca dentro do id: sem vírgula, espaço nem ponto. */
export function encodeSearch(search: string): string {
  return encodeURIComponent(search).replace(/\./g, '%2E')
}

function decodeSearch(token: string): string | null {
  try {
    return decodeURIComponent(token)
  } catch {
    return null
  }
}

export function parseRecorte(id: string): RecorteDef | null {
  const parts = id.split('.')
  if (parts[0] === 'proj') {
    const [, name, projectId] = parts
    const kind = KINDS[name]
    if (!kind || !projectId || parts.length !== 3) return null
    return {
      ...kind,
      dateBy: defaultDateBy(kind.status),
      period: ALL,
      projectId,
      scopeProjectId: null,
      search: '',
      recurringOnly: false,
    }
  }
  if (parts[0] === 'cli') {
    const [, name, clientId] = parts
    const kind = Object.hasOwn(CLI_KINDS, name) ? CLI_KINDS[name] : undefined
    if (!kind || !clientId) return null
    const scope: ClientListScope = { projects: [], contracts: [], methods: [] }
    const lists: Record<string, keyof ClientListScope> = { p: 'projects', k: 'contracts', f: 'methods' }
    let search: string | null = null
    for (const token of parts.slice(3)) {
      const [prefix] = token.split('-', 1)
      const body = token.slice(prefix.length + 1)
      if (prefix === 'q' && body) {
        if (search !== null) return null
        search = decodeSearch(body)
        if (search === null) return null
      } else if (Object.hasOwn(lists, prefix) && LIST_TOKEN.test(body)) {
        const key = lists[prefix]
        if (scope[key].length) return null
        scope[key] = body.split(',')
      } else {
        return null
      }
    }
    return {
      ...kind,
      dateBy: defaultDateBy(kind.status),
      period: ALL,
      projectId: null,
      clientId,
      scopeProjectId: null,
      search: search ?? '',
      recurringOnly: false,
      ...(scope.projects.length || scope.contracts.length || scope.methods.length ? { clientScope: scope } : {}),
    }
  }
  const kind = KINDS[parts[0]]
  if (!kind) return null
  let period: Period | null = null
  let dateBy: RecorteDateBy | null = null
  let scopeProjectId: string | null = null
  let search: string | null = null
  let recurringOnly = false
  let scopeClientId: string | null = null
  for (const token of parts.slice(1)) {
    if (PERIOD_TOKEN.test(token)) {
      if (period) return null
      period = parsePeriodToken(token)
      if (!period) return null
    } else if (token === 'venc' || token === 'pag') {
      if (dateBy) return null
      dateBy = token === 'venc' ? 'due' : 'payment'
    } else if (token.startsWith('cl-') && token.length > 3 && kind.side === 'receber') {
      if (scopeClientId) return null
      scopeClientId = token.slice(3)
    } else if (token.startsWith('p-') && token.length > 2) {
      if (scopeProjectId) return null
      scopeProjectId = token.slice(2)
    } else if (token.startsWith('q-') && token.length > 2) {
      if (search !== null) return null
      search = decodeSearch(token.slice(2))
      if (search === null) return null
    } else if (token === 'rec' && kind.side === 'pagar') {
      if (recurringOnly) return null
      recurringOnly = true
    } else {
      return null
    }
  }
  return {
    ...kind,
    dateBy: dateBy ?? defaultDateBy(kind.status),
    period: period ?? ALL,
    projectId: null,
    scopeProjectId,
    search: search ?? '',
    recurringOnly,
    ...(scopeClientId ? { scopeClientId } : {}),
  }
}

export function serializeRecorte(def: RecorteDef, today: string): string {
  if (def.clientId) {
    const scope = def.clientScope
    const cliMods = [
      scope?.projects.length ? `p-${scope.projects.join(',')}` : null,
      scope?.contracts.length ? `k-${scope.contracts.join(',')}` : null,
      scope?.methods.length ? `f-${scope.methods.join(',')}` : null,
      def.search ? `q-${encodeSearch(def.search)}` : null,
    ].filter(Boolean)
    return [`cli.${kindName(def, CLI_KINDS)}.${def.clientId}`, ...cliMods].join('.')
  }
  const name = kindName(def)
  if (def.projectId) return `proj.${name}.${def.projectId}`
  const parts = [name]
  const token = periodToken(def.period, today)
  const mods: string[] = []
  if (def.dateBy !== defaultDateBy(def.status)) mods.push(def.dateBy === 'due' ? 'venc' : 'pag')
  if (def.scopeProjectId) mods.push(`p-${def.scopeProjectId}`)
  if (def.scopeClientId && def.side === 'receber') mods.push(`cl-${def.scopeClientId}`)
  if (def.search) mods.push(`q-${encodeSearch(def.search)}`)
  if (def.recurringOnly && def.side === 'pagar') mods.push('rec')
  if (token !== 'todo' || mods.length > 0) parts.push(token)
  return [...parts, ...mods].join('.')
}

/*
  O id de um recorte a partir de um filtro de tela: o que o cartão contou vira
  o que a janela lista. Busca vazia, sem projeto e sem "Recorrentes" somem do id.
*/
/*
  O CARTÃO DE TOTAL DAS TELAS DO FINANCEIRO soma a lista JÁ RECORTADA pelo chip
  de status — com "Recebido" escolhido, "Total" é o recebido e "Previsto" é
  zero. O recorte que o cartão abre é o cruzamento dos dois: "Total" é o
  próprio chip; os outros cartões são eles mesmos quando o chip é "Todos" ou o
  mesmo status, e nada (cartão parado, R$ 0) quando o chip é outro.
*/
export function cardRecorteStatus(chip: RecorteStatus, card: RecorteStatus): RecorteStatus | null {
  if (card === 'all') return chip
  if (chip === 'all' || chip === card) return card
  return null
}

export function recorteId(
  spec: {
    side: RecorteSide
    status: RecorteStatus
    period: Period
    dateBy?: RecorteDateBy
    scopeProjectId?: string | null
    scopeClientId?: string | null
    search?: string
    recurringOnly?: boolean
  },
  today: string,
): string {
  return serializeRecorte(
    {
      side: spec.side,
      status: spec.status,
      dateBy: spec.dateBy ?? defaultDateBy(spec.status),
      period: spec.period,
      projectId: null,
      scopeProjectId: spec.scopeProjectId || null,
      search: (spec.search ?? '').trim(),
      recurringOnly: Boolean(spec.recurringOnly),
      scopeClientId: spec.scopeClientId || null,
    },
    today,
  )
}

/* O recorte `cli.` com a busca e os menus da lista do detalhe do cliente. */
export function clientRecorteId(
  kind: 'recebido' | 'previsto' | 'atraso' | 'receber',
  clientId: string,
  filters: { search: string; scope: ClientListScope },
  today: string,
): string {
  return serializeRecorte(
    {
      ...CLI_KINDS[kind],
      dateBy: defaultDateBy(CLI_KINDS[kind].status),
      period: ALL,
      projectId: null,
      clientId,
      scopeProjectId: null,
      search: filters.search.trim(),
      recurringOnly: false,
      clientScope: filters.scope,
    },
    today,
  )
}

/* ── Textos ────────────────────────────────────────────────────────────── */

const WORD: Record<RecorteSide, Record<RecorteStatus, string>> = {
  receber: { paid: 'Recebido', pending: 'Previsto', overdue: 'Em atraso', open: 'A receber', all: 'Total' },
  pagar: { paid: 'Pago', pending: 'A pagar', overdue: 'Em atraso', open: 'Em aberto', all: 'Total' },
}

/* O que a lista "todas" é, no título: "Parcelas de dezembro". */
const ALL_NOUN: Record<RecorteSide, string> = { receber: 'Parcelas', pagar: 'Contas a pagar' }

/* O rótulo do número no resumo ("Recebido", "Em atraso", "Total"). */
export function recorteLabel(def: RecorteDef): string {
  /* No detalhe do cliente o cartão se chama "A vencer" (nome aprovado), e a
     janela que ele abre tem de dizer o mesmo. */
  if (def.clientId && def.status === 'pending') return 'A vencer'
  return WORD[def.side][def.status]
}

/*
  O intervalo que o recorte MOSTRA, que pode ser mais curto que o do filtro: o
  "Recebido" do mês corrente vai só até hoje (não há pagamento no futuro), e o
  "Previsto" começa hoje (o que venceu antes é "Em atraso"). É o subtítulo do
  protótipo: "01/12 – 10/12/2026", "10/12 – 31/12/2026". Pelo VENCIMENTO o pago
  não é cortado: parcela paga adiantada vence depois de hoje e conta.
*/
export function recorteVisibleRange(def: RecorteDef, today: string): DateRange | null {
  const range = rangeOf(def.period, today)
  if (!range) return null
  if (def.dateBy === 'payment' && range.to > today && range.from <= today) return { from: range.from, to: today }
  if (def.status === 'pending' && def.dateBy === 'due' && range.from < today && range.to >= today) {
    return { from: today, to: range.to }
  }
  return range
}

function shortRange({ from, to }: DateRange): string {
  if (from === to) return formatBr(from)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${sameYear ? formatBr(from).slice(0, 5) : formatBr(from)} – ${formatBr(to)}`
}

function isWholeMonth(def: RecorteDef, today: string): boolean {
  if (def.period.k !== 'month') return false
  const range = rangeOf(def.period, today)!
  const visible = recorteVisibleRange(def, today)!
  return range.from === visible.from && range.to === visible.to
}

/* "por data de recebimento" / "por data de pagamento" / "por vencimento". */
export function recorteCriterion(def: RecorteDef): string {
  if (def.dateBy === 'due') return 'por vencimento'
  return def.side === 'receber' ? 'por data de recebimento' : 'por data de pagamento'
}

/* Os filtros da tela de origem que o recorte carrega, no fim do subtítulo:
   "· projeto Cobertura · busca “silva” · só recorrentes". */
function filtersText(def: RecorteDef, projectName?: string | null, clientName?: string | null): string {
  const bits: string[] = []
  if (def.scopeClientId) bits.push(clientName ? `cliente ${clientName}` : 'um cliente')
  if (def.scopeProjectId) bits.push(projectName ? `projeto ${projectName}` : 'um projeto')
  const scope = def.clientScope
  if (scope?.projects.length === 1 && projectName) bits.push(`projeto ${projectName}`)
  else if (scope?.projects.length) bits.push(countBit(scope.projects.length, 'projeto', 'projetos'))
  if (scope?.contracts.length) bits.push(countBit(scope.contracts.length, 'contrato', 'contratos'))
  if (scope?.methods.length) bits.push(countBit(scope.methods.length, 'forma de pagamento', 'formas de pagamento'))
  if (def.search) bits.push(`busca “${def.search}”`)
  if (def.recurringOnly) bits.push('só recorrentes')
  return bits.map((bit) => ` · ${bit}`).join('')
}

const countBit = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function recorteSubtitle(
  def: RecorteDef,
  today: string,
  projectName?: string | null,
  clientName?: string | null,
): string {
  if (def.clientId) return `Todo o período · parcelas deste cliente${filtersText(def, projectName)}`
  if (def.projectId) {
    return `Todo o período · ${def.side === 'receber' ? 'parcelas' : 'contas'} deste projeto`
  }
  const visible = recorteVisibleRange(def, today)
  const filters = filtersText(def, projectName, clientName)
  if (!visible) return `Todo o período · ${recorteCriterion(def)}${filters}`
  const when =
    def.period.k === 'month' && isWholeMonth(def, today)
      ? `${MES_LONGO[def.period.m - 1]} ${def.period.y}`
      : shortRange(visible)
  return `${when} · ${recorteCriterion(def)}${filters}`
}

/*
  O TÍTULO e a MIGALHA. Os do protótipo: "Recebido em dezembro" / "Previsto
  para dezembro" / "Contas em atraso" / "Pago em dezembro"; com projeto,
  "Recebido · <projeto>" e a migalha só com a palavra. A lista de TODAS as
  parcelas (o "Total" e o "Previsto" da Visão Geral, que somam tudo o que vence
  no período) se chama pelo que é: "Parcelas de dezembro".
*/
export function recorteTitle(
  def: RecorteDef,
  projectName?: string | null,
  clientName?: string | null,
): { title: string; crumb: string } {
  const word = recorteLabel(def)
  if (def.clientId) {
    return { title: clientName ? `${word} de ${clientName}` : word, crumb: word }
  }
  if (def.projectId) {
    return { title: projectName ? `${word} · ${projectName}` : word, crumb: word }
  }
  if (def.status === 'overdue') {
    const title = def.side === 'receber' ? 'Contas em atraso' : 'Contas a pagar em atraso'
    return { title, crumb: 'Em atraso' }
  }
  if (def.status === 'all') {
    const noun = ALL_NOUN[def.side]
    if (def.period.k === 'month') {
      const text = `${noun} de ${MES_LONGO[def.period.m - 1].toLowerCase()}`
      return { title: text, crumb: text }
    }
    if (def.period.k === 'all') return { title: `${noun} · todo o período`, crumb: noun }
    return { title: `${noun} no período`, crumb: `${noun} no período` }
  }
  if (def.period.k === 'month') {
    const month = MES_LONGO[def.period.m - 1].toLowerCase()
    if (def.status === 'pending') {
      return { title: `${word} para ${month}`, crumb: `${word} em ${month}` }
    }
    return { title: `${word} em ${month}`, crumb: `${word} em ${month}` }
  }
  if (def.period.k === 'all') return { title: `${word} · todo o período`, crumb: word }
  return { title: `${word} no período`, crumb: `${word} no período` }
}

/* "parcela"/"parcelas" ou "conta"/"contas". */
export function recorteNoun(def: RecorteDef): [string, string] {
  return def.side === 'receber' ? ['parcela', 'parcelas'] : ['conta', 'contas']
}

/* ── "Ver na tela de …" ────────────────────────────────────────────────── */

/*
  O LINK DE SAÍDA leva o filtro EQUIVALENTE, nos parâmetros que a tela de
  destino já entende (use-filter-params + period.ts): `status`, o período e,
  quando o recorte conta por pagamento, `por=pagamento`. O período padrão da
  tela ("Este mês") some da URL, como a própria tela faz.
*/
const STATUS_PARAM: Record<RecorteSide, Record<RecorteStatus, string | null>> = {
  receber: { paid: 'recebido', pending: 'previsto', overdue: 'atraso', open: null, all: null },
  pagar: { paid: 'pago', pending: 'previsto', overdue: 'atraso', open: null, all: null },
}

/*
  O recorte por CLIENTE (`cli.`) continua sem saída: a lista dele tem busca e
  menus próprios (descrição, contrato, forma) que Recebíveis não entende, e um
  link para uma lista que soma outro número é pior que link nenhum. O filtro
  `?cliente=` de Recebíveis é a porta do "Abrir em Contas a Receber" do detalhe
  do cliente, e volta como `.cl-` nos recortes dos cartões de lá.
*/
export function recorteScreen(def: RecorteDef, today: string): { label: string; href: string } | null {
  if (def.clientId) return null
  const path = def.side === 'receber' ? '/AccountsReceivable' : '/AccountsPayable'
  const label = def.side === 'receber' ? 'Ver na tela de Recebíveis' : 'Ver na tela de Contas a Pagar'
  const params = new URLSearchParams()
  if (def.search) params.set('q', def.search)
  const status = STATUS_PARAM[def.side][def.status]
  if (status) params.set('status', status)
  const project = def.projectId ?? def.scopeProjectId
  if (project) params.set('projeto', project)
  if (def.scopeClientId && def.side === 'receber') params.set('cliente', def.scopeClientId)
  if (def.recurringOnly) params.set('recorrentes', '1')
  const screenDefault = presetToPeriod('este-mes', today)
  if (!samePeriod(def.period, screenDefault)) {
    for (const [key, value] of Object.entries(periodToParams(def.period, today))) params.set(key, value)
  }
  if (def.dateBy === 'payment') params.set('por', 'pagamento')
  const query = params.toString()
  return { label, href: query ? `${path}?${query}` : path }
}

/*
  O mesmo recorte, reaplicado sobre uma linha já carregada — para conferir no
  teste que a consulta e a regra concordam, e para o resumo do projeto contar
  sem uma segunda ida ao banco.
*/
export type RecorteRowLike = {
  status: string | null
  is_overdue: boolean | null
  due_date: string | null
  payment_date: string | null
  project_id: string | null
}

/* A busca (nome do cliente, fornecedor ou projeto, sem acento, no banco) não
   é reaplicada aqui: a linha não traz os nomes. */
export function rowInRecorte(row: RecorteRowLike, def: RecorteDef, today: string): boolean {
  if (def.projectId && row.project_id !== def.projectId) return false
  if (def.scopeProjectId && row.project_id !== def.scopeProjectId) return false
  if (def.status === 'paid' && row.status !== 'paid') return false
  if (def.status === 'overdue' && row.is_overdue !== true) return false
  if (def.status === 'pending' && (row.status === 'paid' || row.is_overdue === true)) return false
  if (def.status === 'open' && row.status === 'paid') return false
  const range = rangeOf(def.period, today)
  if (!range) return true
  const date = def.dateBy === 'payment' ? row.payment_date : row.due_date
  return Boolean(date && date >= range.from && date <= range.to)
}

/* Dias entre duas datas `AAAA-MM-DD`, sem fuso (aritmética em UTC). */
export function daysBetween(from: string, to: string): number {
  const utc = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
  return Math.round((utc(to) - utc(from)) / 86400000)
}

/* ── O faturado do cliente ─────────────────────────────────────────────── */

/*
  DE QUEM É A PARCELA, na régua do "Valor Total Faturado" do detalhe do cliente
  (`useClientHistory`): a que aponta para o cliente, e a que não aponta para
  cliente nenhum mas é de um projeto dele. Parcela de projeto do cliente com
  OUTRO cliente gravado não conta — é do outro.

  Uma regra só para os cartões (o faturado do Histórico, "A vencer" e "Em
  atraso" de Pagamentos) e para os recortes `cli.` que eles abrem: o número e a
  lista não podem discordar.
*/
export type ClientReceivableLike = { client_id: string | null; project_id: string | null }

export function belongsToClient(
  row: ClientReceivableLike,
  clientId: string,
  clientProjectIds: readonly string[],
): boolean {
  if (row.client_id === clientId) return true
  return row.client_id === null && row.project_id !== null && clientProjectIds.includes(row.project_id)
}

/* O `or` do PostgREST que traz as candidatas (o `belongsToClient` refina). */
export function clientReceivablesOrFilter(clientId: string, clientProjectIds: readonly string[]): string {
  const filtro = [`client_id.eq.${clientId}`]
  if (clientProjectIds.length > 0) filtro.push(`project_id.in.(${clientProjectIds.join(',')})`)
  return filtro.join(',')
}
