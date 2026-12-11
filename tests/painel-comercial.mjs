/*
  AS CONTAS DO PAINEL COMERCIAL redesenhado (prototypes/paineis.html, tela
  #comercial).

  COMO RODAR
    npm run test:painel-comercial

  POR QUE ESTE ARQUIVO EXISTE
    O "vs 30 dias atrás" do funil e o "% avançam" entre etapas saem de
    `negotiation_stage_history` (migration 0141), e as duas contas erram sem
    nada quebrar: um delta contra uma foto que o histórico não cobre, uma
    negociação contada duas vezes ou um 100% de amostra de uma. Os cenários
    de F (estado em D) e C (conversão) reproduzem os casos 4.1 e 4.2 de
    supabase/tests/funnel-stage-history.sql, com os mesmos números esperados.

    O módulo é importado de verdade: os imports com alias dele são `import
    type`, que o Node apaga.
*/

process.env.TZ = 'America/Sao_Paulo'

import {
  deltaOrNoBase,
  funnelCompareInstant,
  funnelStateAt,
  funnelStateOf,
  historyCovers,
  movedSince,
  resultBetween,
  resultRecortePeriod,
  sortStalled,
  stageConversion,
  wonLostSeries,
} from '../src/features/dashboards/commercial.ts'
import { comparisonWindow, computeDelta, monthKeyPeriod } from '../src/features/dashboards/overview.ts'
import { STALLED_DEFAULT, daysStalled, rowInNegRecorte, serializeNegRecorte, parseNegRecorte } from '../src/features/pipeline/recortes.ts'
import { differenceInDays, parseISO } from 'date-fns'

let ok = 0
let falhas = 0
const caso = (nome, esperado, obtido) => {
  const e = JSON.stringify(esperado)
  const o = JSON.stringify(obtido)
  if (e === o) {
    console.log(`PASS  ${nome}`)
    ok++
  } else {
    console.log(`FAIL  ${nome}\n        esperado=${e}\n        obtido=  ${o}`)
    falhas++
  }
}

const STAGES = ['lead_received', 'qualified', 'proposal_sent', 'negotiating', 'closing']
const hoje = new Date(2026, 11, 10, 15, 0)

/* ── Janela de comparação ───────────────────────────────────────────── */

caso('J1  30 dias atrás é o mesmo instante, 30 dias antes',
  new Date(2026, 10, 10, 15, 0).toISOString(), funnelCompareInstant(hoje).toISOString())

/* ── Cobertura do histórico ─────────────────────────────────────────── */

const D = new Date(2026, 10, 10, 15, 0)
caso('H1  nenhum evento observado: não cobre', false, historyCovers(null, D))
caso('H2  primeiro evento observado depois de D: não cobre', false, historyCovers('2026-11-20T10:00:00Z', D))
caso('H3  primeiro evento observado antes de D: cobre', true, historyCovers('2026-11-01T10:00:00Z', D))
caso('H4  sem cobertura, o estado em D é null ("sem base")', null,
  funnelStateAt({ at: D, firstObservedAt: null, activeNow: [{ id: 'a', estimated_value: 1, expected_close_date: null }], moved: [], snapshots: [] }))

/* ── A trajetória dos casos 4.1 e 4.2 de funnel-stage-history.sql ──────
   n1  lead(jan) -> qualified(fev) -> proposal(mar) -> won(abr)
   n2  lead(jan) -> qualified(fev) -> lost(mar)
   n3  lead(jan)                          (parada, previsão vencida em fev)
   n4  qualified(jan) -> negotiating(mai) (entrou pulando lead)
   n5  lead(jun)                          (depois da data D = 2026-04-15)
   O SQL grava as linhas à mão sem `previous_*`; aqui também. */
const TRAJ = [
  ['n1', 'lead_received', 'active', 100000, null, '2026-01-10'],
  ['n1', 'qualified', 'active', 100000, null, '2026-02-10'],
  ['n1', 'proposal_sent', 'active', 120000, null, '2026-03-10'],
  ['n1', 'proposal_sent', 'won', 120000, null, '2026-04-10'],
  ['n2', 'lead_received', 'active', 50000, null, '2026-01-11'],
  ['n2', 'qualified', 'active', 50000, null, '2026-02-11'],
  ['n2', 'qualified', 'lost', 50000, null, '2026-03-11'],
  ['n3', 'lead_received', 'active', 80000, '2026-02-01', '2026-01-12'],
  ['n4', 'qualified', 'active', 200000, null, '2026-01-13'],
  ['n4', 'negotiating', 'active', 200000, null, '2026-05-13'],
  ['n5', 'lead_received', 'active', 70000, null, '2026-06-01'],
].map(([id, stage, status, value, close, at]) => ({
  negotiation_id: id,
  changed_at: new Date(`${at}T12:00:00-03:00`).toISOString(),
  funnel_stage: stage,
  status,
  previous_funnel_stage: null,
  previous_status: null,
  estimated_value: value,
  expected_close_date: close,
}))

const D41 = new Date('2026-04-15T23:59:59-03:00')
/* Hoje: n3, n4 e n5 ativas, com o estado da última linha de cada. */
const activeNow41 = [
  { id: 'n3', estimated_value: 80000, expected_close_date: '2026-02-01' },
  { id: 'n4', estimated_value: 200000, expected_close_date: null },
  { id: 'n5', estimated_value: 70000, expected_close_date: null },
]
const moved41 = movedSince(TRAJ, D41)
caso('F1  quem mudou depois de D', ['n4', 'n5'], [...moved41].sort())
caso('F2  estado em D = caso 4.1 (2 | 280000 | 140000 | 1)',
  { active: 2, value: 280000, ticket: 140000, atRisk: 1 },
  funnelStateAt({ at: D41, firstObservedAt: '2026-01-01T00:00:00Z', activeNow: activeNow41, moved: moved41, snapshots: TRAJ.filter((r) => moved41.includes(r.negotiation_id)) }))

const snaps = [
  { negotiation_id: 'n2', changed_at: '2026-03-05T15:00:00Z', status: 'active', estimated_value: 300000, expected_close_date: '2026-04-30' },
  { negotiation_id: 'n2', changed_at: '2026-04-10T15:00:00Z', status: 'active', estimated_value: 180000, expected_close_date: '2026-04-30' },
]
caso('F3  revisão de valor DEPOIS de D não reescreve D',
  { active: 1, value: 300000, ticket: 300000, atRisk: 0 },
  funnelStateAt({
    at: new Date('2026-04-01T00:00:00Z'),
    firstObservedAt: '2026-01-01T00:00:00Z',
    activeNow: [{ id: 'n2', estimated_value: 180000, expected_close_date: '2026-04-30' }],
    moved: ['n2'],
    snapshots: snaps.filter((r) => r.negotiation_id === 'n2'),
  }))

caso('F4  em risco usa a leitura UTC do quadro: a previsão de hoje já conta',
  1, funnelStateOf([{ id: 'x', estimated_value: 0, expected_close_date: '2026-12-10' }], hoje).atRisk)
caso('F5  a previsão de amanhã ainda não venceu às 15h',
  0, funnelStateOf([{ id: 'x', estimated_value: 0, expected_close_date: '2026-12-11' }], hoje).atRisk)
caso('F6  funil vazio: ticket 0, sem dividir por zero',
  { active: 0, value: 0, ticket: 0, atRisk: 0 }, funnelStateOf([], hoje))
caso('F7  ticket divide só pelas que têm valor (sem valor não é zero)',
  { active: 3, value: 300000, ticket: 150000, atRisk: 0 },
  funnelStateOf([
    { id: 'a', estimated_value: 100000, expected_close_date: null },
    { id: 'b', estimated_value: 200000, expected_close_date: null },
    { id: 'c', estimated_value: null, expected_close_date: null },
  ], hoje))

/* ── Delta ──────────────────────────────────────────────────────────── */

caso('D1  sem base vira "none"', 'none', deltaOrNoBase(10, null).direction)
caso('D2  em risco subindo é pior', { direction: 'up', good: false, text: '2' },
  deltaOrNoBase(5, 3, { kind: 'abs', goodWhen: 'down' }))
caso('D3  dias: "6 dias", caindo é melhor', { direction: 'down', good: true, text: '6 dias' },
  computeDelta(41, 47, { kind: 'days', goodWhen: 'down' }))
caso('D4  dias: singular', '1 dia', computeDelta(5, 4, { kind: 'days' }).text)

/* ── Conversão etapa → etapa (caso 4.2) ────────────────────────────── */

/* Caso 4.2: alcances n1 = além da última (ganhou), n2 = 2, n3 = 1, n4 = 4,
   n5 = 1. O SQL arredonda a uma casa (66,7); aqui é inteiro. */
const conv = stageConversion(TRAJ, STAGES, 1)
caso('C1  % como o caso 4.2 (60 | 67 | 100 | 50)', [60, 67, 100, 50], conv.map((c) => c.percent))
caso('C2  denominadores 5 | 3 | 2 | 2', [5, 3, 2, 2], conv.map((c) => c.reached))
caso('C3  amostra < 5 vira null ("amostra pequena")', [60, null, null, null],
  stageConversion(TRAJ, STAGES).map((c) => c.percent))

const ev = (id, stage, status = 'active', prevStage = null, prevStatus = null) => ({
  negotiation_id: id, changed_at: '2026-06-01T12:00:00Z', funnel_stage: stage, status,
  previous_funnel_stage: prevStage, previous_status: prevStatus,
})
caso('C4  a etapa de antes da janela (previous) conta como alcançada',
  { reached: [1, 1, 1, 1], advanced: [1, 1, 1, 0] },
  (() => { const c = stageConversion([ev('z', 'qualified', 'active', 'negotiating', 'active')], STAGES, 1); return { reached: c.map((x) => x.reached), advanced: c.map((x) => x.advanced) } })())
caso('C5  ganha antes da janela (previous_status won) conta como ganha',
  [100, 100, 100, 100], stageConversion([ev('w', 'closing', 'active', 'closing', 'won')], STAGES, 1).map((c) => c.percent))
caso('C6  histórico vazio: tudo amostra pequena', [null, null, null, null],
  stageConversion([], STAGES).map((c) => c.percent))
caso('C7  uma negociação conta uma vez, por mais linhas que tenha',
  [1, 1, 1, 1], stageConversion([ev('m', 'closing'), ev('m', 'closing'), ev('m', 'closing')], STAGES, 1).map((c) => c.reached))

/* ── Paradas ────────────────────────────────────────────────────────── */

caso('P1  mais dias primeiro, empate pelo maior valor', ['b', 'c', 'a'],
  sortStalled([
    { daysStalled: 41, negotiation: { id: 'a', estimated_value: 62000 } },
    { daysStalled: 103, negotiation: { id: 'b', estimated_value: 470000 } },
    { daysStalled: 103, negotiation: { id: 'c', estimated_value: null } },
  ]).map((r) => r.negotiation.id))

/* ── Resultado do mês ───────────────────────────────────────────────── */

const neg = (status, closed_at, value, funnel_entry_date = '2026-10-01') => ({
  status, closed_at, estimated_value: value, funnel_entry_date,
})
const negs = [
  neg('won', '2026-12-05', 85000, '2026-10-25'),
  neg('lost', '2026-12-08', 48000),
  neg('won', '2026-11-03', 70000, '2026-09-20'),
  neg('lost', '2026-11-09', 94000),
  neg('lost', '2026-11-25', 1000),
  neg('won', '2026-11-28', 1, null),
  neg('active', null, 5000),
]
caso('R1  dezembro até 10/12',
  { won: { count: 1, value: 85000 }, lost: { count: 1, value: 48000 }, conversion: 50, closeDays: 41 },
  resultBetween(negs, { from: '2026-12-01', to: '2026-12-10' }))
caso('R2  novembro de 1 a 10 (o mesmo período)',
  { won: { count: 1, value: 70000 }, lost: { count: 1, value: 94000 }, conversion: 50, closeDays: 44 },
  resultBetween(negs, { from: '2026-11-01', to: '2026-11-10' }))
caso('R3  ganha sem data de entrada fica fora do tempo médio, não da contagem',
  { count: 2, closeDays: 44 },
  (() => { const r = resultBetween(negs, { from: '2026-11-01', to: '2026-11-30' }); return { count: r.won.count, closeDays: r.closeDays } })())
caso('R4  nada fechou: conversão e tempo são null, não zero',
  { conversion: null, closeDays: null }, (() => { const r = resultBetween(negs, { from: '2026-01-01', to: '2026-01-31' }); return { conversion: r.conversion, closeDays: r.closeDays } })())

const serie = wonLostSeries(negs, { year: 2026, month: 11 }, hoje)
caso('S1  seis meses, de jul a dez*', ['jul', 'ago', 'set', 'out', 'nov', 'dez*'], serie.map((p) => p.short))
caso('S2  valores de nov e dez', [{ won: 70001, lost: 95000 }, { won: 85000, lost: 48000 }],
  serie.slice(4).map((p) => ({ won: p.won, lost: p.lost })))
caso('S3  rótulo do mês em andamento', 'Dezembro 2026 (até 10/12)', serie[5].full)


/* ── Resultado de um recorte do PeriodPicker ─────────────────────────── */

const d7 = comparisonWindow({ k: 'd7' }, hoje)
caso('R5  Últimos 7 dias: 04/12–10/12 contra 27/11–03/12',
  [{ won: { count: 1, value: 85000 }, lost: { count: 1, value: 48000 } }, { won: { count: 1, value: 1 }, lost: { count: 0, value: 0 } }],
  [d7.current, d7.previous].map((range) => { const r = resultBetween(negs, range); return { won: r.won, lost: r.lost } }))
caso('R6  título e referência do bloco B', ['últimos 7 dias', 'vs. os 7 dias anteriores', 'dezembro/2026', 'vs nov'],
  [d7.periodName, d7.reference, comparisonWindow({ k: 'month', y: 2026, m: 12 }, hoje).periodName, comparisonWindow({ k: 'month', y: 2026, m: 12 }, hoje).reference])
const nov = comparisonWindow({ k: 'custom', from: '2026-11-01', to: '2026-11-15' }, hoje)
caso('R7  Personalizado: o gráfico termina no mês do fim do recorte', ['jun', 'nov'],
  (() => { const s = wonLostSeries(negs, nov.period, hoje); return [s[0].short, s[5].short] })())


/* ── O número clicado = o total da janela ──────────────────────────────
   Cada número do painel abre um recorte de negociações (pipeline/recortes.ts).
   Aqui a conta do painel e a regra do recorte rodam sobre o MESMO funil, e o
   que a janela soma tem que ser o que o cartão mostra. */

const HOJE_ISO = '2026-12-10'
const comp = (o) => ({ funnel_stage: 'qualified', updated_at: '2026-12-09T12:00:00Z', created_at: '2026-09-01T12:00:00Z', commercial_owner_id: null, expected_close_date: null, ...o })
const funilT = [
  ...negs.map((n) => comp(n)),
  /* Ganha com fechamento FUTURO no mês corrente: fica fora do número (que vai
     até hoje) e tem que ficar fora da janela também. */
  comp({ status: 'won', closed_at: '2026-12-20', estimated_value: 9000, funnel_entry_date: '2026-11-01' }),
  comp({ status: 'active', funnel_stage: 'proposal_sent', estimated_value: 30000, expected_close_date: '2026-12-10', updated_at: '2026-10-01T12:00:00Z' }),
  comp({ status: 'active', funnel_stage: 'proposal_sent', estimated_value: 20000, expected_close_date: '2026-12-11', updated_at: '2026-11-09T14:00:00Z' }),
  comp({ status: 'active', funnel_stage: 'closing', estimated_value: null, expected_close_date: '2026-11-30', updated_at: '2026-11-10T16:00:00Z' }),
]
const cut = (kind, extra = {}) => parseNegRecorte(serializeNegRecorte({ kind, period: { k: 'all' }, stage: null, stalledDays: STALLED_DEFAULT, ownerId: null, ...extra }))
const janela = (def) => funilT.filter((row) => rowInNegRecorte(row, def, HOJE_ISO, hoje))
const soma = (rows) => rows.reduce((t, r) => t + (r.estimated_value ?? 0), 0)

const ativasT = funilT.filter((n) => n.status === 'active')
const estado = funnelStateOf(ativasT.map((n) => ({ id: String(n.estimated_value), estimated_value: n.estimated_value, expected_close_date: n.expected_close_date })), hoje)
caso('T1  Negociações ativas = quantidade da janela ativas', estado.active, janela(cut('ativas')).length)
caso('T2  Valor em negociação = total da janela ativas', estado.value, soma(janela(cut('ativas'))))
caso('T3  Ticket médio = total ÷ quantidade COM VALOR da janela ativas', estado.ticket, soma(janela(cut('ativas'))) / janela(cut('ativas')).filter((r) => r.estimated_value != null).length)
caso('T4  Em risco (régua UTC) = quantidade da janela risco', [estado.atRisk, 2], [janela(cut('risco')).length, estado.atRisk])
const etapas = ['proposal_sent', 'closing', 'qualified']
caso('T5  cada etapa do funil = a janela da etapa',
  etapas.map((st) => ativasT.filter((n) => n.funnel_stage === st).length),
  etapas.map((st) => janela(cut('etapa', { stage: st })).length))
/* A conta de `velocityMetrics` (list.ts), repetida aqui de propósito: é ela
   que o painel e a Visão Geral contam. */
const paradasPainel = ativasT.filter((n) => differenceInDays(hoje, parseISO(n.updated_at)) > 30)
caso('T6  paradas +30 dias = a janela paradas.30', paradasPainel.length, janela(cut('paradas', { stalledDays: 30 })).length)
const limites = ['2026-11-10T17:59:59Z', '2026-11-10T18:00:00Z', '2026-11-09T18:00:01Z', '2026-11-09T17:59:59Z', '2026-11-09T18:00:00Z']
caso('T7  limite de dias: a régua do recorte = differenceInDays do painel',
  limites.map((u) => differenceInDays(hoje, parseISO(u))),
  limites.map((u) => daysStalled({ updated_at: u, created_at: u }, hoje)))

for (const [nome, periodo] of [['mês em andamento', { k: 'month', y: 2026, m: 12 }], ['mês fechado', { k: 'month', y: 2026, m: 11 }], ['últimos 7 dias', { k: 'd7' }]]) {
  const w = comparisonWindow(periodo, hoje)
  const r = resultBetween(funilT, w.current)
  const p = resultRecortePeriod(w)
  const ganhas = janela(cut('ganhas', { period: p }))
  const perdidas = janela(cut('perdidas', { period: p }))
  const fechadas = janela(cut('fechadas', { period: p }))
  caso(`T8  ${nome}: Ganhas = janela (quantidade e valor)`, [r.won.count, r.won.value], [ganhas.length, soma(ganhas)])
  caso(`T9  ${nome}: Perdidas = janela`, [r.lost.count, r.lost.value], [perdidas.length, soma(perdidas)])
  caso(`T10 ${nome}: Conversão = ganhas ÷ janela fechadas`, r.conversion, fechadas.length ? Math.round((fechadas.filter((n) => n.status === 'won').length / fechadas.length) * 100) : null)
}
caso('T11 mês em andamento abre até hoje (a ganha do dia 20 fica fora)', { k: 'custom', from: '2026-12-01', to: '2026-12-10' }, resultRecortePeriod(comparisonWindow({ k: 'month', y: 2026, m: 12 }, hoje)))
caso('T12 mês fechado abre o token do mês', 'negociacoes.ganhas.2026-11', serializeNegRecorte({ kind: 'ganhas', period: resultRecortePeriod(comparisonWindow({ k: 'month', y: 2026, m: 11 }, hoje)), stage: null, stalledDays: STALLED_DEFAULT, ownerId: null }))

const serieT = wonLostSeries(funilT, { year: 2026, month: 11 }, hoje)
caso('T13 cada barra de Ganho x perdido = a janela do mês',
  serieT.map((pt) => [pt.won, pt.lost]),
  serieT.map((pt) => [soma(janela(cut('ganhas', { period: monthKeyPeriod(pt.key) }))), soma(janela(cut('perdidas', { period: monthKeyPeriod(pt.key) })))]))

/* Visão Geral: a Conversão do mês é a do Comercial — `resultBetween` sobre
   `current` (até hoje no mês em andamento) — e abre
   `fechadas.<resultRecortePeriod>`. */
const wGeral = comparisonWindow({ k: 'month', y: 2026, m: 12 }, hoje)
const pGeral = resultRecortePeriod(wGeral)
const fechadasGeral = janela(cut('fechadas', { period: pGeral }))
const rGeral = resultBetween(funilT, wGeral.current)
caso('T14 Visão Geral: Conversão = ganhas ÷ janela fechadas até hoje (a do Comercial)',
  [rGeral.won.count + rGeral.lost.count, rGeral.conversion],
  [fechadasGeral.length, Math.round((fechadasGeral.filter((n) => n.status === 'won').length / fechadasGeral.length) * 100)])

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas) process.exit(1)
