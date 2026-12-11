import { ArrowDownCircle } from 'lucide-react'
import type { Guide } from '../types'

export const receivablesGuide: Guide = {
  title: 'Recebíveis',
  icon: ArrowDownCircle,
  menu: 'receivables',
  page: 'AccountsReceivable',
  purpose:
    'As receitas do escritório: o que há a receber dos contratos e o que já foi recebido.',
  tasks: [
    {
      title: 'Ver o que entra no mês',
      steps: [
        'A tela abre no mês atual, pela data de vencimento. Use as setas ao lado de Este mês para andar mês a mês.',
        'Para recortar pela data de pagamento, abra o período e escolha Pagamento no topo; Vencimento volta ao padrão.',
        'Clique no período para escolher outro recorte: Hoje, Próximos 7 dias, Próximos 30 dias, Últimos 7, 15 ou 30 dias, Mês anterior, Todo o período ou Personalizado, com as datas De e Até.',
        'No campo Buscar, digite o nome do cliente ou do projeto. Não precisa de acento.',
        'Em Filtros, escolha um Projeto. Os filtros escolhidos aparecem embaixo dos botões de status; clique no × para tirar um.',
        'Filtre pelos botões Todos, Em atraso, Previsto e Recebido. O número de cada botão conta as contas do recorte.',
        'Os cartões Total, Recebido, Previsto e Em atraso somam só o que está na lista. Clique num cartão para ver as contas que ele soma.',
        'Exportar PDF gera o relatório do que está na tela. O endereço da página guarda os filtros: copie e envie para abrir a mesma lista.',
      ],
    },
    {
      title: 'Lançar um recebível',
      edit: true,
      steps: [
        'Clique em Novo Recebível.',
        'Preencha Descrição, Valor Total (R$) e Vencimento, que são obrigatórios. Se quiser, escolha Cliente, Contrato e Projeto.',
        'Digite o valor só com números: ele entra pelos centavos. Digitar 1, 2, 3 mostra 1,23.',
        'Para dividir, marque Parcelar recebimento e informe a Quantidade de Parcelas. O valor total é dividido entre elas, e cada parcela vence um mês depois da anterior. Ajuste em Valores Individuais (R$) se precisar.',
        'Clique em Criar Conta.',
      ],
    },
    {
      title: 'Dar baixa, editar ou remover',
      edit: true,
      steps: [
        'Na linha da conta, abra o menu de três pontos.',
        'Marcar como Pago dá a baixa da parcela.',
        'Se a parcela tem cobrança em aberto no Asaas, o sistema avisa antes: marcar como paga aqui não cancela a cobrança. Cancele no painel do Asaas antes de confirmar.',
        'Editar abre o formulário; salve com Salvar Alterações. Remover pede confirmação e não pode ser desfeito.',
      ],
    },
    {
      title: 'Gerar a cobrança no Asaas',
      edit: true,
      steps: [
        'Clique na linha da conta e, na janela da parcela, em Gerar cobrança. Ou use Gerar cobrança no menu de três pontos.',
        'No painel, clique em Gerar cobrança no Asaas.',
        'Clique em Copiar link e envie ao cliente. Na página do link ele paga por PIX, boleto ou cartão.',
      ],
      note: 'A conta precisa ter cliente, e o cliente precisa ter CPF ou CNPJ no cadastro. A conta Asaas do escritório é ligada em Configurações.',
    },
    {
      title: 'Acompanhar a cobrança',
      steps: [
        'Na coluna Status, a segunda linha mostra a situação da cobrança, como Aguardando pagamento, Cobrança vencida no Asaas ou Baixado pelo aviso do Asaas.',
        'Clique na linha da conta e, na janela da parcela, em Ver cobrança: o painel da cobrança traz o link de pagamento para copiar.',
        'Quando o cliente paga, o Asaas avisa e a parcela vira paga sozinha. Se o painel mostrar que o aviso de pagamento não está registrado, a baixa é manual, por Marcar como Pago.',
        'Para cancelar ou alterar a cobrança, use o painel do Asaas. Esta tela emite e acompanha, mas não altera.',
      ],
    },
  ],
  links: [
    { key: 'contracts', why: 'O contrato de onde vêm as parcelas a receber.' },
    { key: 'crm', why: 'O cadastro do cliente, com o CPF ou CNPJ que a cobrança exige.' },
    { key: 'settings', why: 'Onde se liga a conta Asaas do escritório.' },
    { key: 'dashboard_overview', why: 'A receita prevista e a recebida do mês.' },
  ],
  tour: [
    {
      target: 'receivables-new',
      edit: true,
      title: 'Lançar um recebível',
      body: 'Novo Recebível abre o formulário. Descrição, Valor Total (R$) e Vencimento são obrigatórios.',
    },
    {
      target: 'receivables-search',
      title: 'Buscar',
      body: 'Digite o nome do cliente ou do projeto. Não precisa de acento.',
    },
    {
      target: 'receivables-period',
      title: 'O período',
      body: 'A lista mostra as contas com vencimento no período. As setas andam mês a mês; clique no período para escolher outro recorte, ou Pagamento no topo para recortar pela data de pagamento.',
    },
    {
      target: 'receivables-filters',
      title: 'Filtros',
      body: 'Escolha um Projeto. O número no botão diz quantos filtros estão ligados.',
    },
    {
      target: 'receivables-status',
      title: 'Filtrar por status',
      body: 'Todos, Em atraso, Previsto e Recebido. O número conta as contas de cada um dentro do recorte.',
    },
    {
      target: 'receivables-export',
      title: 'Exportar PDF',
      body: 'Gera o relatório do que está na tela, com os filtros aplicados.',
    },
    {
      target: 'receivables-stats',
      title: 'Os totais',
      body: 'Total, Recebido, Previsto e Em atraso somam só o que está na lista. Clique num cartão para ver as contas.',
    },
    {
      target: 'receivables-row',
      title: 'Acompanhar a cobrança',
      body: 'Clique na linha para abrir a parcela; Ver cobrança, no rodapé dela, abre o painel da cobrança no Asaas.',
    },
    {
      target: 'receivables-menu',
      edit: true,
      title: 'Dar baixa, editar ou remover',
      body: 'No menu de três pontos ficam Gerar cobrança (ou Ver cobrança), Marcar como Pago, Editar e Remover.',
    },
  ],
}
