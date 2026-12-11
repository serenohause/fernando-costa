import { LayoutDashboard } from 'lucide-react'
import type { Guide } from '../types'

export const dashboardOverviewGuide: Guide = {
  title: 'Visão Geral',
  icon: LayoutDashboard,
  menu: 'dashboard_overview',
  page: 'Dashboard',
  purpose:
    'Como está o escritório hoje: o que precisa de atenção, o dinheiro do período, o comercial, os projetos e as entregas.',
  tasks: [
    {
      title: 'Escolher o período',
      steps: [
        'Na tela, o título é Visão Geral. O botão de período fica ao lado do título e começa em Este mês.',
        'Clique nele para escolher Hoje, Ontem, Últimos 7, 15 ou 30 dias, Este mês, Mês anterior ou Personalizado. Num mês, as setas ‹ › andam um mês para trás ou para a frente.',
        'O período muda o Dinheiro, o Fluxo de caixa e o Comercial. Com um mês escolhido, os blocos se chamam Dinheiro do mês e Comercial do mês; com outro recorte, Dinheiro do período e Comercial do período.',
        'A faixa de atenção do topo, Projetos por etapa e Próximas entregas · 15 dias não dependem do período.',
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
      title: 'Ler o dinheiro do período',
      steps: [
        'Recebido soma o que vence no período em Recebíveis e já foi recebido. Previsto soma tudo o que vence no período, recebido ou não.',
        'Pago soma o que vence no período em Pagamentos e já foi pago. Resultado é o Recebido menos o Pago.',
        'Em Este mês, a seta compara com o mesmo período do mês anterior: de 1 a 10 contra 1 a 10. Num mês passado, mês inteiro contra mês inteiro. O Previsto do mês compara sempre o mês inteiro.',
        'Nos outros recortes, a seta compara com o período anterior do mesmo tamanho: Últimos 7 dias contra os 7 dias antes deles, e a tela escreve "vs. os 7 dias anteriores".',
        'Seta verde é melhora, vermelha é piora. Em Pago, cair é melhora.',
        'Fluxo de caixa mostra o Recebido e o Pago dos 6 meses que terminam no mês do período. O mês em andamento leva um asterisco.',
      ],
    },
    {
      title: 'Acompanhar comercial, projetos e entregas',
      steps: [
        'Comercial conta os contratos aprovados com assinatura no período, o valor deles e a conversão das negociações fechadas no período.',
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
    { key: 'contracts', why: 'Os contratos fechados no período.' },
    { key: 'pipeline', why: 'As negociações paradas e a conversão.' },
    { key: 'project_flow', why: 'As tarefas das próximas entregas.' },
  ],
  tour: [
    {
      target: 'overview-period',
      title: 'Escolher o período',
      body: 'Começa em Este mês. O período muda o Dinheiro, o Fluxo de caixa e o Comercial. Os outros blocos não dependem dele.',
    },
    {
      target: 'overview-overdue',
      title: 'Precisa de atenção',
      body: 'Contas em atraso conta todas as parcelas a receber vencidas e não pagas. Ao lado ficam Projetos em risco e Negociações paradas. Clicar abre a tela de origem.',
    },
    {
      target: 'overview-finance',
      title: 'Dinheiro do período',
      body: 'Recebido, Previsto, Pago e Resultado. Em Este mês, a seta compara com o mesmo período do mês anterior; nos outros recortes, com o período anterior do mesmo tamanho.',
    },
    {
      target: 'overview-commercial',
      title: 'Comercial do período',
      body: 'Contratos fechados, valor fechado e conversão do período.',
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
