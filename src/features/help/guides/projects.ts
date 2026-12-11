import { FolderKanban } from 'lucide-react'
import type { Guide } from '../types'

export const projectsGuide: Guide = {
  title: 'Projetos',
  icon: FolderKanban,
  menu: 'projects',
  page: 'Projects',
  purpose:
    'A lista dos projetos do escritório, com cliente, tipo, cidade, responsável pela negociação, prazos de fase e status.',
  tasks: [
    {
      title: 'Encontrar um projeto',
      steps: [
        'No campo Buscar, digite o nome do projeto ou do cliente. Não precisa de acento.',
        'Clique no período para recortar pela data de início do projeto. A tela abre em Todo o período.',
        'Clique na linha para abrir a ficha do projeto, com tarefas, contrato e financeiro.',
        'Em Filtros, escolha o Responsável (o da negociação) e a Fase do Fluxo do Projeto.',
        'Use os botões Todos, Em desenvolvimento, Em aprovação e Concluídos. O número de cada botão conta os projetos do recorte.',
        'Projetos em Prospecção, Em contrato ou Suspenso só aparecem em Todos.',
        'O endereço da página guarda os filtros: copie e envie para abrir a mesma lista.',
      ],
    },
    {
      title: 'Cadastrar um projeto novo',
      edit: true,
      steps: [
        'Clique em Novo Projeto, no alto da tela.',
        'Preencha Nome do Projeto e Tipo de Projeto, que são obrigatórios.',
        'Se quiser, escolha Cliente, Cidade, Estado, Endereço da Obra, Data de Início, Status e Ambientes.',
        'Clique em Criar Projeto.',
      ],
      note: 'Responsável pela Negociação é só controle comercial. O responsável operacional se define no Fluxo do Projeto.',
    },
    {
      title: 'Editar ou excluir',
      edit: true,
      steps: [
        'Na linha do projeto, abra o menu de três pontos.',
        'Editar abre o formulário; salve com Salvar Alterações.',
        'Excluir pede confirmação, e a exclusão não pode ser desfeita.',
      ],
    },
    {
      title: 'Mudar a ordem da lista',
      edit: true,
      steps: [
        'Segure a alça à esquerda da linha e arraste até a nova posição.',
        'A ordem vale para todo o escritório. O aviso Ordem atualizada! confirma.',
      ],
    },
    {
      title: 'Abrir o cliente do projeto',
      steps: [
        'O nome do cliente, abaixo do nome do projeto, abre a ficha dele no CRM, se você tem acesso ao CRM.',
      ],
    },
  ],
  links: [
    { key: 'project_flow', why: 'Os cartões de cada fase e o responsável operacional.' },
    { key: 'crm', why: 'O cadastro do cliente do projeto.' },
    { key: 'map', why: 'O projeto no mapa, pela cidade e endereço da obra.' },
    { key: 'contracts', why: 'O contrato ligado ao projeto.' },
  ],
  tour: [
    {
      target: 'projects-new',
      edit: true,
      title: 'Cadastrar um projeto',
      body: 'Novo Projeto abre o formulário. Nome do Projeto e Tipo de Projeto são obrigatórios.',
    },
    {
      target: 'projects-search',
      title: 'Encontrar um projeto',
      body: 'Busque pelo nome do projeto ou do cliente. Não precisa de acento.',
    },
    {
      target: 'projects-period',
      title: 'O período',
      body: 'Recorta pela data de início do projeto.',
    },
    {
      target: 'projects-filters',
      title: 'Filtros',
      body: 'Escolha o Responsável e a Fase do Fluxo do Projeto.',
    },
    {
      target: 'projects-status',
      title: 'Filtrar por status',
      body: 'Prospecção, Em contrato e Suspenso não têm botão próprio: esses projetos só aparecem em Todos.',
    },
    {
      target: 'projects-grip',
      edit: true,
      title: 'Mudar a ordem',
      body: 'Segure a alça e arraste a linha. A ordem vale para todo o escritório.',
    },
    {
      target: 'projects-client',
      title: 'Abrir o cliente',
      body: 'O nome do cliente abre a ficha dele no CRM, se você tem acesso ao CRM.',
    },
    {
      target: 'projects-menu',
      edit: true,
      title: 'Editar ou excluir',
      body: 'No menu de três pontos ficam Editar e Excluir. Excluir pede confirmação e não pode ser desfeito.',
    },
  ],
}
