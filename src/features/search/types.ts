/*
  O que a busca global devolve, e para onde cada tipo leva.

  A ROTA MORA AQUI, e não no banco: `search_platform` devolve `tipo` e `id`
  porque para onde um projeto leva é decisão de navegação, muda quando a
  navegação muda, e não tem por que estar gravado numa função de banco.
*/

export type SearchKind =
  | 'cliente'
  | 'projeto'
  | 'contrato'
  | 'proposta'
  | 'negociacao'
  | 'tarefa'
  | 'atividade'
  | 'fornecedor'

export type SearchHit = {
  kind: SearchKind
  id: string
  title: string
  subtitle: string
  detail: string
  /* A ordem entre os grupos, definida no banco junto com a consulta — cliente
     antes de projeto, projeto antes de contrato. */
  order: number
}

/*
  O rótulo do grupo, o menu que governa o acesso e a página de destino.

  `menu` é o que a tela usa para NÃO oferecer um caminho que a barra lateral
  daquela pessoa não tem. A busca já não devolve o que ela não pode ler (a RLS
  cuida); isto é sobre coerência de navegação, o mesmo critério do `ClientLink`.
*/
export const SEARCH_KIND_META: Record<
  SearchKind,
  { label: string; plural: string; menu: string; page: string }
> = {
  cliente: { label: 'Cliente', plural: 'Clientes', menu: 'crm', page: 'ClientDetail' },
  projeto: { label: 'Projeto', plural: 'Projetos', menu: 'projects', page: 'Projects' },
  contrato: { label: 'Contrato', plural: 'Contratos', menu: 'contracts', page: 'Contracts' },
  proposta: { label: 'Proposta', plural: 'Propostas', menu: 'contracts', page: 'Contracts' },
  negociacao: {
    label: 'Negociação',
    plural: 'Negociações',
    menu: 'pipeline',
    page: 'Negociacoes',
  },
  tarefa: { label: 'Tarefa', plural: 'Tarefas', menu: 'project_flow', page: 'Tasks' },
  atividade: { label: 'Atividade', plural: 'Atividades', menu: 'activities', page: 'Atividades' },
  fornecedor: {
    label: 'Fornecedor',
    plural: 'Fornecedores',
    menu: 'suppliers',
    page: 'Fornecedores',
  },
}

/*
  DESDE O PADRÃO DE JANELAS (prototypes/janelas.html) o resultado abre a FICHA
  do registro na janela de detalhe, por cima da tela em que a pessoa está, e
  não mais a tela do módulo com `?focus=`. Todos os oito tipos têm ficha;
  proposta é contrato em negociação (0092), então abre a ficha de contrato. O
  cliente também abre a ficha, que tem o botão para a página dele.
*/
const FICHA_OF: Record<SearchKind, 'cliente' | 'projeto' | 'contrato' | 'negociacao' | 'tarefa' | 'atividade' | 'fornecedor'> = {
  cliente: 'cliente',
  projeto: 'projeto',
  contrato: 'contrato',
  proposta: 'contrato',
  negociacao: 'negociacao',
  tarefa: 'tarefa',
  atividade: 'atividade',
  fornecedor: 'fornecedor',
}

export function searchHitFicha(hit: Pick<SearchHit, 'kind' | 'id'>) {
  return { kind: FICHA_OF[hit.kind], id: hit.id }
}
