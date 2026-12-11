/*
  OS RECORTES FINANCEIROS DA JANELA DE DETALHE — src/features/financial/recortes.ts

  COMO RODAR
    npm run test:janelas-recortes

  POR QUE ESTE ARQUIVO EXISTE
    "Recebido" e "Pago" contam pela DATA DE PAGAMENTO; os demais, pelo
    vencimento (prototypes/janelas.html). O id do recorte viaja na URL, os
    textos são os do protótipo, e o link "Ver na tela de …" tem que levar o
    filtro EQUIVALENTE — senão a tela de destino mostra outro número.

    Também os recortes de PROJETOS e de CONTRATOS dos painéis
    (src/features/dashboards/recortes.ts) e os modificadores do id financeiro
    (`.venc`, `.p-`, `.q-`, `.rec`): o número clicado tem de abrir a lista que
    soma ELE, na régua que o contou. Desde 2026-12-11 o Recebido e o Pago da
    Visão Geral contam pela data de pagamento e abrem o id sem `.venc` (casos G).
*/

import {
  belongsToClient,
  cardRecorteStatus,
  clientRecorteId,
  clientReceivablesOrFilter,
  daysBetween,
  parseRecorte,
  recorteId,
  recorteScreen,
  recorteSubtitle,
  recorteTitle,
  recorteVisibleRange,
  rowInRecorte,
  serializeRecorte,
} from '../src/features/financial/recortes.ts'
import { applyClientRecorteScope, clientScopeOf, passesClientScope } from '../src/features/financial/client-payments.ts'
import {
  contractClosedIn,
  contratosRecorteScreen,
  contratosRecorteSubtitle,
  contratosRecorteTitle,
  legacyLateActivitiesId,
  parseContratosRecorte,
  parseProjetosRecorte,
  projectStageOf,
  projetosRecorteScreen,
  projetosRecorteSubtitle,
  projetosRecorteTitle,
  serializeContratosRecorte,
  serializeProjetosRecorte,
} from '../src/features/dashboards/recortes.ts'
import {
  comparisonRecortePeriod,
  comparisonWindow,
  groupByPaymentMonth,
  monthBounds,
  monthKeyPeriod,
  paidBetween,
} from '../src/features/dashboards/overview.ts'
import { isFinancialForecast, isFinancialOverdue } from '../src/features/financial/status.ts'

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
caso('R8  por projeto', { side: 'receber', status: 'overdue', dateBy: 'due', period: { k: 'all' }, projectId: 'p1', scopeProjectId: null, search: '', recurringOnly: false }, parseRecorte('proj.atraso.p1'))
caso('R9  ida e volta', ['recebido.2026-12', 'atraso', 'proj.previsto.p1', 'pagar-previsto.2026-11-01_2026-11-15'], ['recebido.2026-12', 'atraso', 'proj.previsto.p1', 'pagar-previsto.2026-11-01_2026-11-15'].map((id) => serializeRecorte(parseRecorte(id), TODAY)))

console.log('\nModificadores: o número já contado por outra régua abre a lista que soma ele\n')
const venc = parseRecorte('recebido.2026-12.venc')
caso('M1  recebido pelo vencimento', ['paid', 'due'], [venc.status, venc.dateBy])
caso('M2  pago pelo vencimento', 'due', parseRecorte('pago.2026-11.venc').dateBy)
caso('M3  todas as parcelas, sem status', ['receber', 'all', 'due'], (({ side, status, dateBy }) => [side, status, dateBy])(parseRecorte('todas.2026-12')))
caso('M4  pagar-todas', ['pagar', 'all'], (({ side, status }) => [side, status])(parseRecorte('pagar-todas.2026-12')))
caso('M5  filtro de projeto, busca e recorrentes', { scopeProjectId: 'p9', search: 'joão silva.', recurringOnly: true }, (({ scopeProjectId, search, recurringOnly }) => ({ scopeProjectId, search, recurringOnly }))(parseRecorte('pagar-previsto.2026-12.p-p9.q-jo%C3%A3o%20silva%2E.rec')))
caso('M6  inválidos', [null, null, null, null], [parseRecorte('recebido.2026-12.venc.venc'), parseRecorte('recebido.rec'), parseRecorte('recebido.2026-12.2026-11'), parseRecorte('recebido.q-%E0%A4%A')])
caso('M7  id a partir do filtro da tela', ['recebido.2026-12.venc', 'todas.2026-12', 'atraso', 'pagar-previsto.2026-12.p-p9.q-jo%C3%A3o%20silva%2E.rec', 'previsto.2026-12-01_2026-12-07.pag'], [
  recorteId({ side: 'receber', status: 'paid', dateBy: 'due', period: { k: 'month', y: 2026, m: 12 } }, TODAY),
  recorteId({ side: 'receber', status: 'all', period: { k: 'month', y: 2026, m: 12 } }, TODAY),
  recorteId({ side: 'receber', status: 'overdue', period: { k: 'all' }, search: '  ' }, TODAY),
  recorteId({ side: 'pagar', status: 'pending', period: { k: 'month', y: 2026, m: 12 }, scopeProjectId: 'p9', search: 'joão silva.', recurringOnly: true }, TODAY),
  recorteId({ side: 'receber', status: 'pending', dateBy: 'payment', period: { k: 'custom', from: '2026-12-01', to: '2026-12-07' } }, TODAY),
])
caso('M8  ida e volta com modificadores', ['pago.todo.venc', 'todas.2026-11.p-x'], ['pago.todo.venc', 'todas.2026-11.p-x'].map((id) => serializeRecorte(parseRecorte(id), TODAY)))
caso('M9  títulos de "todas"', [{ title: 'Parcelas de dezembro', crumb: 'Parcelas de dezembro' }, { title: 'Contas a pagar · todo o período', crumb: 'Contas a pagar' }], [recorteTitle(parseRecorte('todas.2026-12')), recorteTitle(parseRecorte('pagar-todas'))])
caso('M10 pago pelo vencimento não é cortado em hoje', 'Dezembro 2026 · por vencimento', recorteSubtitle(venc, TODAY))
caso('M11 subtítulo leva os filtros', 'Dezembro 2026 · por vencimento · projeto Cobertura · busca “ana” · só recorrentes', recorteSubtitle(parseRecorte('pagar-todas.2026-12.p-p1.q-ana.rec'), TODAY, 'Cobertura'))
caso('M12 "ver na tela" de recebido pelo vencimento: sem por=pagamento', '/AccountsReceivable?status=recebido', recorteScreen(venc, TODAY).href)
caso('M13 "ver na tela" de todas com filtros', '/AccountsPayable?q=ana&projeto=p1&recorrentes=1&mes=2026-10', recorteScreen(parseRecorte('pagar-todas.2026-10.p-p1.q-ana.rec'), TODAY).href)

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

caso('L12 "todas" aceita qualquer status; o filtro de projeto também recorta', [true, true, false], [
  rowInRecorte(linha({ status: 'paid', payment_date: '2026-12-01' }), parseRecorte('todas.2026-12'), TODAY),
  rowInRecorte(linha({ is_overdue: true, due_date: '2026-12-01' }), parseRecorte('todas.2026-12'), TODAY),
  rowInRecorte(linha({ project_id: 'p2' }), parseRecorte('todas.2026-12.p-p1'), TODAY),
])
caso('L13 recebido pelo vencimento: paga em nov, vencida em dez entra em dez', true, rowInRecorte(linha({ status: 'paid', due_date: '2026-12-05', payment_date: '2026-11-30' }), venc, TODAY))

console.log('\nCartões do financeiro: o chip de status cruza com o cartão\n')
caso('C1  Total é o chip', ['all', 'paid', 'overdue'], [cardRecorteStatus('all', 'all'), cardRecorteStatus('paid', 'all'), cardRecorteStatus('overdue', 'all')])
caso('C2  cartão com chip Todos ou o mesmo status', ['paid', 'paid'], [cardRecorteStatus('all', 'paid'), cardRecorteStatus('paid', 'paid')])
caso('C3  cartão com outro chip não abre nada (soma zero)', [null, null], [cardRecorteStatus('paid', 'pending'), cardRecorteStatus('overdue', 'paid')])

console.log('\nRecortes de projetos\n')
const fase = (p) => ({ conceptual: 'Estudo preliminar', briefing: 'Briefing' })[p] ?? p
caso('P1  ladrilhos do executivo', ['risco', 'bloqueados', 'aguardando'], ['projetos.risco', 'projetos.bloqueados', 'projetos.aguardando'].map((id) => parseProjetosRecorte(id).k))
caso('P2  filtros da barra no id', { k: 'risco', scopeProjectId: 'p1', collaboratorId: 'c1' }, parseProjetosRecorte('projetos.risco.p-p1.c-c1'))
caso('P3  "Atividades atrasadas" não é mais recorte de projetos; o link antigo vira o de atividades',
  [null, 'atividades.atrasadas.2026-11', 'atividades.atrasadas.2026-12-04_2026-12-10.de.c1.proj.p1', null, null],
  [
    parseProjetosRecorte('projetos.atividades.2026-11'),
    legacyLateActivitiesId('projetos.atividades.2026-11'),
    legacyLateActivitiesId('projetos.atividades.2026-12-04_2026-12-10.p-p1.c-c1'),
    legacyLateActivitiesId('projetos.atividades'),
    legacyLateActivitiesId('projetos.risco'),
  ])
caso('P4  fase e etapa', [{ k: 'fase', phase: 'conceptual', scopeProjectId: null, collaboratorId: 'c9' }, { k: 'etapa', stage: 'andamento', scopeProjectId: null, collaboratorId: null }], [parseProjetosRecorte('projetos.fase.conceptual.c-c9'), parseProjetosRecorte('projetos.etapa.andamento')])
caso('P5  progresso', ['abaixo30', 'acima80', 'todos'], ['abaixo30', 'acima80', 'todos'].map((b) => parseProjetosRecorte(`projetos.progresso.${b}`).band))
caso('P6  inválidos', [null, null, null, null, null, null], [
  parseProjetosRecorte('projetos.xyz'),
  parseProjetosRecorte('projetos.etapa.outra'),
  parseProjetosRecorte('projetos.etapa.andamento.p-p1'),
  parseProjetosRecorte('projetos.atividades'),
  parseProjetosRecorte('projetos.fase.Fase-X'),
  parseProjetosRecorte('projetos.risco.p-a.p-b'),
])
caso('P5b sem responsável (balde da Capacidade do time), com os filtros da barra',
  [{ k: 'sem-responsavel', scopeProjectId: 'p1', collaboratorId: null }, 'projetos.sem-responsavel.p-p1', 'Projetos sem responsável no Fluxo', null],
  [parseProjetosRecorte('projetos.sem-responsavel.p-p1'), serializeProjetosRecorte(parseProjetosRecorte('projetos.sem-responsavel.p-p1')), projetosRecorteTitle(parseProjetosRecorte('projetos.sem-responsavel'), (x) => x).title, parseProjetosRecorte('projetos.sem-responsavel.x')])
caso('P5c ativos no Fluxo do colaborador (porta da ficha), sempre com o colaborador',
  [{ k: 'fluxo', scopeProjectId: null, collaboratorId: 'c1' }, 'projetos.fluxo.c-c1', 'Projetos ativos no Fluxo', null, null],
  [parseProjetosRecorte('projetos.fluxo.c-c1'), serializeProjetosRecorte(parseProjetosRecorte('projetos.fluxo.c-c1')), projetosRecorteTitle(parseProjetosRecorte('projetos.fluxo.c-c1'), (x) => x).title, parseProjetosRecorte('projetos.fluxo'), parseProjetosRecorte('projetos.fluxo.p-p1')])
caso('P7  ida e volta', ['projetos.risco', 'projetos.risco.p-p1.c-c1', 'projetos.fase.briefing', 'projetos.etapa.finalizado', 'projetos.progresso.acima80.p-p1'],
  ['projetos.risco', 'projetos.risco.c-c1.p-p1', 'projetos.fase.briefing', 'projetos.etapa.finalizado', 'projetos.progresso.acima80.p-p1'].map((id) => serializeProjetosRecorte(parseProjetosRecorte(id))))
caso('P8  títulos e migalhas', [
  { title: 'Projetos em risco', crumb: 'Em risco' },
  { title: 'Projetos na fase: Estudo preliminar', crumb: 'Estudo preliminar' },
  { title: 'Projetos em andamento', crumb: 'Em andamento' },
  { title: 'Projetos abaixo de 30%', crumb: 'Abaixo de 30%' },
], ['projetos.risco', 'projetos.fase.conceptual', 'projetos.etapa.andamento', 'projetos.progresso.abaixo30'].map((id) => projetosRecorteTitle(parseProjetosRecorte(id), fase)))
caso('P9  subtítulo leva os filtros', [
  'Projetos ativos com tarefa atrasada no Fluxo do Projeto · projeto Cobertura · Ana',
], [
  projetosRecorteSubtitle(parseProjetosRecorte('projetos.risco.p-p1.c-c1'), { project: 'Cobertura', collaborator: 'Ana' }),
])
caso('P10 tela equivalente', [
  '/Projects?fase=conceptual',
  '/Projects',
  '/DashboardExecutivo?projeto=p1&colaborador=c1',
  '/DashboardExecutivo',
], [
  projetosRecorteScreen(parseProjetosRecorte('projetos.fase.conceptual')).href,
  projetosRecorteScreen(parseProjetosRecorte('projetos.etapa.finalizado')).href,
  projetosRecorteScreen(parseProjetosRecorte('projetos.risco.p-p1.c-c1')).href,
  projetosRecorteScreen(parseProjetosRecorte('projetos.risco')).href,
])
caso('P11 escada da etapa (a de countProjectStages)', ['finalizado', 'finalizado', 'nao-iniciado', 'nao-iniciado', 'andamento', 'andamento'], [
  projectStageOf({ status: 'completed', current_phase: 'not_started' }),
  projectStageOf({ status: 'in_development', current_phase: 'finished' }),
  projectStageOf({ status: 'prospecting', current_phase: 'briefing' }),
  projectStageOf({ status: 'in_development', current_phase: 'not_started' }),
  projectStageOf({ status: 'in_development', current_phase: 'briefing' }),
  projectStageOf({ status: 'suspended', current_phase: 'briefing' }),
])

console.log('\nRecorte de contratos fechados\n')
const fech = parseContratosRecorte('contratos.fechados.2026-12')
caso('K1  leitura e ida e volta', [{ k: 'fechados', period: { k: 'month', y: 2026, m: 12 } }, 'contratos.fechados.2026-12', 'contratos.fechados.2026-12-04_2026-12-10'], [fech, serializeContratosRecorte(fech, TODAY), serializeContratosRecorte(parseContratosRecorte('contratos.fechados.2026-12-04_2026-12-10'), TODAY)])
caso('K2  inválidos', [null, null, null], [parseContratosRecorte('contratos.fechados'), parseContratosRecorte('contratos.abertos.2026-12'), parseContratosRecorte('contratos.fechados.2026-13')])
caso('K3  textos', [{ title: 'Contratos fechados em dezembro', crumb: 'Contratos fechados em dezembro' }, 'Dezembro 2026 · assinados, por data de assinatura, sem rescindidos', '/Contracts?periodo=este-mes'], [contratosRecorteTitle(fech), contratosRecorteSubtitle(fech, TODAY), contratosRecorteScreen(fech, TODAY).href])
const dez = { from: '2026-12-01', to: '2026-12-31' }
caso('K4  regra: assinado no período, fora negociação e rescindido', [true, false, false, false, true, true, false], [
  contractClosedIn({ status: 'approved', signature_date: '2026-12-01' }, dez),
  contractClosedIn({ status: 'negotiating', signature_date: '2026-12-01' }, dez),
  contractClosedIn({ status: 'approved', signature_date: null }, dez),
  contractClosedIn({ status: 'approved', signature_date: '2026-11-30' }, dez),
  contractClosedIn({ status: 'in_progress', signature_date: '2026-12-05' }, dez),
  contractClosedIn({ status: 'completed', signature_date: '2026-12-31' }, dez),
  contractClosedIn({ status: 'terminated', signature_date: '2026-12-05' }, dez),
])

console.log('\nO período que o número do painel abre\n')
const agora = new Date(2026, 11, 10, 12)
caso('V1  mês: o mês inteiro', { k: 'month', y: 2026, m: 12 }, comparisonRecortePeriod(comparisonWindow({ k: 'month', y: 2026, m: 12 }, agora)))
caso('V2  mês passado', { k: 'month', y: 2026, m: 10 }, comparisonRecortePeriod(comparisonWindow({ k: 'month', y: 2026, m: 10 }, agora)))
caso('V3  últimos 7 dias: o intervalo', { k: 'custom', from: '2026-12-04', to: '2026-12-10' }, comparisonRecortePeriod(comparisonWindow({ k: 'd7' }, agora)))
caso('V4  barra do gráfico', { k: 'month', y: 2026, m: 7 }, monthKeyPeriod('2026-07'))

console.log('\nVisão Geral: Recebido e Pago pela data de pagamento, a janela soma o número\n')
/* As ids que o painel gera (Dashboard.tsx): sem modificador = por pagamento. */
const idDoPainel = (side, period) => recorteId({ side, status: 'paid', period }, TODAY)
const linhas = [
  { status: 'paid', value: 9500, is_overdue: false, due_date: '2026-12-18', payment_date: '2026-11-03', project_id: null },
  { status: 'paid', value: 9500, is_overdue: false, due_date: '2027-01-18', payment_date: '2026-11-03', project_id: null },
  { status: 'paid', value: 18255, is_overdue: false, due_date: '2026-11-10', payment_date: '2026-11-10', project_id: null },
  { status: 'paid', value: 700, is_overdue: false, due_date: '2026-11-20', payment_date: '2026-12-05', project_id: null },
  { status: 'paid', value: 400, is_overdue: false, due_date: '2026-11-25', payment_date: null, project_id: null },
  { status: 'forecast', value: 5000, is_overdue: false, due_date: '2026-11-28', payment_date: null, project_id: null },
  { status: 'forecast', value: 3000, is_overdue: true, due_date: '2026-11-02', payment_date: null, project_id: null },
]
const somaJanela = (id) => linhas.filter((r) => rowInRecorte(r, parseRecorte(id), TODAY)).reduce((t, r) => t + r.value, 0)
const janelaDez = comparisonWindow({ k: 'month', y: 2026, m: 12 }, agora)
const cortePainel = comparisonRecortePeriod(janelaDez)
caso('G1  ids do painel: sem `.venc`', ['recebido.2026-12', 'pago.2026-12', 'recebido.2026-11'], [idDoPainel('receber', cortePainel), idDoPainel('pagar', cortePainel), idDoPainel('receber', monthKeyPeriod('2026-11'))])
caso('G2  cartão Recebido de dezembro = total da janela', [700, 700], [paidBetween(linhas, janelaDez.currentFull), somaJanela(idDoPainel('receber', cortePainel))])
const novBarra = paidBetween(groupByPaymentMonth(linhas).get('2026-11'), monthBounds({ year: 2026, month: 10 }))
caso('G3  barra de novembro: vence em dezembro e janeiro, paga em novembro, conta em novembro; = janela', [37255, 37255], [novBarra, somaJanela(idDoPainel('receber', monthKeyPeriod('2026-11')))])
caso('G4  paga sem data (importada) fica fora do número E da janela', [false, 0], [rowInRecorte(linhas[4], parseRecorte('recebido.2026-11'), TODAY), paidBetween([linhas[4]], { from: '2000-01-01', to: '2099-12-31' })])
caso('G5  "Ver na tela" leva `por=pagamento`', ['/AccountsReceivable?status=recebido&periodo=mes-anterior&por=pagamento', '/AccountsPayable?status=pago&por=pagamento'], [recorteScreen(parseRecorte('recebido.2026-11'), TODAY).href, recorteScreen(parseRecorte('pago.2026-12'), TODAY).href])
caso('G6  subtítulo pelo pagamento', ['Novembro 2026 · por data de recebimento', '01/12 – 10/12/2026 · por data de pagamento'], [recorteSubtitle(parseRecorte('recebido.2026-11'), TODAY), recorteSubtitle(parseRecorte('pago.2026-12'), TODAY)])
caso('G7  Previsto continua por vencimento (`todas.<mês>`)', ['todas.2026-12', 'due'], [recorteId({ side: 'receber', status: 'all', period: cortePainel }, TODAY), parseRecorte(recorteId({ side: 'receber', status: 'all', period: cortePainel }, TODAY)).dateBy])
caso('G8  `.venc` segue valendo para as telas do financeiro', ['recebido.2026-12.venc', 9500], [recorteId({ side: 'receber', status: 'paid', dateBy: 'due', period: cortePainel }, TODAY), somaJanela('recebido.2026-12.venc')])

console.log('\nRecorte do faturado por cliente (`cli.recebido.<cliente>`)\n')
const cli = parseRecorte('cli.recebido.c1')
caso('C1  só pagas, todo o período, por cliente', ['receber', 'paid', { k: 'all' }, 'c1', null], [cli.side, cli.status, cli.period, cli.clientId, cli.projectId])
caso('C2  ida e volta', 'cli.recebido.c1', serializeRecorte(cli, TODAY))
caso('C3  inválidos (kind fora da lista, id inteiro)', [null, null, null, null, null], [parseRecorte('cli.todas.c1'), parseRecorte('cli.pago.c1'), parseRecorte('cli.recebido'), parseRecorte('cli.recebido.c1.x'), parseRecorte('cli.constructor.c1')])
caso('C4  título e migalha', [{ title: 'Recebido de Maria Souza', crumb: 'Recebido' }, { title: 'Recebido', crumb: 'Recebido' }], [recorteTitle(cli, null, 'Maria Souza'), recorteTitle(cli)])
caso('C5  subtítulo', 'Todo o período · parcelas deste cliente', recorteSubtitle(cli, TODAY))
caso('C6  sem saída: Recebíveis não filtra por cliente', null, recorteScreen(cli, TODAY))
caso('C7  `or` do PostgREST', ['client_id.eq.c1', 'client_id.eq.c1,project_id.in.(p1,p2)'], [clientReceivablesOrFilter('c1', []), clientReceivablesOrFilter('c1', ['p1', 'p2'])])
/* As linhas que o `or` traz: a soma do cartão (regra de useClientHistory:
   pertence ao cliente E paga) tem de ser a soma da janela (pertence E está no
   recorte). Inclui parcela sem projeto, parcela de projeto sem cliente, parcela
   de projeto do cliente gravada com OUTRO cliente, paga sem data e não paga. */
const doCliente = [
  { id: 'a', client_id: 'c1', project_id: null, status: 'paid', is_overdue: false, due_date: '2025-01-10', payment_date: '2025-01-10', value: 1000 },
  { id: 'b', client_id: 'c1', project_id: 'p1', status: 'paid', is_overdue: false, due_date: '2026-03-10', payment_date: '2026-03-12', value: 2500 },
  { id: 'c', client_id: null, project_id: 'p2', status: 'paid', is_overdue: false, due_date: '2026-05-10', payment_date: null, value: 700 },
  { id: 'd', client_id: 'c9', project_id: 'p1', status: 'paid', is_overdue: false, due_date: '2026-06-10', payment_date: '2026-06-10', value: 9000 },
  { id: 'e', client_id: 'c1', project_id: 'p1', status: 'forecast', is_overdue: true, due_date: '2026-07-10', payment_date: null, value: 4000 },
  { id: 'f', client_id: null, project_id: 'p1', status: 'forecast', is_overdue: false, due_date: '2027-01-10', payment_date: null, value: 300 },
]
const projetosDoCliente = ['p1', 'p2']
const cartao = doCliente
  .filter((r) => belongsToClient(r, 'c1', projetosDoCliente) && r.status === 'paid')
  .reduce((t, r) => t + r.value, 0)
const janela = doCliente
  .filter((r) => belongsToClient(r, 'c1', projetosDoCliente) && rowInRecorte(r, cli, TODAY))
  .reduce((t, r) => t + r.value, 0)
caso('C8  cartão = janela (com sem projeto e paga sem data)', [4200, 4200], [cartao, janela])
caso('C9  de outro cliente fica fora mesmo no projeto dele', false, belongsToClient(doCliente[3], 'c1', projetosDoCliente))

console.log('\nPagamentos do cliente: "A vencer", "Em atraso" e "A receber" (`cli.previsto|atraso|receber`)\n')
const prev = parseRecorte('cli.previsto.c1')
const atr = parseRecorte('cli.atraso.c1')
const areceber = parseRecorte('cli.receber.c1')
caso('D1  status e critério', [['pending', 'due'], ['overdue', 'due'], ['open', 'due']], [prev, atr, areceber].map((d) => [d.status, d.dateBy]))
caso('D2  ida e volta', ['cli.previsto.c1', 'cli.atraso.c1', 'cli.receber.c1'], [prev, atr, areceber].map((d) => serializeRecorte(d, TODAY)))
caso('D3  títulos com os nomes aprovados', [
  { title: 'A vencer de Maria Souza', crumb: 'A vencer' },
  { title: 'Em atraso de Maria Souza', crumb: 'Em atraso' },
  { title: 'A receber de Maria Souza', crumb: 'A receber' },
], [prev, atr, areceber].map((d) => recorteTitle(d, null, 'Maria Souza')))
caso('D4  subtítulo e sem saída', ['Todo o período · parcelas deste cliente', null], [recorteSubtitle(atr, TODAY), recorteScreen(areceber, TODAY)])
caso('D5  "receber" só existe na porta do cliente', [null, null], [parseRecorte('receber'), parseRecorte('receber.2026-12')])
/* O cartão soma pela regra de status.ts sobre as linhas do cliente; a janela,
   pela regra do recorte. Têm de dar o mesmo. */
const somaCartao = (teste) => doCliente
  .filter((r) => belongsToClient(r, 'c1', projetosDoCliente) && teste(r))
  .reduce((t, r) => t + r.value, 0)
const somaJanelaCli = (def) => doCliente
  .filter((r) => belongsToClient(r, 'c1', projetosDoCliente) && rowInRecorte(r, def, TODAY))
  .reduce((t, r) => t + r.value, 0)
caso('D6  cartão "A vencer" = janela', [300, 300], [somaCartao(isFinancialForecast), somaJanelaCli(prev)])
caso('D7  cartão "Em atraso" = janela', [4000, 4000], [somaCartao(isFinancialOverdue), somaJanelaCli(atr)])
caso('D8  "A receber" = A vencer + Em atraso = janela', [4300, 4300], [somaCartao(isFinancialForecast) + somaCartao(isFinancialOverdue), somaJanelaCli(areceber)])
caso('D9  os três recortes do cliente somam todas as parcelas dele', 4300 + 4200, somaJanelaCli(cli) + somaJanelaCli(areceber))

console.log('\nPagamentos do cliente: a janela leva a busca e os menus da lista (`cli.*.q-/p-/k-/f-`)\n')
const linhaCli = (id, extra) => ({
  id, status: 'forecast', is_overdue: false, due_date: '2026-12-20', payment_date: null, value: 100,
  description: 'Parcela', installment_number: null, installment_total: null,
  payment_method: null, project: null, contract: null, client_id: 'c1', project_id: null, ...extra,
})
const linhasCli = [
  linhaCli('a', { description: 'Parcela 1/3 - Casa Lago', project: { id: 'p1', name: 'Casa Lago' }, value: 1000 }),
  linhaCli('b', { description: 'Parcela 2/3 - Casa Lago', project: { id: 'p1', name: 'Casa Lago' }, value: 1000, is_overdue: true }),
  linhaCli('c', { description: 'Consultoria', project: { id: 'p2', name: 'Loja Centro' }, value: 500, payment_method: 'pix' }),
]
const estado = { q: 'casa lago', sel: { projeto: ['p1'] }, tog: {}, sort: null }
const idVer = clientRecorteId('receber', 'c1', clientScopeOf(estado), TODAY)
caso('E1  o id leva projeto e busca', 'cli.receber.c1.p-p1.q-casa%20lago', idVer)
const defVer = parseRecorte(idVer)
caso('E2  ida e volta', idVer, serializeRecorte(defVer, TODAY))
caso('E3  sem filtro, o id de sempre', 'cli.previsto.c1', clientRecorteId('previsto', 'c1', clientScopeOf({ q: '', sel: {}, tog: {}, sort: null }), TODAY))
caso('E4  vários valores e forma', { projects: ['p1', 'p2'], contracts: [], methods: ['pix'] }, parseRecorte('cli.receber.c1.p-p1,p2.f-pix').clientScope)
caso('E5  modificador repetido ou estranho é inválido', [null, null], [parseRecorte('cli.receber.c1.p-p1.p-p2'), parseRecorte('cli.receber.c1.z-1')])
/* A lista da página (passesClientScope) e a janela (applyClientRecorteScope) somam o mesmo. */
const somaLista = linhasCli.filter((r) => passesClientScope(r, estado)).reduce((t, r) => t + r.value, 0)
const somaJanelaVer = applyClientRecorteScope(linhasCli, defVer).reduce((t, r) => t + r.value, 0)
caso('E6  "Ver as N" e cartões: página = janela', [2000, 2000], [somaLista, somaJanelaVer])
caso('E7  subtítulo diz o filtro', 'Todo o período · parcelas deste cliente · 1 projeto', recorteSubtitle(parseRecorte('cli.atraso.c1.p-p1'), TODAY))

console.log('\nRecebíveis filtrado por cliente (`.cl-<cliente>`, `?cliente=`)\n')
const idCl = recorteId({ side: 'receber', status: 'all', period: { k: 'all' }, scopeClientId: 'c1' }, TODAY)
caso('F1  o recorte leva o cliente', 'todas.todo.cl-c1', idCl)
caso('F2  ida e volta', idCl, serializeRecorte(parseRecorte(idCl), TODAY))
caso('F3  a saída leva ?cliente=', '/AccountsReceivable?cliente=c1&periodo=todo', recorteScreen(parseRecorte(idCl), TODAY)?.href)
caso('F4  contas a pagar não têm cliente', null, parseRecorte('pagar-todas.todo.cl-c1'))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
