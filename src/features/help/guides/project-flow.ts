import { CheckSquare } from 'lucide-react'
import type { Guide } from '../types'

export const projectFlowGuide: Guide = {
  title: 'Fluxo do Projeto',
  icon: CheckSquare,
  menu: 'project_flow',
  page: 'Tasks',
  purpose:
    'O quadro com os cartões de cada projeto por fase. É aqui que se define o responsável operacional.',
  tasks: [
    {
      title: 'Ler o quadro',
      steps: [
        'Cada coluna é uma etapa do projeto.',
        'No campo Buscar, digite o título da tarefa ou o nome do projeto. Não precisa de acento.',
        'O botão de período recorta pelo prazo do cartão: Hoje, Próximos 7 dias, Este mês, Personalizado e outros. O padrão é Todo o período; com outro recorte, cartão sem prazo sai.',
        'Em Filtros, escolha o Responsável e o Projeto. Cada filtro ativo aparece embaixo, com um X para tirar. O endereço da página guarda tudo.',
        'O ponto vermelho antes do título marca prioridade alta. A borda vermelha à esquerda marca prazo vencido.',
        'Cartão com status operacional mostra o status no lugar da data e não fica vermelho por atraso.',
        'Clique no cartão para abrir o detalhe, com Descrição, Objetivos, Atividade, responsável e prazos.',
        'O menu de três pontos do cartão tem atalho para o Diário do Projeto.',
        'No Diário, o Resumo tem o botão de período (padrão Todo o período). Timeline, Obra e Pendências têm Buscar, Filtros (tipo ou categoria) e os botões de situação com a contagem de cada uma.',
      ],
      note: 'O cartão inicial de cada projeto nasce quando o contrato é aprovado, em Contratos & Propostas.',
    },
    {
      title: 'Andar com o cartão pelas etapas',
      edit: true,
      steps: [
        'Arraste o cartão para a coluna da próxima etapa.',
        'Para avançar, os objetivos obrigatórios (com *) da etapa atual precisam estar marcados. Se faltar algum, o aviso vermelho do topo lista o que falta.',
        'Voltar para uma etapa anterior nunca é bloqueado.',
        'Ao mudar de etapa, os objetivos da nova etapa entram sozinhos no cartão.',
        'Soltar em Finalizado conclui a tarefa.',
      ],
    },
    {
      title: 'Definir o responsável operacional',
      edit: true,
      steps: [
        'No menu de três pontos do cartão, abra Alterar Responsável e escolha a pessoa.',
        'Ou, no detalhe do cartão, clique em Responsável.',
        'O responsável passa a ver o projeto em Minhas Atividades, no cartão Meus Projetos (Responsável).',
      ],
    },
    {
      title: 'Cuidar dos objetivos da etapa',
      edit: true,
      steps: [
        'No detalhe do cartão, marque o objetivo quando ele estiver feito.',
        'Cada objetivo pode ter prazo próprio e responsável próprio.',
        'Adicionar objetivo, no fim da lista, cria mais um nesta etapa. Objetivo que não é obrigatório pode ser removido no X.',
        'Título e Descrição se editam clicando neles. Todos os campos abre o formulário completo da tarefa.',
      ],
      note: 'Excluir tarefa só aparece para o Diretor.',
    },
    {
      title: 'Revisar os ambientes',
      edit: true,
      steps: [
        'Nas etapas que mostram os ambientes do projeto, cada objetivo de ambiente tem o botão Revisar.',
        'Clique em Revisar e escolha o resultado. As opções de cada etapa são definidas em Configurações.',
        'O selo fica no objetivo, com quem marcou e quando. Clique nele para trocar a marca ou em Limpar revisão.',
        'Marcar a revisão não conclui o objetivo: é o check que libera a etapa.',
      ],
    },
  ],
  links: [
    { key: 'projects', why: 'A lista dos projetos, com cliente e status.' },
    { key: 'my_activities', why: 'Onde o responsável acompanha os seus projetos.' },
    { key: 'contracts', why: 'A aprovação do contrato cria o cartão inicial.' },
    { key: 'settings', why: 'As etapas do quadro e os botões de revisão dos ambientes.' },
  ],
  tour: [
    {
      target: 'flow-search',
      title: 'Buscar',
      body: 'Busque pelo título da tarefa ou pelo nome do projeto, sem se preocupar com acentos.',
    },
    {
      target: 'flow-period',
      title: 'O período',
      body: 'Recorte pelo prazo do cartão: Hoje, Próximos 7 dias, Este mês ou o intervalo que quiser.',
    },
    {
      target: 'flow-filters',
      title: 'Filtrar o quadro',
      body: 'Em Filtros, mostre só os cartões de um responsável ou de um projeto.',
    },
    {
      target: 'flow-column',
      title: 'Etapas',
      body: 'Cada coluna é uma etapa do projeto. O número diz quantos cartões estão nela.',
    },
    {
      target: 'flow-card',
      title: 'Abrir o cartão',
      body: 'Clique para ver Descrição, Objetivos, responsável e prazos. O ponto vermelho marca prioridade alta; a borda vermelha, prazo vencido.',
    },
    {
      target: 'flow-move',
      edit: true,
      title: 'Andar pelas etapas',
      body: 'Arraste o cartão para a próxima coluna. Para avançar, os objetivos obrigatórios (com *) precisam estar marcados. Voltar nunca é bloqueado.',
    },
    {
      target: 'flow-card-menu',
      edit: true,
      title: 'Atalhos do cartão',
      body: 'No menu de três pontos ficam Alterar Responsável, o status operacional e o atalho para o Diário do Projeto.',
    },
    {
      target: 'flow-responsible',
      title: 'Responsável operacional',
      body: 'A foto é o responsável do cartão. Ele acompanha o projeto em Minhas Atividades.',
    },
  ],
}
