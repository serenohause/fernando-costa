// O histórico do cartão, em português (migration 0104).
//
// COMO RODAR
//   npm run test:task-events

import { describeTaskEvent, describeTaskHistory, orderTaskEvents } from '../src/features/projects/task-events.ts'

let passed = 0
let failed = 0
function eq(name, esperado, observado) {
  if (esperado === observado) { passed += 1; console.log(`PASS  ${name}`) }
  else { failed += 1; console.log(`FAIL  ${name}\n        esperado=${JSON.stringify(esperado)}\n        observado=${JSON.stringify(observado)}`) }
}

console.log('\nHistórico do cartão\n')
eq('1  criação', 'criou a tarefa', describeTaskEvent('task_created', { title: 'Projeto executivo' }))
eq('2  objetivo concluído', 'concluiu o objetivo “Emitir RRT”', describeTaskEvent('objective_completed', { title: 'Emitir RRT' }))
eq('3  objetivo reaberto', 'reabriu o objetivo “Emitir RRT”', describeTaskEvent('objective_reopened', { title: 'Emitir RRT' }))
eq('4  semeadura vira uma linha', 'criou 11 objetivos da etapa', describeTaskEvent('objectives_seeded', { count: 11 }))
eq('5  prazo posto', 'mudou o prazo de sem prazo para 30/09/2026', describeTaskEvent('due_date_changed', { from: null, to: '2026-09-30' }))
eq('6  prazo tirado', 'mudou o prazo de 30/09/2026 para sem prazo', describeTaskEvent('due_date_changed', { from: '2026-09-30', to: null }))
eq('7  etapa', 'moveu de “Layout” para “Perspectivas”', describeTaskEvent('phase_changed', { from: 'Layout', to: 'Perspectivas' }))
eq('8  responsável', 'passou a tarefa para Camila Nogueira', describeTaskEvent('responsible_changed', { from: null, to: 'Camila Nogueira' }))
eq('9  responsável removido', 'tirou o responsável da tarefa', describeTaskEvent('responsible_changed', { from: 'Camila', to: null }))
eq('10 status marcado', 'marcou o status “Em Revisão”', describeTaskEvent('operational_tag_changed', { from: null, to: 'Em Revisão' }))
eq('11 status tirado', 'tirou o status “Em Revisão”', describeTaskEvent('operational_tag_changed', { from: 'Em Revisão', to: null }))
eq('12 responsável do objetivo', 'pôs Larissa no objetivo “Planta”', describeTaskEvent('objective_assignee_added', { title: 'Planta', person: 'Larissa' }))
eq('13 prioridade', 'mudou a prioridade para Alta', describeTaskEvent('priority_changed', { from: 'medium', to: 'high' }))
eq('14 evento desconhecido não some', 'registrou uma alteração', describeTaskEvent('coisa_nova', {}))
eq('15 detalhes nulos não quebram', 'alterou a descrição', describeTaskEvent('description_changed', null))

console.log('\nMovimentações e ordem no mesmo instante\n')
{
  const T1 = '2026-12-01T10:00:00.000000+00:00'
  const T2 = '2026-12-04T09:30:00.000000+00:00'
  const T3 = '2026-12-09T18:30:00.000000+00:00'
  const T4 = '2026-12-10T08:00:00.000000+00:00'
  const ev = (id, kind, details, created_at) => ({ id, kind, details, created_at })
  // O banco devolve o mesmo instante em qualquer ordem.
  const bagunca = [
    ev('a', 'status_changed', { from: 'not_started', to: 'in_progress' }, T1),
    ev('b', 'operational_tag_changed', { from: 'Em Revisão', to: null }, T1),
    ev('c', 'phase_changed', { from: 'Não iniciado', to: 'Briefing' }, T1),
  ]
  eq('16 desempate pela ordem do gatilho', 'b,c,a', orderTaskEvents(bagunca).map((e) => e.id).join(','))
  eq('17 desempate não depende da chegada', 'b,c,a', orderTaskEvents(bagunca.slice().reverse()).map((e) => e.id).join(','))

  const ctx = { currentPhaseLabel: 'Layout', finishedLabel: 'Finalizado' }
  // Briefing → Layout, concluiu em Layout, reabriu em Layout.
  const hist = [
    ev('r', 'status_changed', { from: 'completed', to: 'in_progress' }, T4),
    ev('k', 'status_changed', { from: 'in_progress', to: 'completed' }, T3),
    ev('p', 'phase_changed', { from: 'Briefing', to: 'Layout' }, T2),
    ...bagunca,
  ]
  const linhas = describeTaskHistory(hist, ctx)
  const txt = (id) => linhas.find((l) => l.entry.id === id)?.text
  eq('18 conclusão vira movimento', 'moveu de “Layout” para “Finalizado”', txt('k'))
  eq('19 reabrir vira movimento', 'moveu de “Finalizado” para “Layout”', txt('r'))
  eq('20 etapa segue igual', 'moveu de “Briefing” para “Layout”', txt('p'))
  eq('21 sair de Não iniciado continua situação', 'mudou a situação para Em andamento', txt('a'))
  eq('22 realce marca as movimentações', 'r,k,p,c', linhas.filter((l) => l.move).map((l) => l.entry.id).join(','))

  // Concluída em Perspectivas, reaberta soltando em Layout: um UPDATE, duas linhas do gatilho.
  const reabreOutra = [
    ev('s', 'status_changed', { from: 'completed', to: 'in_progress' }, T4),
    ev('f', 'phase_changed', { from: 'Perspectivas', to: 'Layout' }, T4),
    ev('k2', 'status_changed', { from: 'in_progress', to: 'completed' }, T3),
  ]
  const l2 = describeTaskHistory(reabreOutra, ctx)
  eq('23 reabrir em outra etapa vira uma linha', 'moveu de “Finalizado” para “Layout”', l2[0].text)
  eq('24 ... e o phase_changed do mesmo instante some', 2, l2.length)
  eq('25 conclusão antes dela foi em Perspectivas', 'moveu de “Perspectivas” para “Finalizado”', l2[1].text)

  // Sem etapa atual conhecida.
  const semEtapa = describeTaskHistory([ev('x', 'status_changed', { from: 'in_progress', to: 'completed' }, T3)], { currentPhaseLabel: null, finishedLabel: 'Finalizado' })
  eq('26 conclusão sem etapa conhecida', 'moveu para “Finalizado”', semEtapa[0].text)
  const reabreSem = describeTaskHistory([ev('y', 'status_changed', { from: 'completed', to: 'in_progress' }, T3)], { currentPhaseLabel: null, finishedLabel: 'Finalizado' })
  eq('27 reabrir sem etapa conhecida fica como era', 'mudou a situação para Em andamento', reabreSem[0].text)
}

console.log(`\n${passed}/${passed + failed} casos passaram.`)
if (failed > 0) process.exit(1)
