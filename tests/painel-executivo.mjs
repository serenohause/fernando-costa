/*
  AS CONTAS NOVAS DO PAINEL EXECUTIVO (prototypes/paineis.html, tela #executivo).

  COMO RODAR
    npm run test:painel-executivo

  POR QUE ESTE ARQUIVO EXISTE
    O redesenho trocou o período (Hoje/Semana/Mês/Todas) por um seletor de mês,
    e com ele a régua de cada número de atividade passou a ser a FOTOGRAFIA NO
    FIM DO PERÍODO (ver o cabeçalho de executive.ts). Errar o dia de corte, a
    linha importada concluída sem data ou a comparação de horário em fuso
    diferente faz o ladrilho "Atividades atrasadas" mentir sem nada quebrar.
    Também cobre o que a tabela "Precisa de atenção" deriva (motivo e "parado
    há"), a ordem da capacidade e as barras de fase.

    O módulo é importado de verdade: os imports com alias dele são `import
    type`, que o Node apaga.
*/

process.env.TZ = 'America/Sao_Paulo' // F7 e J3 dependem do fuso do escritório (Goiânia, UTC−3).

import {
  activityWindows,
  attentionRows,
  completedBy,
  idleDaysOf,
  isProjectBlocked,
  lateAt,
  openAt,
  phaseBars,
  productivityPercent,
  teamCapacity,
} from '../src/features/dashboards/executive.ts'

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

const hoje = new Date(2026, 11, 10, 15, 0)

console.log('\nJanelas\n')
const dez = activityWindows({ year: 2026, month: 11 }, hoje)
caso('J1  mês corrente: corte hoje', ['2026-12-01', '2026-12-10', '10/12'], [dez.current.from, dez.current.to, dez.current.cutoffLabel])
caso('J2  comparação: mesmo período de novembro', ['2026-11-01', '2026-11-10'], [dez.previous.from, dez.previous.to])
caso('J3  fim do dia de corte em ISO', new Date(2026, 11, 10, 23, 59, 59, 999).toISOString(), dez.current.endIso)
const nov = activityWindows({ year: 2026, month: 10 }, hoje)
caso('J4  mês passado: corte no último dia', ['2026-11-30', '30/11', '2026-10-31'], [nov.current.to, nov.current.cutoffLabel, nov.previous.to])
const esteMes = activityWindows({ k: 'month', y: 2026, m: 12 }, hoje)
caso('J5  Este mês (Period) = mês corrente de sempre', [dez.current.from, dez.current.to, dez.previous.to], [esteMes.current.from, esteMes.current.to, esteMes.previous.to])
const d7 = activityWindows({ k: 'd7' }, hoje)
caso('J6  Últimos 7 dias: fotografia hoje, base nos 7 anteriores', ['2026-12-04', '2026-12-10', '2026-11-27', '2026-12-03', true], [d7.current.from, d7.current.to, d7.previous.from, d7.previous.to, d7.comparison.inProgress])
const custom = activityWindows({ k: 'custom', from: '2026-11-16', to: '2026-11-22' }, hoje)
caso('J7  Personalizado fechado: fotografia no fim dele', ['2026-11-22', '22/11', false, '2026-11-15'], [custom.current.to, custom.current.cutoffLabel, custom.comparison.inProgress, custom.previous.to])
caso('J8  F1 lido na fotografia de 22/11: atrasada', true, lateAt({ status: 'in_progress', start_date: '2026-11-01', end_date: '2026-11-20', completed_at: null }, custom.current))

console.log('\nFotografia no fim do período\n')
const a = (o) => ({ status: 'in_progress', start_date: '2026-11-01', end_date: '2026-11-20', completed_at: null, collaborator_id: 'c1', ...o })
caso('F1  aberta e com prazo vencido em 30/11', [true, true], [openAt(a(), nov.current), lateAt(a(), nov.current)])
caso('F2  prazo no próprio dia de corte ainda não é atraso', false, lateAt(a({ end_date: '2026-11-30' }), nov.current))
const concluidaEmDez = a({ status: 'completed', completed_at: '2026-12-03T14:00:00+00:00' })
caso('F3  concluída em dezembro estava atrasada em 30/11', [false, true], [completedBy(concluidaEmDez, nov.current), lateAt(concluidaEmDez, nov.current)])
caso('F4  …e não está atrasada hoje', false, lateAt(concluidaEmDez, dez.current))
caso('F5  importada concluída sem data conta como concluída sempre', [true, false, false], [completedBy(a({ status: 'completed' }), nov.current), openAt(a({ status: 'completed' }), nov.current), lateAt(a({ status: 'completed' }), nov.current)])
caso('F6  início planejado depois do corte não está aberta', false, openAt(a({ start_date: '2026-12-02', end_date: '2026-12-05' }), nov.current))
caso('F7  horário com +00:00 contra fim do dia local', true, completedBy(a({ status: 'completed', completed_at: '2026-12-01T02:30:00+00:00' }), nov.current))
caso('F8  mês corrente = isOverdue de sempre (prazo antes de hoje, aberta)', [true, false], [lateAt(a({ end_date: '2026-12-09' }), dez.current), lateAt(a({ end_date: '2026-12-10' }), dez.current)])

console.log('\nProdutividade\n')
caso('P1  previstas zero dá 0%', 0, productivityPercent(0, 0))
caso('P2  arredonda', 67, productivityPercent(3, 2))

console.log('\nPrecisa de atenção\n')
const proj = (id, name, updated) => ({ id, name, updated_at: updated, current_phase: 'briefing', client: null })
const projetos = [proj('p1', 'Alfa', '2026-11-20T12:00:00Z'), proj('p2', 'Beta', '2026-12-08T12:00:00Z'), proj('p3', 'Gama', '2026-12-01T12:00:00Z'), proj('p4', 'Delta', '2026-12-01T12:00:00Z')]
const progresso = new Map([
  ['p1', { required_items_total: 5, required_items_completed: 2 }],
  ['p2', { required_items_total: 0, required_items_completed: 0 }],
  ['p3', { required_items_total: 1, required_items_completed: 0 }],
  ['p4', { required_items_total: 3, required_items_completed: 3 }],
])
const tarefa = (o) => ({ project_id: 'p2', status: 'in_progress', due_date: '2026-12-01', updated_at: '2026-12-01T12:00:00Z', checklist: [], ...o })
const tarefas = [
  tarefa({}),
  tarefa({ due_date: '2026-12-05' }),
  tarefa({ due_date: '2026-12-12' }),
  tarefa({ due_date: '2026-11-01', status: 'completed' }),
  tarefa({ project_id: 'p1', due_date: null, updated_at: '2026-11-25T12:00:00Z', checklist: [{ updated_at: '2026-11-28T12:00:00Z' }] }),
]
const linhas = attentionRows(projetos, {
  atRiskIds: new Set(['p2', 'p3']),
  progressByProject: progresso,
  tasks: tarefas,
  responsibleByProject: new Map([['p1', { id: 'c1', name: 'Rafael' }]]),
  now: hoje,
})
caso('A1  só risco ou bloqueio; mais parado primeiro', ['Alfa', 'Gama', 'Beta'], linhas.map((l) => l.project.name))
caso('A2  bloqueado: itens obrigatórios pendentes', ['blocked', '3 itens obrigatórios pendentes'], [linhas[0].status, linhas[0].reason])
caso('A3  bloqueado e em risco vira Bloqueado com os dois motivos', ['blocked', '1 item obrigatório pendente, Tarefa atrasada no Fluxo do Projeto'], [linhas[1].status, linhas[1].reason])
caso('A4  em risco: entrega próxima e tarefas atrasadas', ['risk', 'Entrega em 2 dias, 2 tarefas atrasadas'], [linhas[2].status, linhas[2].reason])
caso('A5  parado há: maior updated_at entre projeto, tarefas e objetivos', 12, linhas[0].idleDays)
caso('A6  responsável do Fluxo', ['Rafael', null], [linhas[0].responsible?.name, linhas[2].responsible])
caso('A7  dias nunca negativos', 0, idleDaysOf({ updated_at: '2026-12-11T12:00:00Z' }, [], hoje))
caso('A8  isProjectBlocked sem linha na view não bloqueia', [false, true, false], [isProjectBlocked(undefined), isProjectBlocked({ required_items_total: 2, required_items_completed: 1 }), isProjectBlocked({ required_items_total: 2, required_items_completed: 2 })])

console.log('\nCapacidade do time\n')
const pessoas = [
  { id: 'c1', name: 'Rafael', role: 'architect' },
  { id: 'c2', name: 'Camila', role: 'architect' },
  { id: 'c3', name: 'Tiago', role: 'intern' },
  { id: 'c4', name: 'Ociosa', role: 'architect' },
]
const loads = [
  { id: 'c1', name: 'Rafael', role: 'architect', projectCount: 3, projects: [], needsAction: false },
  { id: 'c2', name: 'Camila', role: 'architect', projectCount: 1, projects: [], needsAction: false },
  { id: 'sem-responsavel', name: 'Sem responsável no Fluxo do Projeto', role: null, projectCount: 2, projects: [], needsAction: true },
]
const atividades = [
  a({ collaborator_id: 'c2', end_date: '2026-12-01' }),
  a({ collaborator_id: 'c2', end_date: '2026-12-20' }),
  a({ collaborator_id: 'c2', end_date: '2026-12-20' }),
  a({ collaborator_id: 'c1', end_date: '2026-12-20' }),
  a({ collaborator_id: 'c3', end_date: '2026-12-20' }),
  a({ collaborator_id: 'c4', status: 'completed', completed_at: '2026-12-02T12:00:00Z' }),
  a({ collaborator_id: null }),
]
const cap = teamCapacity(pessoas, loads, atividades, dez.current)
caso('C1  mais abertas primeiro, empate por projetos; sem nada fica de fora; balde no fim', ['Camila', 'Rafael', 'Tiago', 'Sem responsável no Fluxo do Projeto'], cap.map((r) => r.load.name))
caso('C2  abertas e atrasadas', [[3, 1], [1, 0], [1, 0]], cap.slice(0, 3).map((r) => [r.open, r.late]))
caso('C3  pessoa sem projeto entra com 0 projetos', 0, cap[2].load.projectCount)

console.log('\nDistribuição por fase\n')
const fases = phaseBars([
  { phase: 'a', label: 'Não iniciado', count: 2 },
  { phase: 'b', label: 'Briefing', count: 1 },
  { phase: 'c', label: 'Layout', count: 0 },
  { phase: 'd', label: 'Anteprojeto', count: 2 },
  { phase: 'e', label: 'Em Obra', count: 0 },
])
caso('D1  maior primeiro, empate na ordem do quadro', ['Não iniciado', 'Anteprojeto', 'Briefing'], fases.bars.map((b) => b.label))
caso('D2  fases sem projeto para a nota', ['Layout', 'Em Obra'], fases.empty)

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
