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
        'Clicar num item abre, numa janela, a lista por trás do número.',
        'Na janela, lista com mais de 5 itens tem busca, menus para filtrar (status, responsável, projeto e outros, com a contagem de cada opção) e Ordenar. No celular, tudo fica no botão Filtros.',
        'A tecla / leva à busca; seta para baixo num menu abre o menu. Esc fecha o menu, depois limpa a busca, depois fecha a janela. Voltar devolve a lista como estava.',
        '"Ver na tela de…", no rodapé, leva a busca e os filtros que a tela de destino entende.',
      ],
    },
    {
      title: 'Ler o dinheiro do período',
      steps: [
        'Recebido soma o que foi recebido no período, pela data de pagamento, mesmo que a parcela vença em outro mês. Vencendo no mês soma tudo o que vence no período, recebido ou não. Não é o Previsto de Recebíveis, que conta só o que ainda não foi pago nem venceu.',
        'Pago soma o que foi pago no período, pela data de pagamento. Resultado é o Recebido menos o Pago.',
        'Em Este mês, a seta compara com o mesmo período do mês anterior: de 1 a 10 contra 1 a 10. Num mês passado, mês inteiro contra mês inteiro. O Vencendo no mês compara sempre o mês inteiro.',
        'Nos outros recortes, a seta compara com o período anterior do mesmo tamanho: Últimos 7 dias contra os 7 dias antes deles, e a tela escreve "vs. os 7 dias anteriores".',
        'Seta verde é melhora, vermelha é piora. Em Pago, cair é melhora.',
        'Clicar em Recebido, Vencendo no mês ou Pago abre a lista de contas que somam o número. Resultado é uma conta, e não abre lista.',
        'Fluxo de caixa mostra o Recebido e o Pago dos 6 meses que terminam no mês do período, cada um no mês do pagamento, em duas linhas. A faixa entre elas é o resultado. O mês em andamento leva um asterisco e sai tracejado. Clicar num ponto abre as contas dele. O botão Tabela mostra os mesmos números em tabela.',
      ],
    },
    {
      title: 'Acompanhar comercial, projetos e entregas',
      steps: [
        'Comercial conta os contratos assinados no período (menos os em negociação e os rescindidos), o valor deles e a conversão das negociações fechadas no período.',
        'Clicar em Contratos fechados ou em Valor fechado abre a lista dos contratos. Clicar em Conversão abre as negociações ganhas e perdidas do período.',
        'Projetos por etapa divide os projetos em Não iniciado, Em andamento e Finalizado. Cada projeto conta em um só. Clicar numa etapa abre a lista dos projetos dela.',
        'Próximas entregas · 15 dias lista as tarefas ainda não concluídas com prazo nos próximos 15 dias. O número ao lado conta todas; a lista mostra até dez.',
        'Quando faltam 3 dias ou menos, o prazo ganha um aviso.',
        'Clicar na entrega abre a tarefa numa janela; clicar no nome do projeto abre o projeto.',
      ],
    },
  ],
  links: [
    { key: 'receivables', why: 'De onde vêm o recebido, o que vence no mês e as contas em atraso.' },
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
      body: 'Contas em atraso conta todas as parcelas a receber vencidas e não pagas. Ao lado ficam Projetos em risco e Negociações paradas. Clicar abre a lista por trás do número.',
    },
    {
      target: 'overview-finance',
      title: 'Dinheiro do período',
      body: 'Recebido, Vencendo no mês, Pago e Resultado. Em Este mês, a seta compara com o mesmo período do mês anterior; nos outros recortes, com o período anterior do mesmo tamanho. Clique no número para ver as contas.',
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
