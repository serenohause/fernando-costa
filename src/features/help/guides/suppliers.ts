import { Store } from 'lucide-react'
import type { Guide } from '../types'

export const suppliersGuide: Guide = {
  title: 'Fornecedores',
  icon: Store,
  menu: 'suppliers',
  page: 'Fornecedores',
  purpose: 'Cadastro de fornecedores com tipologia, marca e nível de parceria.',
  tasks: [
    {
      title: 'Encontrar um fornecedor',
      steps: [
        'No campo Buscar, digite o nome do fornecedor ou de uma marca. Não precisa de acento.',
        'Em Filtros, escolha a Tipologia, o Nível de Parceria e o Status. Cada filtro ativo aparece embaixo, com um X para tirar.',
        'O endereço da página guarda os filtros: copie e envie para abrir a mesma lista.',
        'Clique na linha para abrir a ficha com Contato Comercial, Parceria Comercial, Logística e Métricas.',
        'O botão WhatsApp, no rodapé da ficha, abre a conversa com o contato do fornecedor.',
      ],
    },
    {
      title: 'Cadastrar um fornecedor',
      edit: true,
      steps: [
        'Clique em Novo Fornecedor.',
        'Preencha Nome, Tipologia e WhatsApp, que são obrigatórios.',
        'Em Marcas Representadas, digite a marca e tecle Enter ou clique no +. O X no selo tira a marca.',
        'Clique em Criar Fornecedor.',
      ],
    },
    {
      title: 'Editar, inativar ou excluir',
      edit: true,
      steps: [
        'Abra o fornecedor e clique em Editar. Salve com Salvar Alterações.',
        'Inativar muda o status para Inativo sem apagar nada. Reativar volta o status para Ativo, inclusive de quem está Em negociação.',
        'Excluir pede confirmação. Fornecedor que já cotou ou foi escolhido num item de orçamento não pode ser excluído: use Inativar.',
      ],
    },
  ],
  links: [
    { key: 'client_budget', why: 'Onde os fornecedores são cotados e escolhidos para cada item.' },
  ],
  tour: [
    {
      target: 'suppliers-new',
      edit: true,
      title: 'Cadastrar um fornecedor',
      body: 'Novo Fornecedor abre o formulário. Nome, Tipologia e WhatsApp são obrigatórios.',
    },
    {
      target: 'suppliers-search',
      title: 'Encontrar um fornecedor',
      body: 'Busque por nome ou marca, sem se preocupar com acentos.',
    },
    {
      target: 'suppliers-filters',
      title: 'Filtros',
      body: 'Escolha a Tipologia, o Nível de Parceria e o Status.',
    },
    {
      target: 'suppliers-row',
      title: 'Abrir o fornecedor',
      body: 'Clique na linha para abrir a ficha com contato, parceria, logística e métricas. O botão WhatsApp abre a conversa.',
    },
    {
      target: 'suppliers-status',
      edit: true,
      title: 'Inativar em vez de excluir',
      body: 'No rodapé da ficha, Inativar muda o status para Inativo sem apagar nada. Fornecedor que já cotou num orçamento não pode ser excluído.',
    },
  ],
}
