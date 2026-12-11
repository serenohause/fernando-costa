/*
  OS RECORTES DE NEGOCIAÇÕES E DE ATIVIDADES DA JANELA DE DETALHE
  — src/features/pipeline/recortes.ts e src/features/activities/recortes.ts

  COMO RODAR
    npm run test:janelas-listas

  POR QUE ESTE ARQUIVO EXISTE
    O id do recorte viaja na URL (`?ficha=recorte:negociacoes.ganhas.d30`) e a
    lista que ele abre tem que bater com o número do cartão que foi clicado. Três
    coisas quebram sem erro na tela: o id mal lido (abre "a lista" vazia), a
    regra da linha divergindo do cartão (Ganho 30 dias por fechamento, paradas
    pela última atualização, as duas "concluídas" que contam coisas diferentes)
    e o link de saída levando um filtro que a tela de destino lê de outro jeito.
*/

import {
  daysStalled,
  negRecorteScreen,
  negRecorteSubtitle,
  negRecorteTitle,
  parseNegRecorte,
  rowInNegRecorte,
  serializeNegRecorte,
} from '../src/features/pipeline/recortes.ts'
import {
  atvRecorteScreen,
  atvRecorteSubtitle,
  atvRecorteTitle,
  lateCutDay,
  parseAtvRecorte,
  rowInAtvRecorte,
  serializeAtvRecorte,
} from '../src/features/activities/recortes.ts'
import { localDay, parsePeriodToken, periodToken } from '../src/lib/recorte-period.ts'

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

const TODAY = '2026-12-11'
const NOW = new Date('2026-12-11T12:00:00')

console.log('\nPeríodo no id\n')
caso('P1  tokens', [{ k: 'all' }, { k: 'd30' }, { k: 'month', y: 2026, m: 12 }, { k: 'custom', from: '2026-12-01', to: '2026-12-05' }], ['todo', 'd30', '2026-12', '2026-12-05_2026-12-01'].map(parsePeriodToken))
caso('P2  inválidos', [null, null, null], ['2026-13', 'ontemx', '2026-12-01_2026-12-02_x'].map(parsePeriodToken))
caso('P3  ida e volta', ['todo', 'd7', '2026-11', '2026-12-01_2026-12-05'], ['todo', 'd7', '2026-11', '2026-12-01_2026-12-05'].map((t) => periodToken(parsePeriodToken(t))))

console.log('\nNegociações: id\n')
caso('N1  ativas', { period: { k: 'all' }, stage: null, stalledDays: 5, ownerId: null, kind: 'ativas' }, parseNegRecorte('negociacoes.ativas'))
caso('N2  ganhas sem período = todo', { k: 'all' }, parseNegRecorte('negociacoes.ganhas').period)
caso('N3  etapa', 'proposal_sent', parseNegRecorte('negociacoes.etapa.proposal_sent').stage)
caso('N4  paradas com dias', [5, 30], [parseNegRecorte('negociacoes.paradas').stalledDays, parseNegRecorte('negociacoes.paradas.30').stalledDays])
caso('N5  responsável', 'c-1', parseNegRecorte('negociacoes.ganhas.d30.resp.c-1').ownerId)
caso(
  'N6  inválidos',
  [null, null, null, null, null, null],
  ['negociacoes.xyz', 'negociacoes.ativas.2026-12', 'negociacoes.etapa.foo', 'negociacoes.paradas.0', 'negociacoes.ganhas.2026-13', 'negociacoes.ganhas.d30.resp'].map(parseNegRecorte),
)
caso(
  'N7  ida e volta',
  ['negociacoes.ativas', 'negociacoes.ganhas.d30', 'negociacoes.perdidas.todo', 'negociacoes.etapa.closing', 'negociacoes.paradas', 'negociacoes.paradas.30', 'negociacoes.fechadas.2026-12.resp.c1'],
  ['negociacoes.ativas', 'negociacoes.ganhas.d30', 'negociacoes.perdidas.todo', 'negociacoes.etapa.closing', 'negociacoes.paradas', 'negociacoes.paradas.30', 'negociacoes.fechadas.2026-12.resp.c1'].map((id) => serializeNegRecorte(parseNegRecorte(id))),
)

console.log('\nNegociações: regra da linha\n')
const neg = (o) => ({ status: 'active', funnel_stage: 'qualified', closed_at: null, updated_at: '2026-12-10T10:00:00Z', created_at: '2026-11-01T10:00:00Z', commercial_owner_id: 'c1', ...o })
caso('N8  ganha há 10 dias entra no 30d', true, rowInNegRecorte(neg({ status: 'won', closed_at: '2026-12-01' }), parseNegRecorte('negociacoes.ganhas.d30'), TODAY, NOW))
caso('N9  ganha há 40 dias não entra no 30d', false, rowInNegRecorte(neg({ status: 'won', closed_at: '2026-11-01' }), parseNegRecorte('negociacoes.ganhas.d30'), TODAY, NOW))
caso('N10 ganha sem fechamento só entra no todo', [false, true], ['negociacoes.ganhas.d30', 'negociacoes.ganhas.todo'].map((id) => rowInNegRecorte(neg({ status: 'won' }), parseNegRecorte(id), TODAY, NOW)))
caso('N11 fechadas = ganhas + perdidas', [true, true, false], ['won', 'lost', 'active'].map((status) => rowInNegRecorte(neg({ status, closed_at: '2026-12-02' }), parseNegRecorte('negociacoes.fechadas.todo'), TODAY, NOW)))
caso('N12 etapa só conta ativa', [true, false], ['active', 'won'].map((status) => rowInNegRecorte(neg({ status }), parseNegRecorte('negociacoes.etapa.qualified'), TODAY, NOW)))
caso('N13 paradas: mais de 5 dias inteiros', [false, true], ['2026-12-06T13:00:00', '2026-12-05T11:00:00'].map((updated_at) => rowInNegRecorte(neg({ updated_at }), parseNegRecorte('negociacoes.paradas'), TODAY, NOW)))
caso('N14 sem updated_at usa a criação', 40, daysStalled({ updated_at: null, created_at: '2026-11-01T12:00:00' }, NOW))
caso('N15 outro responsável fica fora', false, rowInNegRecorte(neg({ commercial_owner_id: 'c2' }), parseNegRecorte('negociacoes.ativas.resp.c1'), TODAY, NOW))

console.log('\nNegociações: textos e saída\n')
caso('N16 títulos', ['Negociações ativas', 'Ganhas nos últimos 30 dias', 'Ganhas em dezembro', 'Perdidas · todo o período', 'Etapa: Fechamento', 'Paradas há mais de 5 dias'], ['negociacoes.ativas', 'negociacoes.ganhas.d30', 'negociacoes.ganhas.2026-12', 'negociacoes.perdidas', 'negociacoes.etapa.closing', 'negociacoes.paradas'].map((id) => negRecorteTitle(parseNegRecorte(id), TODAY).title))
caso('N17 migalha curta', ['Ativas', 'Ganhas', 'Fechamento'], ['negociacoes.ativas', 'negociacoes.ganhas', 'negociacoes.etapa.closing'].map((id) => negRecorteTitle(parseNegRecorte(id), TODAY).crumb))
caso('N18 responsável no título', 'Negociações ativas · Ana', negRecorteTitle(parseNegRecorte('negociacoes.ativas.resp.c1'), TODAY, 'Ana').title)
caso('N19 subtítulo por fechamento', 'Dezembro 2026 · por data de fechamento', negRecorteSubtitle(parseNegRecorte('negociacoes.ganhas.2026-12'), TODAY))
caso('N20 Ver no Pipeline (ganhas/perdidas levam o período: a tela também recorta por fechamento)',
  ['/Negociacoes?status=ativas', '/Negociacoes?status=ganhas&periodo=30d&responsavel=c1', '/Negociacoes', '/Negociacoes?status=ganhas&periodo=mes-anterior', '/Negociacoes?status=perdidas&mes=2026-10', '/Negociacoes?status=ganhas', '/Negociacoes'],
  ['negociacoes.paradas', 'negociacoes.ganhas.d30.resp.c1', 'negociacoes.etapa.closing', 'negociacoes.ganhas.2026-11', 'negociacoes.perdidas.2026-10', 'negociacoes.ganhas.todo', 'negociacoes.fechadas.2026-11'].map((id) => negRecorteScreen(parseNegRecorte(id), TODAY).href))

console.log('\nNegociações: em risco (Painel Comercial)\n')
caso('N21 risco: id, ida e volta e inválido', ['risco', 'negociacoes.risco', 'negociacoes.risco.resp.c1', null],
  [parseNegRecorte('negociacoes.risco').kind, serializeNegRecorte(parseNegRecorte('negociacoes.risco')), serializeNegRecorte(parseNegRecorte('negociacoes.risco.resp.c1')), parseNegRecorte('negociacoes.risco.2026-12')])
caso('N22 risco: previsão de ontem conta; a de amanhã não; sem previsão não', [true, false, false],
  ['2026-12-10', '2026-12-12', null].map((expected_close_date) => rowInNegRecorte(neg({ expected_close_date }), parseNegRecorte('negociacoes.risco'), TODAY, NOW)))
caso('N23 risco: leitura UTC — a previsão de HOJE já conta ao meio-dia', true,
  rowInNegRecorte(neg({ expected_close_date: '2026-12-11' }), parseNegRecorte('negociacoes.risco'), TODAY, NOW))
caso('N24 risco: só ativa', false, rowInNegRecorte(neg({ status: 'won', expected_close_date: '2026-12-01' }), parseNegRecorte('negociacoes.risco'), TODAY, NOW))
caso('N25 risco: textos e saída', ['Negociações em risco', 'Em risco', 'Ativas com a previsão de fechamento vencida', '/Negociacoes?status=ativas'],
  (() => { const d = parseNegRecorte('negociacoes.risco'); const t = negRecorteTitle(d, TODAY); return [t.title, t.crumb, negRecorteSubtitle(d, TODAY), negRecorteScreen(d, TODAY).href] })())
caso('N26 paradas.30: título', 'Paradas há mais de 30 dias', negRecorteTitle(parseNegRecorte('negociacoes.paradas.30'), TODAY).title)

console.log('\nAtividades: id\n')
caso('A1  abertas', { kind: 'abertas', period: { k: 'all' }, collaboratorId: null, projectId: null, priority: null }, parseAtvRecorte('atividades.abertas'))
caso('A2  prazo hoje de alguém', [{ k: 'hoje' }, 'c1'], (({ period, collaboratorId }) => [period, collaboratorId])(parseAtvRecorte('atividades.prazo.hoje.de.c1')))
caso('A3  executadas com tudo', { kind: 'executadas', period: { k: 'month', y: 2026, m: 12 }, collaboratorId: 'c1', projectId: 'p1', priority: 'high' }, parseAtvRecorte('atividades.executadas.2026-12.de.c1.proj.p1.prio.high'))
caso('A4  inválidos', [null, null, null, null, null], ['atividades.xyz', 'atividades.abertas.de', 'atividades.abertas.prio.max', 'atividades.abertas.de.c1.de.c2', 'atividade.abertas'].map(parseAtvRecorte))
caso('A5  período só onde cabe', null, parseAtvRecorte('atividades.abertas.d7'))
caso(
  'A6  ida e volta',
  ['atividades.abertas', 'atividades.atrasadas.de.c1', 'atividades.concluidas.d7.de.c1', 'atividades.executadas.todo.proj.p1', 'atividades.prazo.hoje'],
  ['atividades.abertas', 'atividades.atrasadas.de.c1', 'atividades.concluidas.d7.de.c1', 'atividades.executadas.proj.p1', 'atividades.prazo.hoje'].map((id) => serializeAtvRecorte(parseAtvRecorte(id))),
)

console.log('\nAtividades: regra da linha\n')
const atv = (o) => ({ status: 'not_started', end_date: '2026-12-11', started_at: null, completed_at: null, deleted_at: null, collaborator_id: 'c1', project_id: 'p1', priority: 'medium', ...o })
caso('A7  vence hoje não está atrasada; ontem está', [false, true], ['2026-12-11', '2026-12-10'].map((end_date) => rowInAtvRecorte(atv({ end_date }), parseAtvRecorte('atividades.atrasadas'), TODAY)))
caso('A8  concluída não é atrasada', false, rowInAtvRecorte(atv({ status: 'completed', end_date: '2026-12-01' }), parseAtvRecorte('atividades.atrasadas'), TODAY))
caso('A9  de hoje conta qualquer status', [true, true], ['not_started', 'completed'].map((status) => rowInAtvRecorte(atv({ status }), parseAtvRecorte('atividades.prazo.hoje'), TODAY)))
const fim = '2026-12-09T15:00:00'
caso('A10 concluídas: excluída fica fora; executadas: entra', [false, true], ['atividades.concluidas.d7', 'atividades.executadas.d7'].map((id) => rowInAtvRecorte(atv({ status: 'completed', started_at: '2026-12-08T10:00:00', completed_at: fim, deleted_at: '2026-12-10T10:00:00' }), parseAtvRecorte(id), TODAY)))
caso('A11 executadas exige início', false, rowInAtvRecorte(atv({ status: 'completed', completed_at: fim }), parseAtvRecorte('atividades.executadas.d7'), TODAY))
caso('A12 com atraso: entregue depois do dia do prazo', [false, true], ['2026-12-09', '2026-12-08'].map((end_date) => rowInAtvRecorte(atv({ status: 'completed', end_date, started_at: '2026-12-08T10:00:00', completed_at: fim }), parseAtvRecorte('atividades.executadas-atrasadas.d7'), TODAY)))
caso('A13 dia local do instante', '2026-12-09', localDay(fim))
caso('A14 escopo por pessoa, projeto, prioridade', [false, false, false], ['atividades.abertas.de.c2', 'atividades.abertas.proj.p2', 'atividades.abertas.prio.high'].map((id) => rowInAtvRecorte(atv(), parseAtvRecorte(id), TODAY)))

console.log('\nAtividades: textos e saída\n')
caso('A15 títulos', ['Atividades de hoje', 'Atividades em execução', 'Atividades em atraso', 'Concluídas nos últimos 7 dias', 'Concluídas com atraso em dezembro'], ['atividades.prazo.hoje', 'atividades.andamento', 'atividades.atrasadas', 'atividades.concluidas.d7', 'atividades.executadas-atrasadas.2026-12'].map((id) => atvRecorteTitle(parseAtvRecorte(id), TODAY).title))
caso('A16 Ver no Relatório leva período e filtros', '/RelatorioProdutividade?periodo=este-mes&colaborador=c1&prioridade=high', atvRecorteScreen(parseAtvRecorte('atividades.executadas.2026-12.de.c1.prio.high'), TODAY).href)
caso('A17 Ver em Atividades leva o chip e a pessoa', '/Atividades?status=atrasadas&todos=1&responsavel=c1', atvRecorteScreen(parseAtvRecorte('atividades.atrasadas.de.c1'), TODAY).href)
caso('A18 concluídas não levam período (Atividades filtra por prazo)', '/Atividades?status=concluidas', atvRecorteScreen(parseAtvRecorte('atividades.concluidas.d7'), TODAY).href)
caso('A19 prazo leva o período', '/Atividades?periodo=hoje', atvRecorteScreen(parseAtvRecorte('atividades.prazo.hoje'), TODAY).href)

console.log('\nAtividades: atrasadas no fim do período (ladrilho do Painel Executivo)\n')
caso('A20 id com período, ida e volta', [{ k: 'month', y: 2026, m: 9 }, 'atividades.atrasadas.2026-09.de.c1.proj.p1'],
  [parseAtvRecorte('atividades.atrasadas.2026-09').period, serializeAtvRecorte(parseAtvRecorte('atividades.atrasadas.2026-09.de.c1.proj.p1'))])
caso('A21 dia de corte: mês passado é o último dia; mês corrente é hoje; intervalo até hoje é hoje', ['2026-09-30', TODAY, TODAY],
  [lateCutDay({ k: 'month', y: 2026, m: 9 }, TODAY), lateCutDay({ k: 'month', y: 2026, m: 12 }, TODAY), lateCutDay({ k: 'custom', from: '2026-12-01', to: '2026-12-20' }, TODAY)])
const set = parseAtvRecorte('atividades.atrasadas.2026-09')
caso('A22 regra no fim de setembro', [true, false, true, false, false, true], [
  rowInAtvRecorte(atv({ end_date: '2026-09-10' }), set, TODAY),
  rowInAtvRecorte(atv({ end_date: '2026-09-30' }), set, TODAY),
  rowInAtvRecorte(atv({ status: 'completed', end_date: '2026-09-10', completed_at: '2026-10-02T12:00:00' }), set, TODAY),
  rowInAtvRecorte(atv({ status: 'completed', end_date: '2026-09-10', completed_at: '2026-09-30T20:00:00' }), set, TODAY),
  rowInAtvRecorte(atv({ status: 'completed', end_date: '2026-09-10', completed_at: null }), set, TODAY),
  rowInAtvRecorte(atv({ project_id: null, end_date: '2026-09-01' }), set, TODAY),
])
caso('A23 textos e saída: dia passado vai ao Painel Executivo; hoje, a Atividades', [
  'Atividades atrasadas',
  'Prazo vencido em 30/09/2026 · não concluídas até esse dia',
  '/DashboardExecutivo?mes=2026-09&projeto=p1&colaborador=c1',
  '/Atividades?status=atrasadas',
], [
  atvRecorteTitle(set, TODAY).title,
  atvRecorteSubtitle(set, TODAY),
  atvRecorteScreen(parseAtvRecorte('atividades.atrasadas.2026-09.de.c1.proj.p1'), TODAY).href,
  atvRecorteScreen(parseAtvRecorte('atividades.atrasadas.2026-12'), TODAY).href,
])

console.log('\nPipeline: os cinco cartões do topo abrem o recorte do próprio número\n')
/* As contas de PipelineHeader.tsx, repetidas aqui de propósito: se a regra do
   cartão e a do recorte divergirem, este teste é quem avisa. */
const funil = [
  neg({}),
  neg({ funnel_stage: 'proposal' }),
  neg({ status: 'won', closed_at: '2026-12-01' }),
  neg({ status: 'won', closed_at: '2026-10-01' }),
  neg({ status: 'lost', closed_at: '2026-12-05' }),
]
const conta = (id) => funil.filter((row) => rowInNegRecorte(row, parseNegRecorte(id), TODAY, NOW)).length
const PH = ['negociacoes.ativas', 'negociacoes.ganhas.d30', 'negociacoes.fechadas.todo', 'negociacoes.ganhas.todo']
caso('P1  ids dos cartões voltam iguais', PH, PH.map((id) => serializeNegRecorte(parseNegRecorte(id))))
caso('P2  Ativas e Valor em negociação = status ativo', funil.filter((n) => n.status === 'active').length, conta('negociacoes.ativas'))
caso('P3  Ganho (30 dias) = ganhas fechadas nos 30 dias', 1, conta('negociacoes.ganhas.d30'))
caso('P4  Conversão = ganhas + perdidas', funil.filter((n) => n.status !== 'active').length, conta('negociacoes.fechadas.todo'))
caso('P5  Ticket médio = todas as ganhas', funil.filter((n) => n.status === 'won').length, conta('negociacoes.ganhas.todo'))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
