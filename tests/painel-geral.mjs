/*
  AS CONTAS NOVAS DA VISÃO GERAL (prototypes/paineis.html, tela #geral).

  COMO RODAR
    npm run test:painel-geral

  POR QUE ESTE ARQUIVO EXISTE
    O redesenho trouxe três coisas que o painel antigo não tinha e que erram
    em silêncio: a JANELA DE COMPARAÇÃO (mês corrente contra o mesmo período do
    mês anterior; os outros recortes do PeriodPicker contra o período anterior
    de mesmo tamanho — decisões do usuário), o DELTA (incluindo os casos que o
    protótipo não cobre: anterior zero e anterior negativo) e o EIXO R$
    abreviado do fluxo de caixa. Um erro em qualquer um deles mostra uma seta
    verde onde devia haver vermelha, sem nada quebrar.

    O módulo é importado de verdade: os imports com alias dele são `import
    type`, que o Node apaga.
*/

import {
  axisTicks,
  cashFlowMonths,
  cashFlowSeries,
  closedContractsBetween,
  comparisonWindow,
  resultTitle,
  sixMonthsCaption,
  computeDelta,
  conversionBetween,
  percentShares,
  formatBRL,
  formatBRLShort,
  groupByPaymentMonth,
  isPaidBetween,
  monthBounds,
  monthKey,
  monthOptions,
  paidBetween,
  weekdayShort,
} from '../src/features/dashboards/overview.ts'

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

console.log('\nJanela de comparação\n')
const hoje = new Date(2026, 11, 10, 15, 0)
const dez = comparisonWindow({ year: 2026, month: 11 }, hoje)
caso('J1  mês corrente: 1 a hoje', { from: '2026-12-01', to: '2026-12-10' }, dez.current)
caso('J2  anterior: mesmo período de novembro', { from: '2026-11-01', to: '2026-11-10' }, dez.previous)
caso('J3  rótulos', ['10/12', 'novembro', 'nov', 'Dezembro 2026', true], [dez.cutoffLabel, dez.previousMonthName, dez.previousMonthShort, dez.periodLabel, dez.inProgress])
const nov = comparisonWindow({ year: 2026, month: 10 }, hoje)
caso('J4  mês passado: inteiro contra inteiro', [{ from: '2026-11-01', to: '2026-11-30' }, { from: '2026-10-01', to: '2026-10-31' }, null, false], [nov.current, nov.previous, nov.cutoffLabel, nov.inProgress])
const mar = comparisonWindow({ year: 2026, month: 2 }, new Date(2026, 2, 31, 9))
caso('J5  31/03 compara com fevereiro até o dia 28', { from: '2026-02-01', to: '2026-02-28' }, mar.previous)
const jan = comparisonWindow({ year: 2027, month: 0 }, new Date(2027, 0, 5))
caso('J6  janeiro compara com dezembro do ano anterior', [{ from: '2026-12-01', to: '2026-12-05' }, 'dezembro'], [jan.previous, jan.previousMonthName])
caso('J7  monthBounds de fevereiro bissexto', { from: '2028-02-01', to: '2028-02-29' }, monthBounds({ year: 2028, month: 1 }))

console.log('\nJanela de comparação: o PeriodPicker\n')
const P = (o) => comparisonWindow(o, hoje)
const esteMes = P({ k: 'month', y: 2026, m: 12 })
caso('K1  Este mês (Period) = o mês corrente de sempre', [dez.current, dez.previous, dez.cutoffLabel, 'month'], [esteMes.current, esteMes.previous, esteMes.cutoffLabel, esteMes.kind])
caso('K2  mês em andamento: microcopy', ['vs nov', 'vs mesmo período de novembro', 'comparado ao mesmo período de novembro'], [esteMes.reference, esteMes.comparedTo, esteMes.comparedLong])
const mesAnt = P({ k: 'month', y: 2026, m: 11 })
caso('K3  Mês anterior: novembro inteiro contra outubro inteiro', [{ from: '2026-11-01', to: '2026-11-30' }, { from: '2026-10-01', to: '2026-10-31' }, false, 'vs outubro inteiro'], [mesAnt.current, mesAnt.previous, mesAnt.inProgress, mesAnt.comparedTo])
const d7 = P({ k: 'd7' })
caso('K4  Últimos 7 dias contra os 7 anteriores', [{ from: '2026-12-04', to: '2026-12-10' }, { from: '2026-11-27', to: '2026-12-03' }, 7], [d7.current, d7.previous, d7.days])
caso('K5  Últimos 7 dias: microcopy e rótulos', ['vs. os 7 dias anteriores', 'comparado aos 7 dias anteriores', 'Últimos 7 dias', 'últimos 7 dias', '04/12 a 10/12', 'span', true], [d7.reference, d7.comparedLong, d7.periodLabel, d7.periodName, d7.rangeLabel, d7.kind, d7.inProgress])
const custom = P({ k: 'custom', from: '2026-12-04', to: '2026-12-10' })
caso('K6  Personalizado 04/12–10/12 contra 27/11–03/12', [{ from: '2026-11-27', to: '2026-12-03' }, '04/12 – 10/12'], [custom.previous, custom.periodLabel])
const hj = P({ k: 'hoje' })
caso('K7  Hoje contra ontem', [{ from: '2026-12-10', to: '2026-12-10' }, { from: '2026-12-09', to: '2026-12-09' }, 'vs. o dia anterior'], [hj.current, hj.previous, hj.reference])
const ont = P({ k: 'ontem' })
caso('K8  Ontem é fechado: a fotografia é a do dia', [false, { from: '2026-12-08', to: '2026-12-08' }], [ont.inProgress, ont.previous])
const d30 = P({ k: 'd30' })
caso('K9  Últimos 30 dias atravessa o mês', [{ from: '2026-11-11', to: '2026-12-10' }, { from: '2026-10-12', to: '2026-11-10' }], [d30.current, d30.previous])
const futuro = P({ k: 'custom', from: '2026-12-04', to: '2026-12-20' })
caso('K10 Personalizado até depois de hoje é cortado em hoje', [{ from: '2026-12-04', to: '2026-12-10' }, { from: '2026-11-27', to: '2026-12-03' }, true], [futuro.current, futuro.previous, futuro.inProgress])
const nov15 = P({ k: 'custom', from: '2026-10-20', to: '2026-11-05' })
caso('K11 o mês dos gráficos é o do fim do recorte', [{ year: 2026, month: 10 }, 17, { from: '2026-10-03', to: '2026-10-19' }], [nov15.period, nov15.days, nov15.previous])
caso('K12 Personalizado sem data cai no mês corrente', ['month', dez.current], (() => { const w = P({ k: 'custom', from: null, to: null }); return [w.kind, w.current] })())
caso('K13 recorte de mês: a lista é do mês inteiro', [{ from: '2026-12-01', to: '2026-12-31' }, { from: '2026-11-01', to: '2026-11-30' }], [esteMes.currentFull, esteMes.previousFull])
const virada = comparisonWindow({ k: 'd7' }, new Date(2027, 0, 3, 9))
caso('K14 Últimos 7 dias na virada do ano', [{ from: '2026-12-28', to: '2027-01-03' }, { from: '2026-12-21', to: '2026-12-27' }], [virada.current, virada.previous])

console.log('\nRecebido e Pago pela data de pagamento (decisão de 2026-12-11)\n')
const parcelas = [
  { status: 'paid', value: 100, due_date: '2026-11-05', payment_date: '2026-11-04' },
  { status: 'paid', value: 200, due_date: '2026-11-08', payment_date: '2026-11-20' },
  { status: 'paid', value: 9500, due_date: '2026-12-18', payment_date: '2026-11-03' },
  { status: 'paid', value: 50, due_date: '2026-11-09', payment_date: null },
  { status: 'pending', value: 999, due_date: '2026-11-02', payment_date: null },
  { status: 'paid', value: 30, due_date: '2026-10-20', payment_date: '2026-12-02' },
]
const novInteiro = { from: '2026-11-01', to: '2026-11-30' }
const dezInteiro = { from: '2026-12-01', to: '2026-12-31' }
caso('P1  vence em dezembro, paga em novembro: conta em NOVEMBRO', [true, false], [isPaidBetween(parcelas[2], novInteiro), isPaidBetween(parcelas[2], dezInteiro)])
caso('P2  novembro inteiro: só as pagas com pagamento em novembro', 9800, paidBetween(parcelas, novInteiro))
caso('P3  dezembro: a vencida em outubro paga em dezembro entra; a de dezembro paga antes, não', 30, paidBetween(parcelas, dezInteiro))
caso('P4  mês em andamento: base de 1 ao mesmo dia', 9600, paidBetween(parcelas, { from: '2026-11-01', to: '2026-11-10' }))
caso('P5  paga SEM data (importada) não entra em período nenhum', [false, false], [isPaidBetween(parcelas[3], novInteiro), isPaidBetween(parcelas[3], { from: '2000-01-01', to: '2099-12-31' })])
caso('P6  não paga com data não entra', false, isPaidBetween({ status: 'forecast', payment_date: '2026-11-10' }, novInteiro))

console.log('\nComercial\n')
const contratos = [
  { status: 'approved', signature_date: '2026-11-01', total_value: 10 },
  { status: 'approved', signature_date: '2026-11-10', total_value: 20 },
  { status: 'approved', signature_date: '2026-11-11', total_value: 40 },
  { status: 'negotiating', signature_date: '2026-11-03', total_value: 80 },
  { status: 'approved', signature_date: null, total_value: 160 },
  { status: 'in_progress', signature_date: '2026-11-05', total_value: 320 },
  { status: 'terminated', signature_date: '2026-11-06', total_value: 640 },
]
caso('C1  assinado no intervalo (fora negociação e rescindido), bordas incluídas', { count: 3, value: 350 }, closedContractsBetween(contratos, { from: '2026-11-01', to: '2026-11-10' }))
const negs = [
  { status: 'won', closed_at: '2026-11-02' },
  { status: 'lost', closed_at: '2026-11-03' },
  { status: 'lost', closed_at: '2026-11-04' },
  { status: 'won', closed_at: '2026-11-20' },
  { status: 'active', closed_at: null },
]
caso('C2  conversão = ganhas ÷ (ganhas + perdidas)', (1 / 3) * 100, conversionBetween(negs, { from: '2026-11-01', to: '2026-11-10' }))
caso('S1  % por etapa fecha 100 pelo maior resto', [[34, 33, 33], [0, 0, 0], [50, 0, 50], [17, 50, 33], [100, 0, 0]],
  [[1, 1, 1], [0, 0, 0], [1, 0, 1], [1, 3, 2], [7, 0, 0]].map((v) => percentShares(v)))
caso('C3  nada fechou: null (a tela escreve "—")', null, conversionBetween(negs, { from: '2026-10-01', to: '2026-10-31' }))

console.log('\nDelta\n')
caso('D1  +20% (protótipo: 38.400 vs 31.900)', { direction: 'up', good: true, text: '20%' }, computeDelta(38400, 31900))
caso('D2  pago caindo é bom', { direction: 'down', good: true, text: '14%' }, computeDelta(21150, 24600, { goodWhen: 'down' }))
caso('D3  igual', 'flat', computeDelta(1, 1, { kind: 'abs' }).direction)
caso('D4  anterior zero e atual não: sem base, nunca "igual"', 'none', computeDelta(5000, 0).direction)
caso('D5  zero contra zero: igual', 'flat', computeDelta(0, 0).direction)
caso('D6  de −10 mil para +5 mil é subir', { direction: 'up', good: true, text: '150%' }, computeDelta(5000, -10000))
caso('D7  pontos percentuais', { direction: 'up', good: true, text: '17 p.p.' }, computeDelta(50, 33.3, { kind: 'pp' }))
caso('D8  absoluto', { direction: 'down', good: false, text: '2' }, computeDelta(1, 3, { kind: 'abs' }))

console.log('\nFormatação e eixo\n')
caso('F1  R$ abreviado como o protótipo', ['R$ 84,2 mil', 'R$ 872 mil', 'R$ 1,3 mi', 'R$ 85 mil', 'R$ 0', 'R$ 950'], [84200, 872000, 1302000, 85000, 0, 950].map(formatBRLShort))
caso('F2  R$ inteiro', ['R$ 38.400', '−R$ 1.200'], [formatBRL(38400), formatBRL(-1200)])
caso('F3  eixo do protótipo (máx. 101.300)', [0, 50000, 100000, 150000], axisTicks(101300))
caso('F4  eixo sem dado nenhum não quebra', [0, 1], axisTicks(0))

console.log('\nFluxo de caixa\n')
const meses = cashFlowMonths({ year: 2026, month: 11 })
caso('S1  seis meses terminando no selecionado', ['2026-6', '2026-11'], [meses[0], meses[5]].map((m) => `${m.year}-${m.month}`))
const serie = cashFlowSeries(meses.map((period) => ({ period, received: 1, paid: 1 })), hoje)
caso('S2  rótulos do eixo', ['jul', 'ago', 'set', 'out', 'nov', 'dez*'], serie.map((p) => p.short))
caso('S3  mês em andamento no tooltip', 'Dezembro 2026 (até 10/12)', serie[5].full)
caso('S4  seletor: 12 meses, do atual para trás', [12, 'Dezembro 2026', 'Janeiro 2026'], (() => { const o = monthOptions(hoje); return [o.length, o[0].label, o[11].label] })())
caso('S5  chave do mês', ['2026-12', '2027-01'], [monthKey({ year: 2026, month: 11 }), monthKey({ year: 2027, month: 0 })])
caso('S6  seis meses de uma lista só, pelo mês do PAGAMENTO', [['2026-11', 3], ['2026-12', 1]], (() => { const g = groupByPaymentMonth(parcelas); return [...g.entries()].map(([k, v]) => [k, v.length]) })())
caso('S7  barra de novembro = soma das pagas em novembro, mesmo vencendo em dezembro', 9800, paidBetween(groupByPaymentMonth(parcelas).get('2026-11'), novInteiro))

caso('T1  título do resultado', ['Resultado de dezembro/2026', 'Resultado de hoje', 'Resultado dos últimos 7 dias', 'Resultado de 04/12 a 10/12'], [
  resultTitle({ k: 'month', y: 2026, m: 12 }, P({ k: 'month', y: 2026, m: 12 })),
  resultTitle({ k: 'hoje' }, P({ k: 'hoje' })),
  resultTitle({ k: 'd7' }, P({ k: 'd7' })),
  resultTitle({ k: 'custom', from: '2026-12-04', to: '2026-12-10' }, P({ k: 'custom', from: '2026-12-04', to: '2026-12-10' })),
])
caso('T2  legenda dos 6 meses', ['Últimos 6 meses', '6 meses até novembro', '6 meses até novembro/2025'], [
  sixMonthsCaption({ year: 2026, month: 11 }, hoje),
  sixMonthsCaption({ year: 2026, month: 10 }, hoje),
  sixMonthsCaption({ year: 2025, month: 10 }, hoje),
])

caso('W1  dia da semana curto, com acento', ['sáb', 'qua', 'dom'], [12, 16, 13].map((d) => weekdayShort(new Date(2026, 11, d))))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
