/*
  AULA 12 — Pagamentos. Roteiro aprovado pelo usuário em 24/11/2026. Cria a
  despesa recorrente fictícia (mensal, 3 repetições, para a geração ter fim)
  e dá baixa num lançamento. Nada é pausado, encerrado nem excluído na tela.
  `limpar` apaga, antes e depois, todo lançamento com essa descrição (o
  modelo da recorrência e os gerados saem no mesmo DELETE).
*/
const DESPESA = 'Despesa Exemplo da Aula'

const linhas = (pagina) => pagina.locator('tr').filter({ hasText: DESPESA })

export default {
  numero: '12',
  titulo: 'Pagamentos: as contas a pagar',
  arquivo: 'HausOne-Aula-12-Pagamentos',
  jaLogado: true,
  rotaInicial: '/AccountsPayable',
  limpar: (banco) => banco.apagarComeco('accounts_payable', 'description', DESPESA),
  cenas: [
    {
      fala: 'Nesta aula você vai controlar as despesas do escritório: lançar contas, criar pagamentos recorrentes e dar baixa.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="payables-stats"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'A lista mostra as contas que vencem no mês escolhido. A busca procura por fornecedor ou projeto, os botões filtram por status, e Mostrar Recorrentes deixa só os pagamentos que se repetem. Os totais somam o que está filtrado.',
      acao: async (g) => {
        await g.mover('[data-tour="payables-month"]')
        await g.espera(1500)
        await g.mover('[data-tour="payables-search"]')
        await g.espera(1500)
        await g.mover('[data-tour="payables-status"]')
        await g.espera(1500)
        await g.mover('[data-tour="payables-recurring"]')
        await g.espera(1200)
        await g.mover('[data-tour="payables-stats"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para lançar uma despesa, clique em Nova Conta. Fornecedor, categoria, descrição, valor e vencimento são obrigatórios, e o valor entra pelos centavos.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="payables-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#supplier'))
        await g.digitar('Fornecedor Exemplo', { atraso: 55 })
        await g.clicar(dialogo.getByText('Categoria *', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option').first())
        await g.clicar(dialogo.locator('#description'))
        await g.digitar(DESPESA, { atraso: 50 })
        await g.clicar(dialogo.locator('#value'))
        await g.digitar('180000', { atraso: 90 })
        await g.clicar(dialogo.locator('#due_date'))
        await dialogo.locator('#due_date').fill('2026-11-30')
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Para uma despesa que se repete, marque Este pagamento é recorrente, escolha a frequência e, se quiser, limite por data de término ou quantidade de repetições. Sem limite, o sistema gera os lançamentos por até dez anos.',
      acao: async (g, { pagina }) => {
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#is_recurring'))
        await g.espera(600)
        await g.clicar(dialogo.getByText('Frequência *', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option', { name: /Mensal/ }).first())
        await g.espera(500)
        await g.clicar(dialogo.locator('#recurrence_start_date'))
        await dialogo.locator('#recurrence_start_date').fill('2026-11-30')
        await g.clicar(dialogo.locator('#recurrence_count'))
        await g.digitar('3', { atraso: 120 })
        await g.espera(800)
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Conta' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 20000 })
        await g.espera(1500)
        await g.mover(linhas(pagina))
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Para dar baixa, abra o menu da conta, clique em Marcar como Pago, escolha a forma de pagamento e confirme. Num pagamento recorrente, só aquela parcela é marcada.',
      acao: async (g, { pagina }) => {
        await pagina.getByText(/criad/i).first().waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {})
        await g.clicar(linhas(pagina).last().locator('button[aria-haspopup="menu"]'))
        await g.clicar(pagina.getByRole('menuitem', { name: /Marcar como Pago/ }))
        const dialogo = pagina.getByRole('alertdialog')
        await dialogo.waitFor({ state: 'visible', timeout: 10000 })
        const forma = dialogo.getByRole('combobox').first()
        if (await forma.isVisible().catch(() => false)) {
          await g.clicar(forma)
          await g.clicar(pagina.getByRole('option').first())
        }
        await g.espera(800)
        await g.clicar(dialogo.getByRole('button', { name: /Confirmar Pagamento/ }))
        await g.espera(1800)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'No menu da conta recorrente você pausa, reativa ou encerra a recorrência. Ao excluir, você escolhe entre apagar só aquele lançamento ou também os próximos. Os já pagos são preservados.',
      acao: async (g, { pagina }) => {
        await pagina.getByText(/pag/i).filter({ hasText: /sucesso|marcad/i }).first().waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {})
        const total = await linhas(pagina).count()
        for (let i = 0; i < total; i++) {
          await g.clicar(linhas(pagina).nth(i).locator('button[aria-haspopup="menu"]'))
          const pausar = pagina.getByRole('menuitem', { name: /Pausar Recorrência/ })
          if (await pausar.isVisible({ timeout: 800 }).catch(() => false)) {
            await g.mover(pausar)
            await g.espera(900)
            await g.mover(pagina.getByRole('menuitem', { name: /Encerrar Recorrência/ }))
            await g.espera(900)
            await g.mover(pagina.getByRole('menuitem', { name: /Excluir/ }))
            await g.espera(1200)
            await pagina.keyboard.press('Escape')
            break
          }
          await pagina.keyboard.press('Escape')
        }
      },
    },
    {
      fala: 'Na próxima e última aula, vamos ver os painéis de acompanhamento.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
