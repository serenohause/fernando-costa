import { Activity } from 'lucide-react'
import type { Guide } from '../types'

export const activitiesGuide: Guide = {
  title: 'Atividades',
  icon: Activity,
  menu: 'activities',
  page: 'Atividades',
  purpose:
    'O trabalho atribuído a cada pessoa, com prazo e prioridade, e os botões Começar agora e Concluir, que registram o tempo.',
  tasks: [
    {
      title: 'Achar o que é seu',
      steps: [
        'A tela abre com as suas atividades abertas e as de quem você coordena, da que vence primeiro para a última.',
        'No campo Buscar, digite o título da atividade ou o nome do projeto. Não precisa de acento.',
        'Clique no período para recortar pelo prazo: Hoje, Próximos 7 dias, Próximos 30 dias, Este mês, Personalizado e outros. A tela abre em Todo o período.',
        'Use os botões Abertas, Não iniciadas, Em andamento, Atrasadas e Concluídas. O número de cada botão conta as atividades do recorte. Em Concluídas, a última concluída vem em cima.',
        'Em Filtros, escolha Responsável, Projeto e Prioridade. Os filtros escolhidos aparecem embaixo dos botões; clique no × para tirar um.',
        'Se Filtros mostrar a chave Ver atividades de todos, ligue-a para ver as atividades do escritório inteiro. Responsável só pode ser escolhido com ela ligada.',
        'O endereço da página guarda os filtros: copie e envie para abrir a mesma lista.',
      ],
      note: 'As atrasadas aparecem com o ícone vermelho e a data em vermelho, e o aviso acima da lista diz quantas são.',
    },
    {
      title: 'Começar e concluir uma atividade',
      steps: [
        'Na coluna Ações, clique em Começar agora. O tempo começa a contar.',
        'Ao terminar, clique em Concluir.',
        'O tempo total fica gravado na linha da atividade.',
      ],
      note: 'Os botões aparecem para o responsável e o coordenador da atividade, e para quem edita Atividades.',
    },
    {
      title: 'Atualizar uma atividade',
      steps: [
        'Clique na linha da atividade para abrir Editar Atividade. Funciona nas atividades suas ou de quem você coordena.',
        'Ajuste Status, Data Início, Data Término e Observações.',
        {
          t: 'Responsável e Prioridade só mudam para quem edita Atividades.',
          needs: 'activities',
        },
        'Clique em Salvar Alterações.',
      ],
    },
    {
      title: 'Criar uma atividade',
      edit: true,
      steps: [
        'Clique em Nova Atividade.',
        'Preencha Descrição da Atividade, Responsável, Data Início e Data Término, que são obrigatórios.',
        'Escolha Status e Prioridade. Em Vínculos Opcionais, ligue a um Projeto ou a um Cliente. Com projeto escolhido, o cliente vem dele.',
        'Clique em Criar Atividade.',
      ],
      note: 'Para excluir, use a lixeira na coluna Ações. A exclusão não pode ser desfeita.',
    },
    {
      title: 'Definir a ordem de execução',
      edit: true,
      steps: [
        'Clique em Reordenar.',
        'Escolha o Colaborador. Aparecem as atividades dele que ainda não foram concluídas.',
        'Arraste as atividades até a ordem desejada e clique em Salvar Ordem.',
        'O número da ordem aparece ao lado da descrição, na lista.',
      ],
      note: 'A lista segue o prazo. A ordem de execução decide entre atividades com o mesmo prazo.',
    },
  ],
  links: [
    { key: 'my_activities', why: 'O resumo das suas atividades e dos seus prazos.' },
    { key: 'productivity', why: 'O tempo registrado em Começar agora e Concluir vira relatório.' },
    { key: 'projects', why: 'O projeto a que a atividade está ligada.' },
  ],
  tour: [
    {
      target: 'activities-new',
      edit: true,
      title: 'Criar uma atividade',
      body: 'Nova Atividade abre o formulário. Descrição, Responsável, Data Início e Data Término são obrigatórios.',
    },
    {
      target: 'activities-search',
      title: 'Buscar',
      body: 'Digite o título da atividade ou o nome do projeto. Não precisa de acento.',
    },
    {
      target: 'activities-period',
      title: 'O período',
      body: 'A lista mostra as atividades com prazo no período. Hoje e Próximos 7 dias mostram o que vence logo.',
    },
    {
      target: 'activities-filters',
      title: 'Filtros',
      body: 'Responsável, Projeto e Prioridade. Se aparecer Ver atividades de todos, ligue para ver as do escritório inteiro.',
    },
    {
      target: 'activities-status',
      title: 'Filtrar por status',
      body: 'Abertas, Não iniciadas, Em andamento, Atrasadas e Concluídas. O número conta as atividades de cada um dentro do recorte.',
    },
    {
      target: 'activities-reorder',
      edit: true,
      title: 'Ordem de execução',
      body: 'Reordenar escolhe um colaborador e deixa arrastar as atividades dele. O número da ordem aparece ao lado da descrição.',
    },
    {
      target: 'activities-row',
      title: 'Abrir uma atividade',
      body: 'Clique na linha para abrir a ficha da atividade, com prazos, pessoas e execução. Quem pode editar encontra Editar, Começar agora e Concluir no rodapé dela.',
    },
    {
      target: 'activities-run',
      title: 'Começar e concluir',
      body: 'Começar agora conta o tempo. Ao terminar, Concluir grava o tempo total na linha.',
    },
  ],
}
