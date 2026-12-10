/*
  OS RECORTES DE STATUS DO FINANCEIRO (Recebíveis e Pagamentos) e a ordem da
  lista de Recebíveis — src/features/financial/status.ts.

  COMO RODAR
    npm run test:financeiro-status

  POR QUE ESTE ARQUIVO EXISTE
    Decisão do usuário em 2026-12-10: "Previsto" é não pago E ainda não
    vencido, disjunto de "Em atraso", e Todos = Em atraso + Previsto + Pago,
    nos chips e nos cartões. Antes a parcela vencida contava nos dois, e o
    erro não derruba nada — só faz os números não fecharem.

    "Vencido" é o `is_overdue` que a view entrega (migration 0046); nada aqui
    olha o relógio.
*/

import {
  compareReceivables,
  countFinancialByStatus,
  filterFinancialByStatus,
  summarizeFinancial,
} from '../src/features/financial/status.ts'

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

const row = (id, status, is_overdue, value) => ({ id, status, is_overdue, value })
const ROWS = [
  row('a', 'forecast', false, 100), // a vencer
  row('b', 'forecast', true, 20), // vencida, não paga
  row('c', 'renegotiated', false, 3), // renegociada a vencer
  row('d', 'renegotiated', true, 4000), // renegociada vencida de novo
  row('e', 'paid', false, 50000), // paga
]
const ids = (rows) => rows.map((r) => r.id)

console.log('\nRecortes\n')
caso('S1  Previsto: não pago e não vencido (renegociada a vencer inclusa)', ['a', 'c'], ids(filterFinancialByStatus(ROWS, 'pending')))
caso('S2  Em atraso: is_overdue', ['b', 'd'], ids(filterFinancialByStatus(ROWS, 'overdue')))
caso('S3  Pago', ['e'], ids(filterFinancialByStatus(ROWS, 'paid')))
caso('S4  Todos', ['a', 'b', 'c', 'd', 'e'], ids(filterFinancialByStatus(ROWS, 'all')))
const recortes = ['pending', 'overdue', 'paid'].flatMap((s) => ids(filterFinancialByStatus(ROWS, s)))
caso('S5  recortes disjuntos e cobrem Todos', ['a', 'b', 'c', 'd', 'e'], [...recortes].sort())

console.log('\nContagens e cartões\n')
const n = countFinancialByStatus(ROWS)
caso('C1  contagens', { all: 5, overdue: 2, paid: 1, pending: 2 }, n)
caso('C2  chips somam Todos', n.all, n.overdue + n.pending + n.paid)
const t = summarizeFinancial(ROWS)
caso('C3  cartões', { total: 54123, paid: 50000, pending: 103, overdue: 4020 }, t)
caso('C4  cartões somam Total', t.total, t.paid + t.pending + t.overdue)
caso('C5  com "Pago" selecionado, Previsto e Em atraso zeram',
  { total: 50000, paid: 50000, pending: 0, overdue: 0 },
  summarizeFinancial(filterFinancialByStatus(ROWS, 'paid')))
caso('C6  lista vazia', { total: 0, paid: 0, pending: 0, overdue: 0 }, summarizeFinancial([]))

console.log('\nOrdem de Recebíveis\n')
const r = (id, due_date, created_at) => ({ id, due_date, created_at })
const LISTA = [
  r('x', '2026-12-27', '2026-01-01T10:00:00+00:00'),
  r('y', '2026-12-06', '2026-11-30T10:00:00+00:00'),
  r('z', '2026-12-06', '2026-11-01T10:00:00+00:00'),
  r('w', '2026-12-21', '2026-12-09T10:00:00+00:00'),
  r('v', '2026-12-21', '2026-12-09T10:00:00+00:00'),
]
caso('O1  vencimento crescente, desempate por criação crescente, depois id',
  ['z', 'y', 'v', 'w', 'x'], ids([...LISTA].sort(compareReceivables)))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
