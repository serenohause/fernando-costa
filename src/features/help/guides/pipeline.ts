import { Handshake } from 'lucide-react'
import type { Guide } from '../types'

export const pipelineGuide: Guide = {
  title: 'Pipeline',
  icon: Handshake,
  menu: 'pipeline',
  page: 'Negociacoes',
  purpose:
    'O funil de vendas: cada oportunidade anda de Lead recebido até Fechamento e termina Ganha ou Perdida.',
  tasks: [
    {
      title: 'Ler o funil',
      steps: [
        'O botão Funil mostra as negociações ativas por etapa. Ativas, Ganhas e Perdidas mostram as negociações em lista. O número de cada botão conta as negociações do recorte.',
        'No campo Buscar, digite a negociação, o cliente ou o responsável. Não precisa de acento.',
        'Clique no período para recortar pela data de entrada no funil. A tela abre em Todo o período.',
        'Clique num dos cinco números do topo para ver as negociações de que ele é feito.',
        'Clique na linha ou no cartão para abrir a ficha da negociação, com etapas, responsável e o contrato gerado.',
        'Em Filtros, escolha o Responsável, a Origem e a Faixa de valor. Negociação sem valor não entra em nenhuma faixa.',
        'Em Ganhas, os cartões do topo somam Total Ganhas, Soma Total e Ticket Médio do período escolhido.',
        'O endereço da página guarda os filtros: copie e envie para abrir a mesma lista.',
      ],
    },
    {
      title: 'Registrar uma oportunidade',
      edit: true,
      steps: [
        'Clique em Nova Oportunidade.',
        'Preencha Nome da Negociação, Tipos de Serviço e Responsável pela Negociação, que são obrigatórios.',
        'Escolha o Cliente, a Etapa do Funil e a Origem do Lead. Se a origem for Indicação, informe o Nome do Indicador.',
        'Clique em Criar Negociação.',
      ],
    },
    {
      title: 'Andar com a oportunidade no funil',
      edit: true,
      steps: [
        'No Funil, arraste o cartão para a coluna seguinte: Lead recebido, Qualificado, Proposta enviada, Em negociação, Fechamento.',
        'Arrastar só muda a etapa, inclusive para Fechamento. Não encerra a negociação.',
        'O aviso amarelo do topo lista as negociações paradas há mais de 5 dias.',
      ],
    },
    {
      title: 'Encerrar: ganha ou perdida',
      edit: true,
      steps: [
        'Em Ativas, coluna Ações: o visto verde marca como ganha, o X vermelho marca como perdida.',
        'Ganha exige cliente vinculado. O link do formulário de briefing é copiado para você enviar ao cliente, e vale 24 horas. Errou? Clique em Desfazer no próprio aviso.',
        'Perdida abre o formulário com status Perdida e a data de hoje. Escolha o Motivo da Perda e salve.',
      ],
    },
    {
      title: 'Conferir o briefing que o cliente mandou',
      steps: [
        'Clique em Conferir, no aviso azul, ou em Briefings recebidos.',
        {
          t: 'O briefing não altera o cadastro sozinho. Compare campo a campo e clique em Aplicar no que estiver certo.',
          needs: 'crm',
        },
        {
          t: 'Com tudo conferido, Gerar contrato cria o contrato em Contratos & Propostas.',
          needs: 'pipeline',
        },
      ],
    },
  ],
  links: [
    { key: 'crm', why: 'O cliente da negociação e os dados aplicados do briefing.' },
    { key: 'intake_form', why: 'O que o cliente vê ao abrir o link.' },
    { key: 'contracts', why: 'Onde nasce o contrato gerado do briefing.' },
    { key: 'dashboard_commercial', why: 'O desempenho do funil por mês.' },
  ],
  tour: [
    {
      target: 'pipeline-new',
      edit: true,
      title: 'Registrar uma oportunidade',
      body: 'Nova Oportunidade abre o formulário. Nome, Tipos de Serviço e Responsável são obrigatórios.',
    },
    {
      target: 'pipeline-stalled',
      title: 'Negociações paradas',
      body: 'O aviso amarelo lista as negociações sem movimento há mais de 5 dias.',
    },
    {
      target: 'pipeline-intake',
      title: 'Briefing a conferir',
      body: 'O briefing do cliente não altera o cadastro sozinho. Conferir abre a comparação campo a campo.',
    },
    {
      target: 'pipeline-briefings',
      title: 'Briefings recebidos',
      body: 'Todos os briefings que chegaram, inclusive os já conferidos. É dali que sai o contrato.',
    },
    {
      target: 'pipeline-search',
      title: 'Buscar',
      body: 'Procura por negociação, cliente ou responsável. Não precisa de acento.',
    },
    {
      target: 'pipeline-period',
      title: 'O período',
      body: 'Recorta pela data de entrada no funil.',
    },
    {
      target: 'pipeline-filters',
      title: 'Filtros',
      body: 'Escolha o Responsável, a Origem e a Faixa de valor.',
    },
    {
      target: 'pipeline-status',
      title: 'Funil e listas',
      body: 'Funil mostra as negociações ativas por etapa. Ativas, Ganhas e Perdidas mostram em lista. O número conta as negociações do recorte.',
    },
    {
      target: 'pipeline-chip-active',
      edit: true,
      title: 'Encerrar: ganha ou perdida',
      body: 'Em Ativas, coluna Ações: o visto marca como ganha, o X como perdida. Ganha exige cliente vinculado.',
    },
    {
      target: 'pipeline-card',
      edit: true,
      title: 'Andar no funil',
      body: 'Arraste o cartão para a coluna seguinte. Arrastar só muda a etapa, não encerra a negociação.',
    },
    {
      target: 'pipeline-card-menu',
      edit: true,
      title: 'Editar ou excluir',
      body: 'No menu de três pontos do cartão ficam Editar e Excluir.',
    },
  ],
}
