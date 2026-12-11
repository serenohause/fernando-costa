import { TrendingUp } from 'lucide-react'
import type { Guide } from '../types'

export const dashboardExecutiveGuide: Guide = {
  title: 'Painel Executivo',
  icon: TrendingUp,
  menu: 'dashboard_executive',
  page: 'DashboardExecutivo',
  purpose:
    'A entrega anda e o time aguenta? Alertas, projetos que precisam de atenção, carga de cada pessoa, fases, progresso e produtividade.',
  tasks: [
    {
      title: 'Usar o período e os filtros do topo',
      steps: [
        'Ao lado do título ficam o botão de período, que começa em Este mês, e o botão Filtros.',
        'No período, escolha Hoje, Ontem, Últimos 7, 15 ou 30 dias, Este mês, Mês anterior ou Personalizado. Num mês, as setas ‹ › andam um mês para trás ou para a frente.',
        'Em Filtros ficam Projeto e Colaborador. Eles valem para o painel inteiro e aparecem como etiquetas embaixo do título; o X da etiqueta tira o filtro.',
        'Projetos são sempre o estado de agora: o período não muda Em risco, Bloqueados, Aguardando cliente, Precisa de atenção, a coluna de projetos, as fases nem o progresso.',
        'O período muda as atividades. Num período que chega a hoje, atrasadas e abertas são as de hoje. Num período que já terminou, são as do último dia dele, e a tela escreve o dia (por exemplo, em 30/11).',
      ],
    },
    {
      title: 'Ler a faixa de alerta',
      steps: [
        'Em risco são projetos ativos com alguma tarefa atrasada no Fluxo do Projeto. Bloqueados têm item obrigatório pendente. Aguardando cliente têm tarefa aberta com esse status.',
        'Atividades atrasadas contam as atividades com prazo vencido e não concluídas.',
        'Cada item diz o estado em palavra: Crítico, Atenção ou Em dia.',
        'Clique no item para ver a lista. Atividades atrasadas abre as atividades, com o projeto de cada uma; os outros abrem os projetos.',
        'Se você não vê as atividades de todos em Atividades, o item diz Minhas atividades atrasadas e conta só as suas.',
      ],
    },
    {
      title: 'Ver o que precisa de atenção',
      steps: [
        'A tabela Precisa de atenção lista os projetos em risco ou bloqueados, com fase, situação, motivo, responsável e há quantos dias estão parados.',
        'O motivo vem do sistema: itens obrigatórios pendentes, tarefas atrasadas e entrega nos próximos 3 dias.',
        'Parado há conta os dias desde a última mudança no projeto, nas tarefas ou nos objetivos dele.',
        'Clique na linha para abrir o projeto numa janela. O nome do cliente abre o cliente.',
      ],
    },
    {
      title: 'Ver a carga de cada pessoa',
      steps: [
        'Capacidade do time mostra, para cada Arquiteto, Estagiário ou Coordenador, os projetos, as atividades abertas e as atrasadas. O mais carregado vem primeiro.',
        'A parte vermelha da barra são as atrasadas.',
        'Clique na pessoa para abrir a ficha dela numa janela, com as atividades abertas, as em atraso e os projetos.',
        'A linha Sem responsável no Fluxo do Projeto junta os projetos sem ninguém; clicar abre a lista deles. O responsável se define no card do Fluxo do Projeto.',
      ],
    },
    {
      title: 'Acompanhar fases e progresso',
      steps: [
        'Distribuição por fase mostra só as fases com projeto, da maior para a menor. As fases vazias ficam na nota embaixo. Clique numa fase para ver os projetos.',
        'Progresso dos projetos mostra o progresso médio e quantos estão abaixo de 30% ou acima de 80%. Clique nesses números para ver a lista. As duas marcas em cada barra ficam em 30% e 80%.',
        'A lista vem do menor progresso para o maior. Clique num projeto para abri-lo.',
      ],
    },
    {
      title: 'Ler a produtividade',
      steps: [
        'No fim da tela: Em andamento, Concluídas no período e Produtividade (das atividades com prazo no período, quantas foram concluídas).',
        'Em Este mês, a seta compara com o mesmo período do mês anterior. Num mês passado, com o mês anterior inteiro. Nos outros recortes, com o período anterior do mesmo tamanho (por exemplo, vs. os 7 dias anteriores).',
      ],
    },
  ],
  links: [
    { key: 'project_flow', why: 'Onde se define o responsável e se avança cada fase.' },
    { key: 'activities', why: 'As atividades contadas nos alertas, na capacidade e na produtividade.' },
    { key: 'productivity', why: 'O detalhe das atividades concluídas, por pessoa e por projeto.' },
  ],
  tour: [
    {
      target: 'executive-period',
      title: 'Escolher o período',
      body: 'Começa em Este mês. O período muda só as atividades; projetos são sempre o estado de agora.',
    },
    {
      target: 'executive-filters',
      title: 'Filtros',
      body: 'Projeto e Colaborador valem para o painel inteiro.',
    },
    {
      target: 'executive-projects',
      title: 'Alertas',
      body: 'Em risco, Bloqueados, Aguardando cliente e Atividades atrasadas. Clique no item para ver a lista: as atividades, em Atividades atrasadas; os projetos, nos outros.',
    },
    {
      target: 'executive-attention',
      title: 'Precisa de atenção',
      body: 'Os projetos em risco ou bloqueados, com o motivo e há quantos dias estão parados. O mais parado vem primeiro.',
    },
    {
      target: 'executive-team',
      title: 'Capacidade do time',
      body: 'Projetos, atividades abertas e atrasadas de cada pessoa. Clique na pessoa para abrir a ficha dela.',
    },
    {
      target: 'executive-phases',
      title: 'Distribuição por fase',
      body: 'Só as fases com projeto. Clique numa fase para ver os projetos dela.',
    },
    {
      target: 'executive-progress',
      title: 'Progresso dos projetos',
      body: 'O progresso médio, e quantos estão abaixo de 30% e acima de 80%. Clique no número para ver a lista.',
    },
    {
      target: 'executive-list',
      title: 'Do menor progresso para o maior',
      body: 'Cada projeto com fase, responsável e percentual.',
    },
    {
      target: 'executive-activities',
      title: 'Produtividade',
      body: 'Em andamento, concluídas e produtividade do período, comparadas com o período anterior (em Este mês, com o mesmo período do mês anterior).',
    },
  ],
}
