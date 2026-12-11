import { ChartColumn } from 'lucide-react'
import type { Guide } from '../types'

/* Sem `page` e sem `menu`, de propósito: a rota não tem item na barra, como no
   original. Decisão pendente do usuário (protótipo, pergunta 6). */
export const productivityGuide: Guide = {
  title: 'Relatório de Produtividade',
  icon: ChartColumn,
  special: 'productivity',
  purpose:
    'Análise de desempenho e métricas de execução, por colaborador e por projeto. Não tem item na barra lateral.',
  tasks: [
    {
      title: 'Abrir o relatório',
      steps: [
        'O relatório não tem item na barra lateral. Abra pelo endereço do sistema seguido de /RelatorioProdutividade.',
        'Ele abre para quem edita Atividades. Para os demais, a tela mostra "Acesso restrito a gestores".',
      ],
    },
    {
      title: 'Escolher o recorte',
      steps: [
        'No alto, à direita do título, o botão de período começa em Este mês. As opções são Hoje, Ontem, Últimos 7, 15 e 30 dias, Este mês, Mês anterior, Todo o período e Personalizado. Num mês, as setas ‹ › andam mês a mês.',
        'Em Personalizado, escolha os dias De e Até no calendário ou digite as datas.',
        'O período olha a data em que a atividade foi concluída.',
        'No campo Buscar, digite parte do título da atividade. Não precisa de acento.',
        'Em Filtros, escolha Colaborador, Projeto e Prioridade. Cada filtro ativo aparece embaixo, com um X para tirar. O endereço da página guarda tudo.',
      ],
    },
    {
      title: 'Ler os números',
      steps: [
        'Só entram atividades concluídas que passaram por Começar agora e Concluir.',
        'Os cartões mostram Total de Atividades, Tempo Total, Tempo Médio e Taxa de Atraso. Clique num cartão para ver a lista de atividades de que o número é feito.',
        'Atrasada é a atividade concluída depois do fim do dia da Data Término.',
      ],
    },
    {
      title: 'Ver por pessoa, por projeto ou atividade a atividade',
      steps: [
        'Ranking Colaboradores ordena as pessoas por número de atividades, com tempo total, tempo médio e taxa de atraso.',
        'Por Projeto soma atividades e tempo de cada projeto. Atividade sem projeto não entra nesta aba.',
        'Detalhamento lista cada atividade, com Tempo Execução, Conclusão e Status Prazo (No prazo ou Atrasada).',
        'Clique numa linha para abrir a ficha da pessoa, do projeto ou da atividade.',
      ],
    },
  ],
  links: [
    { key: 'activities', why: 'Onde se registra o tempo, com Começar agora e Concluir.' },
    { key: 'dashboard_executive', why: 'As mesmas atividades concluídas, ao lado dos projetos.' },
  ],
}
