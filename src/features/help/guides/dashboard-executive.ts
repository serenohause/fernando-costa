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
      title: 'Usar os filtros do topo',
      steps: [
        'Os três seletores ficam ao lado do título: o mês, Todos projetos e Todos colaboradores.',
        'Projeto e colaborador valem para o painel inteiro.',
        'Projetos são sempre o estado de agora: o mês não muda Em risco, Bloqueados, Aguardando cliente, Precisa de atenção, a coluna de projetos, as fases nem o progresso.',
        'O mês muda as atividades. No mês atual, atrasadas e abertas são as de hoje. Num mês passado, são as do último dia dele, e a tela escreve o dia (por exemplo, em 30/11).',
      ],
    },
    {
      title: 'Ler a faixa de alerta',
      steps: [
        'Em risco são projetos ativos com alguma tarefa atrasada no Fluxo do Projeto. Bloqueados têm item obrigatório pendente. Aguardando cliente têm tarefa aberta com esse status.',
        'Atividades atrasadas contam as atividades com prazo vencido e não concluídas.',
        'Cada item diz o estado em palavra: Crítico, Atenção ou Em dia.',
        'Clique no item para ver a lista dos projetos.',
        'Se você não vê as atividades de todos em Atividades, o item diz Minhas atividades atrasadas e conta só as suas.',
      ],
    },
    {
      title: 'Ver o que precisa de atenção',
      steps: [
        'A tabela Precisa de atenção lista os projetos em risco ou bloqueados, com fase, situação, motivo, responsável e há quantos dias estão parados.',
        'O motivo vem do sistema: itens obrigatórios pendentes, tarefas atrasadas e entrega nos próximos 3 dias.',
        'Parado há conta os dias desde a última mudança no projeto, nas tarefas ou nos objetivos dele.',
        { t: 'Clique na linha para abrir o projeto em Projetos.', needs: 'projects' },
      ],
    },
    {
      title: 'Ver a carga de cada pessoa',
      steps: [
        'Capacidade do time mostra, para cada Arquiteto, Estagiário ou Coordenador, os projetos, as atividades abertas e as atrasadas. O mais carregado vem primeiro.',
        'A parte vermelha da barra são as atrasadas.',
        'Clique na pessoa para abrir a lista dos projetos dela. Busque em Buscar por nome ou código... e ordene pelo seletor ao lado.',
        'A linha Sem responsável no Fluxo do Projeto junta os projetos sem ninguém. O responsável se define no card do Fluxo do Projeto.',
      ],
    },
    {
      title: 'Acompanhar fases e progresso',
      steps: [
        'Distribuição por fase mostra só as fases com projeto, da maior para a menor. As fases vazias ficam na nota embaixo. Clique numa barra para ver os projetos.',
        'Progresso dos projetos mostra o progresso médio e quantos estão abaixo de 30% ou acima de 80%. Clique nesses números para ver a lista.',
        'A lista vem do menor progresso para o maior.',
      ],
    },
    {
      title: 'Ler a produtividade',
      steps: [
        'No fim da tela: Em andamento, Concluídas no mês e Produtividade (das atividades com prazo no mês, quantas foram concluídas).',
        'No mês atual, a seta compara com o mesmo período do mês anterior. Num mês passado, com o mês anterior inteiro.',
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
      target: 'executive-filters',
      title: 'Filtros do topo',
      body: 'Projeto e colaborador valem para o painel inteiro. O mês muda só as atividades; projetos são sempre o estado de agora.',
    },
    {
      target: 'executive-projects',
      title: 'Alertas',
      body: 'Em risco, Bloqueados, Aguardando cliente e Atividades atrasadas. Clique no item para ver a lista dos projetos.',
    },
    {
      target: 'executive-attention',
      title: 'Precisa de atenção',
      body: 'Os projetos em risco ou bloqueados, com o motivo e há quantos dias estão parados. O mais parado vem primeiro.',
    },
    {
      target: 'executive-team',
      title: 'Capacidade do time',
      body: 'Projetos, atividades abertas e atrasadas de cada pessoa. Clique na pessoa para ver os projetos dela.',
    },
    {
      target: 'executive-phases',
      title: 'Distribuição por fase',
      body: 'Só as fases com projeto. Clique numa barra para ver os projetos daquela fase.',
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
      body: 'Em andamento, concluídas e produtividade do mês, comparadas com o mesmo período do mês anterior.',
    },
  ],
}
