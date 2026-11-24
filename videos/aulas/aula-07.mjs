/*
  AULA 07 — Contratos e Propostas. Roteiro aprovado pelo usuário em 24/11/2026.

  `preparar` cria o cliente fictício fora da câmera. Contrato, projeto, cartão
  do fluxo e parcelas nascem na gravação. `limpar` passa pela mesma exclusão da
  tela (delete_contract_cascade, como a Diretora de teste) e depois apaga o
  cliente.
*/
import { criarCliente } from '../preparo.mjs'

const CLIENTE = 'Cliente Exemplo do Contrato'

const linha = (pagina) => pagina.locator('[data-rfd-draggable-id]').filter({ hasText: CLIENTE }).first()

export default {
  numero: '07',
  titulo: 'Contratos e Propostas',
  arquivo: 'HausOne-Aula-07-Contratos-e-propostas',
  jaLogado: true,
  rotaInicial: '/Contracts',
  async limpar(banco) {
    let n = 0
    for (const cliente of await banco.ids('clients', 'name', CLIENTE)) {
      for (const contrato of await banco.ids('contracts', 'client_id', cliente)) {
        const r = await banco.rpcComoDiretora('delete_contract_cascade', { p_contract_id: contrato, p_confirm: true })
        if (r?.outcome !== 'deleted') throw new Error(`contrato ${contrato} não saiu: ${JSON.stringify(r)}`)
        n++
      }
    }
    return n + (await banco.apagar('clients', 'name', CLIENTE))
  },
  preparar: (g, { pagina, APP_URL }) => criarCliente(pagina, APP_URL, CLIENTE),
  cenas: [
    {
      fala: 'Nesta aula você vai criar uma proposta, aprovar e gerar as parcelas. É aqui que a venda vira projeto e dinheiro a receber.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="contracts-new"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'A lista mostra os contratos e propostas do escritório. Busque pelo número, cliente ou projeto, e use as abas para filtrar por status. O selo Geradas ou Pendente diz se as parcelas do contrato já foram criadas.',
      acao: async (g) => {
        await g.mover('[data-tour="contracts-search"]')
        await g.espera(1800)
        await g.mover('[data-tour="contracts-tabs"]')
        await g.espera(1800)
        await g.mover('[data-tour="contracts-installments"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Clique em Nova Proposta. O número já vem sugerido. Escolha o tipo de contrato e informe o valor total, que entra pelos centavos. Ao escolher o cliente, os dados dele são copiados do cadastro. Clique em Criar Contrato: a proposta nasce em negociação.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="contracts-new"]')
        const dialogo = pagina.getByRole('dialog')
        await dialogo.locator('#contract_number').waitFor({ state: 'visible' })
        await g.mover(dialogo.locator('#contract_number'))
        await g.espera(1000)
        await g.clicar(dialogo.getByText('Tipo de Contrato *', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option').first())
        await g.clicar(dialogo.getByText('Cliente', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option', { name: CLIENTE, exact: true }))
        await g.clicar(dialogo.locator('#total_value'))
        await g.digitar('4800000', { atraso: 90 })
        await g.espera(600)
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Contrato' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
        await g.mover(linha(pagina))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Para aprovar, arraste a proposta para a coluna Aprovado, no Kanban, e confirme. A aprovação cria o projeto em Projetos e o cartão inicial no Fluxo do Projeto.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="contracts-tab-kanban"]')
        await g.espera(1500)
        await g.arrastar(linha(pagina), pagina.locator('[data-rfd-droppable-id="approved"]'))
        const confirmar = pagina.getByRole('alertdialog').getByRole('button', { name: 'Aprovar', exact: true })
        await confirmar.waitFor({ state: 'visible', timeout: 10000 })
        await g.espera(1500)
        await g.clicar(confirmar)
        await g.espera(2500)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Depois, no menu de três pontos, Gerar Parcelas. Informe quantas parcelas e o vencimento da primeira: elas saem mensais e vão direto para Recebíveis.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.getByRole('tab', { name: 'Todos', exact: true }))
        await g.espera(1200)
        await g.clicar(linha(pagina).locator('button[aria-haspopup="menu"]'))
        await g.clicar(pagina.getByRole('menuitem', { name: /Gerar Parcelas/ }))
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#installments_count'))
        await pagina.keyboard.press('Control+A')
        await g.digitar('3', { atraso: 120 })
        await g.clicar(dialogo.locator('#installments_first_due_date'))
        await dialogo.locator('#installments_first_due_date').fill('2026-12-10')
        await g.espera(800)
        await g.clicar(dialogo.getByRole('button', { name: 'Gerar Parcelas' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
        await g.mover(linha(pagina).getByText(/Geradas/))
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Na lista, a alça à esquerda muda a ordem. No menu ficam Editar e Remover. Antes de excluir, o sistema mostra tudo o que vai junto: parcelas, projeto e cartões do fluxo.',
      acao: async (g, { pagina }) => {
        await g.mover('[data-tour="contracts-grip"]')
        await g.espera(1800)
        await g.clicar(linha(pagina).locator('button[aria-haspopup="menu"]'))
        await g.mover(pagina.getByRole('menuitem', { name: /Editar/ }))
        await g.espera(900)
        await g.mover(pagina.getByRole('menuitem', { name: /Remover|Excluir/ }))
        await g.espera(1500)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      fala: 'Na próxima aula, vamos ver Projetos e o Mapa.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
