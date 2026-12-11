/*
  OS RECORTES FINANCEIROS DA JANELA DE DETALHE — src/features/financial/recortes.ts

  COMO RODAR
    npm run test:janelas-recortes

  POR QUE ESTE ARQUIVO EXISTE
    "Recebido" e "Pago" contam pela DATA DE PAGAMENTO; os demais, pelo
    vencimento (prototypes/janelas.html). O id do recorte viaja na URL, os
    textos são os do protótipo, e o link "Ver na tela de …" tem que levar o
    filtro EQUIVALENTE — senão a tela de destino mostra outro número.
*/

import {
  daysBetween,
  parseRecorte,
  recorteScreen,
  recorteSubtitle,
  recorteTitle,
  recorteVisibleRange,
  rowInRecorte,
  serializeRecorte,
} from '../src/features/financial/recortes.ts'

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

const TODAY = '2026-12-10'
console.log('\nRecortes financeiros\n')
const rec = parseRecorte('recebido.2026-12')
caso('R1  recebido conta por pagamento', ['receber', 'paid', 'payment'], [rec.side, rec.status, rec.dateBy])
caso('R2  previsto conta por vencimento', 'due', parseRecorte('previsto.2026-12').dateBy)
caso('R3  atraso sem período = todo', { k: 'all' }, parseRecorte('atraso').period)
caso('R4  pago é contas a pagar, por pagamento', ['pagar', 'paid', 'payment'], (({ side, status, dateBy }) => [side, status, dateBy])(parseRecorte('pago.2026-12')))
caso('R5  intervalo personalizado', { k: 'custom', from: '2026-12-01', to: '2026-12-10' }, parseRecorte('recebido.2026-12-01_2026-12-10').period)
caso('R6  intervalo invertido é endireitado', { k: 'custom', from: '2026-12-01', to: '2026-12-10' }, parseRecorte('recebido.2026-12-10_2026-12-01').period)
caso('R7  inválidos', [null, null, null, null], [parseRecorte('xyz.2026-12'), parseRecorte('recebido.2026-13'), parseRecorte('proj.recebido'), parseRecorte('recebido.a.b')])
caso('R8  por projeto', { side: 'receber', status: 'overdue', dateBy: 'due', period: { k: 'all' }, projectId: 'p1' }, parseRecorte('proj.atraso.p1'))
caso('R9  ida e volta', ['recebido.2026-12', 'atraso', 'proj.previsto.p1', 'pagar-previsto.2026-11-01_2026-11-15'], ['recebido.2026-12', 'atraso', 'proj.previsto.p1', 'pagar-previsto.2026-11-01_2026-11-15'].map((id) => serializeRecorte(parseRecorte(id), TODAY)))

console.log('\nTextos do recorte (os do protótipo)\n')
caso('T1  título e migalha do recebido', { title: 'Recebido em dezembro', crumb: 'Recebido em dezembro' }, recorteTitle(rec))
caso('T2  previsto', { title: 'Previsto para dezembro', crumb: 'Previsto em dezembro' }, recorteTitle(parseRecorte('previsto.2026-12')))
caso('T3  atraso', { title: 'Contas em atraso', crumb: 'Em atraso' }, recorteTitle(parseRecorte('atraso')))
caso('T4  pago', 'Pago em dezembro', recorteTitle(parseRecorte('pago.2026-12')).title)
caso('T5  projeto', { title: 'Em atraso · Cobertura', crumb: 'Em atraso' }, recorteTitle(parseRecorte('proj.atraso.p1'), 'Cobertura'))
caso('T6  subtítulo do recebido no mês corrente vai até hoje', '01/12 – 10/12/2026 · por data de recebimento', recorteSubtitle(rec, TODAY))
caso('T7  subtítulo do previsto começa hoje', '10/12 – 31/12/2026 · por vencimento', recorteSubtitle(parseRecorte('previsto.2026-12'), TODAY))
caso('T8  atraso', 'Todo o período · por vencimento', recorteSubtitle(parseRecorte('atraso'), TODAY))
caso('T9  mês fechado escreve o nome', 'Novembro 2026 · por data de recebimento', recorteSubtitle(parseRecorte('recebido.2026-11'), TODAY))
caso('T10 projeto', 'Todo o período · parcelas deste projeto', recorteSubtitle(parseRecorte('proj.recebido.p1'), TODAY))
caso('T11 intervalo visível do pago corrente', { from: '2026-12-01', to: '2026-12-10' }, recorteVisibleRange(parseRecorte('pago.2026-12'), TODAY))

console.log('\n"Ver na tela" leva o filtro equivalente\n')
caso('L1  recebido no mês corrente: padrão de período some, por=pagamento entra', '/AccountsReceivable?status=recebido&por=pagamento', recorteScreen(rec, TODAY).href)
caso('L2  mês anterior viaja como preset, como a tela grava', '/AccountsReceivable?status=recebido&periodo=mes-anterior&por=pagamento', recorteScreen(parseRecorte('recebido.2026-11'), TODAY).href)
caso('L2b mês mais antigo leva o mês', '/AccountsReceivable?status=recebido&mes=2026-10&por=pagamento', recorteScreen(parseRecorte('recebido.2026-10'), TODAY).href)
caso('L3  atraso: todo o período, por vencimento', '/AccountsReceivable?status=atraso&periodo=todo', recorteScreen(parseRecorte('atraso'), TODAY).href)
caso('L4  pago vai para Contas a Pagar', ['Ver na tela de Contas a Pagar', '/AccountsPayable?status=pago&por=pagamento'], (({ label, href }) => [label, href])(recorteScreen(parseRecorte('pago.2026-12'), TODAY)))
caso('L5  projeto leva o projeto', '/AccountsReceivable?status=previsto&projeto=p1&periodo=todo', recorteScreen(parseRecorte('proj.previsto.p1'), TODAY).href)

console.log('\nA regra reaplicada numa linha\n')
const linha = (o) => ({ status: 'forecast', is_overdue: false, due_date: '2026-12-20', payment_date: null, project_id: 'p1', ...o })
caso('L6  paga em dez, vencida em nov: entra no recebido de dez', true, rowInRecorte(linha({ status: 'paid', due_date: '2026-11-25', payment_date: '2026-12-02' }), rec, TODAY))
caso('L7  paga em nov, vencida em dez: NÃO entra no recebido de dez', false, rowInRecorte(linha({ status: 'paid', due_date: '2026-12-05', payment_date: '2026-11-30' }), rec, TODAY))
caso('L8  vencida não entra no previsto', false, rowInRecorte(linha({ is_overdue: true, due_date: '2026-12-01' }), parseRecorte('previsto.2026-12'), TODAY))
caso('L9  atraso ignora período', true, rowInRecorte(linha({ is_overdue: true, due_date: '2025-01-01' }), parseRecorte('atraso'), TODAY))
caso('L10 outro projeto fica fora', false, rowInRecorte(linha({ project_id: 'p2' }), parseRecorte('proj.previsto.p1'), TODAY))
caso('L11 dias entre datas', [9, 0, -2, 31], [daysBetween('2026-12-01', '2026-12-10'), daysBetween('2026-12-10', '2026-12-10'), daysBetween('2026-12-10', '2026-12-08'), daysBetween('2026-11-30', '2026-12-31')])

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
