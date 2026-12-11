import { Briefcase } from 'lucide-react'
import type { Guide } from '../types'

export const dashboardCommercialGuide: Guide = {
  title: 'Painel Comercial',
  icon: Briefcase,
  menu: 'dashboard_commercial',
  page: 'DashboardComercial',
  purpose:
    'O desempenho comercial: o funil de agora, comparado a 30 dias atrás, e o resultado do período escolhido.',
  tasks: [
    {
      title: 'Escolher o período',
      steps: [
        'O botão de período fica ao lado do título e começa em Este mês. Escolha Hoje, Ontem, Últimos 7, 15 ou 30 dias, Este mês, Mês anterior ou Personalizado; num mês, as setas ‹ › andam um mês.',
        'O período muda só o bloco Resultado: Ganhas, Perdidas, Taxa de conversão, Tempo médio de fechamento e o gráfico Ganho x perdido. O título do bloco diz o período, por exemplo Resultado de dezembro/2026.',
        'O bloco Funil agora mostra o funil de hoje e não depende do período.',
      ],
    },
    {
      title: 'Ler o funil de agora',
      steps: [
        'Os cartões mostram Negociações ativas, Valor em negociação, Ticket médio e Em risco, que são as de prazo vencido.',
        'A seta compara com o funil de 30 dias atrás. Enquanto o histórico do funil ainda não cobre essa data, aparece "sem base".',
        'Negociações ativas, Valor em negociação e Em risco abrem a lista das negociações ao clicar.',
        'Funil por etapa mostra quantas negociações ativas e quanto valor há em cada etapa. Clicar na etapa abre a lista dela.',
        'Entre as barras, o percentual diz quantas negociações avançaram para a etapa seguinte nos últimos 12 meses. Com menos de 5 negociações na etapa, aparece "amostra pequena" no lugar do percentual.',
      ],
    },
    {
      title: 'Achar os gargalos',
      steps: [
        'Negociações paradas +30 dias lista as negociações ativas sem movimentação há mais de 30 dias, com cliente, responsável, etapa e valor.',
        'O nome do cliente abre a ficha dele no CRM, se você tem acesso ao CRM.',
        { t: 'Clicar na linha abre a tela de Negociações.', needs: 'pipeline' },
      ],
    },
    {
      title: 'Ver o resultado do período',
      steps: [
        'Ganhas e Perdidas mostram a quantidade e o valor fechados no período. Os dois abrem a lista ao clicar.',
        'Taxa de conversão é ganhas sobre finalizadas. Tempo médio de fechamento conta os dias da entrada no funil ao ganho.',
        'Em Este mês, a seta compara com o mesmo período do mês anterior: de 1 a 10 contra 1 a 10. Num mês passado, mês inteiro contra mês inteiro. Nos outros recortes, com o período anterior do mesmo tamanho (vs. os 7 dias anteriores, por exemplo).',
        'Sem nenhum fechamento no período, a taxa e o tempo aparecem como "—".',
        'Ganho x perdido mostra o valor ganho e o perdido dos 6 meses que terminam no mês do período. O mês em andamento leva um asterisco.',
      ],
    },
  ],
  links: [
    { key: 'pipeline', why: 'Onde as negociações andam no funil.' },
    { key: 'dashboard_overview', why: 'As negociações paradas e os contratos fechados no período, ao lado do financeiro.' },
  ],
  tour: [
    {
      target: 'commercial-period',
      title: 'Escolher o período',
      body: 'Começa em Este mês. O período muda só o Resultado. O Funil agora não depende dele.',
    },
    {
      target: 'commercial-funnel',
      title: 'O funil de agora',
      body: 'Negociações ativas, valor em negociação, ticket médio e as em risco, de prazo vencido, comparados a 30 dias atrás. Clique no cartão para ver a lista.',
    },
    {
      target: 'commercial-stages',
      title: 'Funil por etapa',
      body: 'Quantas negociações e quanto valor há em cada etapa e, entre as barras, quantas avançaram para a seguinte nos últimos 12 meses.',
    },
    {
      target: 'commercial-stalled',
      title: 'Negociações paradas',
      body: 'As negociações sem movimentação há mais de 30 dias, com cliente, responsável, etapa e valor.',
    },
    {
      target: 'commercial-client',
      title: 'Abrir o cliente',
      body: 'O nome do cliente abre a ficha dele no CRM, se você tem acesso ao CRM.',
    },
    {
      target: 'commercial-result',
      title: 'Resultado do período',
      body: 'Ganhas, perdidas, Taxa de conversão e Tempo médio de fechamento do período escolhido, comparados ao período anterior (em Este mês, ao mesmo período do mês anterior).',
    },
    {
      target: 'commercial-history',
      title: 'Ganho x perdido',
      body: 'O valor ganho e o perdido em cada um dos 6 meses que terminam no mês do período.',
    },
  ],
}
