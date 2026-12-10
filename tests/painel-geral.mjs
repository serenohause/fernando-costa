/*
  AS CONTAS NOVAS DA VISÃO GERAL (prototypes/paineis.html, tela #geral).

  COMO RODAR
    npm run test:painel-geral

  POR QUE ESTE ARQUIVO EXISTE
    O redesenho trouxe três coisas que o painel antigo não tinha e que erram
    em silêncio: a JANELA DE COMPARAÇÃO (mês corrente contra o mesmo período do
    mês anterior — decisão do usuário), o DELTA (incluindo os casos que o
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
  computeDelta,
  conversionBetween,
  formatBRL,
  formatBRLShort,
  monthBounds,
  monthOptions,
  paidUntil,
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

console.log('\nPago até o corte\n')
const parcelas = [
  { status: 'paid', value: 100, due_date: '2026-11-05', payment_date: '2026-11-04' },
  { status: 'paid', value: 200, due_date: '2026-11-08', payment_date: '2026-11-20' },
  { status: 'paid', value: 50, due_date: '2026-11-09', payment_date: null },
  { status: 'paid', value: 70, due_date: '2026-11-25', payment_date: null },
  { status: 'pending', value: 999, due_date: '2026-11-02', payment_date: null },
]
caso('P1  só pago, pela data do pagamento, com vencimento de reserva', 150, paidUntil(parcelas, '2026-11-10'))
caso('P2  corte no fim do mês pega tudo o que foi pago', 420, paidUntil(parcelas, '2026-11-30'))

console.log('\nComercial\n')
const contratos = [
  { status: 'approved', signature_date: '2026-11-01', total_value: 10 },
  { status: 'approved', signature_date: '2026-11-10', total_value: 20 },
  { status: 'approved', signature_date: '2026-11-11', total_value: 40 },
  { status: 'draft', signature_date: '2026-11-03', total_value: 80 },
  { status: 'approved', signature_date: null, total_value: 160 },
]
caso('C1  aprovado com assinatura no intervalo, bordas incluídas', { count: 2, value: 30 }, closedContractsBetween(contratos, { from: '2026-11-01', to: '2026-11-10' }))
const negs = [
  { status: 'won', closed_at: '2026-11-02' },
  { status: 'lost', closed_at: '2026-11-03' },
  { status: 'lost', closed_at: '2026-11-04' },
  { status: 'won', closed_at: '2026-11-20' },
  { status: 'active', closed_at: null },
]
caso('C2  conversão = ganhas ÷ (ganhas + perdidas)', (1 / 3) * 100, conversionBetween(negs, { from: '2026-11-01', to: '2026-11-10' }))
caso('C3  nada fechou: 0', 0, conversionBetween(negs, { from: '2026-10-01', to: '2026-10-31' }))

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

caso('W1  dia da semana curto, com acento', ['sáb', 'qua', 'dom'], [12, 16, 13].map((d) => weekdayShort(new Date(2026, 11, d))))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
