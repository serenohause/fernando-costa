import { LayoutDashboard } from 'lucide-react'
import type { Guide } from '../types'

export const dashboardOverviewGuide: Guide = {
  title: 'Visão Geral',
  icon: LayoutDashboard,
  menu: 'dashboard_overview',
  page: 'Dashboard',
  purpose:
    'Como está o escritório hoje: o que precisa de atenção, o dinheiro do mês, o comercial, os projetos e as entregas.',
  tasks: [
    {
      title: 'Escolher o mês',
      steps: [
        'Na tela, o título é Visão Geral. O seletor de mês fica ao lado do título.',
        'O mês muda Dinheiro do mês, Fluxo de caixa e Comercial do mês.',
        'A faixa de atenção do topo, Projetos por etapa e Próximas entregas · 15 dias não dependem do mês.',
      ],
    },
    {
      title: 'Ver o que precisa de atenção',
      steps: [
        'A faixa do topo tem três itens: Contas em atraso, Projetos em risco e Negociações paradas +30 dias.',
        'Cada item diz o estado em palavra: Crítico, Atenção ou Em dia.',
        'Contas em atraso conta todas as parcelas a receber vencidas e não pagas, com o valor somado.',
        'Projetos em risco são os projetos ativos com alguma tarefa atrasada no Fluxo do Projeto.',
        'Clicar no item abre a tela de onde o número vem, se você tem acesso a ela.',
      ],
    },
    {
      title: 'Ler o dinheiro do mês',
      steps: [
        'Recebido soma o que vence no mês em Recebíveis e já foi recebido. Previsto soma tudo o que vence no mês, recebido ou não.',
        'Pago soma o que vence no mês em Pagamentos e já foi pago. Resultado é o Recebido menos o Pago.',
        'No mês em andamento, a seta compara com o mesmo período do mês anterior: de 1 a 10 contra 1 a 10. Num mês passado, mês inteiro contra mês inteiro. O Previsto compara sempre o mês inteiro.',
        'Seta verde é melhora, vermelha é piora. Em Pago, cair é melhora.',
        'Fluxo de caixa mostra o Recebido e o Pago dos últimos 6 meses. O mês em andamento leva um asterisco.',
      ],
    },
    {
      title: 'Acompanhar comercial, projetos e entregas',
      steps: [
        'Comercial do mês conta os contratos aprovados com assinatura no mês, o valor deles e a conversão das negociações fechadas no mês.',
        'Projetos por etapa divide os projetos em Não iniciado, Em andamento e Finalizado. Cada projeto conta em um só.',
        'Próximas entregas · 15 dias lista as tarefas ainda não concluídas com prazo nos próximos 15 dias. O número ao lado conta todas; a lista mostra até dez.',
        'Quando faltam 3 dias ou menos, o prazo ganha um aviso.',
        { t: 'Clicar na entrega abre o Fluxo do Projeto com a tarefa em destaque.', needs: 'project_flow' },
      ],
    },
  ],
  links: [
    { key: 'receivables', why: 'De onde vêm o recebido, o previsto e as contas em atraso.' },
    { key: 'payables', why: 'De onde vem o pago.' },
    { key: 'contracts', why: 'Os contratos fechados no mês.' },
    { key: 'pipeline', why: 'As negociações paradas e a conversão.' },
    { key: 'project_flow', why: 'As tarefas das próximas entregas.' },
  ],
  tour: [
    {
      target: 'overview-month',
      title: 'Escolher o mês',
      body: 'O mês muda Dinheiro do mês, Fluxo de caixa e Comercial do mês. Os outros blocos não dependem dele.',
    },
    {
      target: 'overview-overdue',
      title: 'Precisa de atenção',
      body: 'Contas em atraso conta todas as parcelas a receber vencidas e não pagas. Ao lado ficam Projetos em risco e Negociações paradas. Clicar abre a tela de origem.',
    },
    {
      target: 'overview-finance',
      title: 'Dinheiro do mês',
      body: 'Recebido, Previsto, Pago e Resultado. A seta compara com o mesmo período do mês anterior.',
    },
    {
      target: 'overview-commercial',
      title: 'Comercial do mês',
      body: 'Contratos fechados, valor fechado e conversão do mês.',
    },
    {
      target: 'overview-stages',
      title: 'Projetos por etapa',
      body: 'Não iniciado, Em andamento e Finalizado. Cada projeto conta em um só.',
    },
    {
      target: 'overview-deliveries',
      title: 'Próximas entregas',
      body: 'Tarefas com prazo nos próximos 15 dias. Quando faltam 3 dias ou menos, o prazo ganha um aviso.',
    },
  ],
}
