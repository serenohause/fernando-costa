/*
  AULA 06 — Orçamento por Cliente e Fornecedores. Roteiro aprovado pelo
  usuário em 24/11/2026. Cria de verdade o fornecedor e o item fictícios abaixo
  (o item num checklist do seed). `limpar` apaga, antes e depois: primeiro as
  cotações do fornecedor (a FK delas não tem cascade, de propósito), depois o
  item e por fim o fornecedor. Não anexa PDF nem muda status de nada do seed.
*/
const FORNECEDOR = 'Fornecedor Exemplo da Aula'
const ITEM = 'Item Exemplo da Aula'

let tipologia = null

export default {
  numero: '06',
  titulo: 'Orçamento por Cliente e Fornecedores',
  arquivo: 'HausOne-Aula-06-Orcamento-e-fornecedores',
  jaLogado: true,
  rotaInicial: '/Fornecedores',
  async limpar(banco) {
    const fornecedores = await banco.ids('suppliers', 'name', FORNECEDOR)
    let n = await banco.apagarEm('budget_item_quotes', 'supplier_id', fornecedores)
    n += await banco.apagar('budget_checklist_items', 'name', ITEM)
    return n + (await banco.apagar('suppliers', 'name', FORNECEDOR))
  },
  cenas: [
    {
      fala: 'Nesta aula você vai cadastrar fornecedores e montar o orçamento de um cliente, com as cotações de cada item.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="suppliers-row"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Em Fornecedores, a busca procura por nome ou marca, e os filtros separam por tipologia, nível de parceria e status. Clique na linha para ver contato, parceria comercial, logística e métricas, e o botão de WhatsApp do fornecedor.',
      acao: async (g, { pagina }) => {
        await g.mover('[data-tour="suppliers-filters"]')
        await g.espera(2500)
        await g.clicar('[data-tour="suppliers-row"]')
        await g.espera(1500)
        const whats = pagina.getByRole('button', { name: /WhatsApp/ }).first()
        if (await whats.isVisible().catch(() => false)) await g.mover(whats)
        await g.espera(2500)
        await pagina.keyboard.press('Escape')
        await g.espera(500)
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para cadastrar, clique em Novo Fornecedor. Nome, tipologia e WhatsApp são obrigatórios, e em Marcas Representadas você inclui cada marca com Enter. Fornecedor que já cotou não pode ser excluído: para tirar da lista, use Inativar.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="suppliers-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#supplier-name'))
        await g.digitar(FORNECEDOR, { atraso: 50 })
        await g.clicar(dialogo.getByRole('combobox').first())
        const opcao = pagina.getByRole('option').first()
        tipologia = (await opcao.textContent()).trim()
        await g.clicar(opcao)
        await g.clicar(dialogo.getByPlaceholder('Adicionar marca...'))
        await g.digitar('Marca Exemplo', { atraso: 60 })
        await pagina.keyboard.press('Enter')
        await g.clicar(dialogo.locator('#supplier-whatsapp'))
        await g.digitar('11966665555', { atraso: 70 })
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Fornecedor' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1000)
        await g.mover('[data-tour="suppliers-status"]')
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Em Orçamento por Cliente, cada cartão é o checklist de um cliente, com o progresso e os totais estimado e aprovado. Novo Checklist pede só o cliente. Clique no cartão para abrir.',
      acao: async (g) => {
        await g.clicar(g.barra('Orçamento por Cliente'))
        await g.espera(1500)
        await g.mover('[data-tour="budget-filters"]')
        await g.espera(1500)
        await g.mover('[data-tour="budget-card"]')
        await g.espera(1800)
        await g.mover('[data-tour="budget-new"]')
        await g.espera(1500)
        await g.clicar('[data-tour="budget-card"] .cursor-pointer')
        await g.espera(1500)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Dentro do checklist, Adicionar Item pede nome e categoria. Os valores entram pelos centavos. Em Fornecedores Cotados, escolha o fornecedor, digite o valor da cotação e clique em Adicionar.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.getByRole('button', { name: 'Adicionar Item' }).first())
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#item-name'))
        await g.digitar(ITEM, { atraso: 50 })
        await g.clicar(dialogo.getByRole('combobox').first())
        await g.clicar(pagina.getByRole('option', { name: tipologia, exact: true }))
        await g.clicar(dialogo.locator('#item-estimated-value'))
        await g.digitar('1500000', { atraso: 90 })
        const cotados = dialogo.getByText('Fornecedores Cotados').locator('xpath=..')
        await g.clicar(cotados.getByRole('combobox'))
        await g.clicar(pagina.getByRole('option', { name: FORNECEDOR, exact: true }))
        await g.clicar(cotados.getByPlaceholder('Valor'))
        await g.digitar('1420000', { atraso: 90 })
        await g.clicar(cotados.getByRole('button', { name: /Adicionar/ }))
        await g.espera(800)
        await g.clicar(dialogo.getByRole('button', { name: 'Adicionar Item' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Clique no item para anexar os orçamentos em PDF e a aprovação do cliente. O selo de comissão marca quando ela foi recebida. E, no alto, o status do checklist vai de Aberto a Concluído.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.locator('.cursor-pointer').filter({ hasText: ITEM }).first())
        await g.espera(1200)
        await g.mover(pagina.getByText('Orçamentos em PDF').first())
        await g.espera(1500)
        await g.mover(pagina.getByText('Aprovação do Cliente').first())
        await g.espera(1500)
        await pagina.keyboard.press('Escape')
        await g.espera(500)
        const selo = pagina.getByText(/Comissão (pendente|recebida)/).first()
        if (await selo.isVisible().catch(() => false)) {
          await g.mover(selo)
          await g.espera(1200)
        }
        await g.mover(pagina.getByRole('combobox').first())
      },
    },
    {
      fala: 'Na próxima aula, vamos ver Contratos e Propostas.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
