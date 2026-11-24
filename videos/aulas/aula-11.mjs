/*
  AULA 11 — Recebíveis e cobrança. Roteiro aprovado pelo usuário em 24/11/2026.
  Cria o recebível fictício em 3 parcelas e dá baixa na primeira; `limpar`
  apaga as parcelas ("<nome> - Parcela N/3") antes e depois. NENHUMA cobrança
  nova é gerada no Asaas: o Passo 4 abre uma cobrança que já existe no seed
  (10-asaas-cobranca) e não clica em nada que fale com o Asaas.
*/
const RECEBIVEL = 'Recebível Exemplo da Aula'
const COM_COBRANCA = 'Medição 3/8'

const parcela1 = (pagina) => pagina.locator('tr').filter({ hasText: `${RECEBIVEL} - Parcela 1/3` }).first()

export default {
  numero: '11',
  titulo: 'Recebíveis e cobrança',
  arquivo: 'HausOne-Aula-11-Recebiveis-e-cobranca',
  jaLogado: true,
  rotaInicial: '/AccountsReceivable',
  limpar: (banco) => banco.apagarComeco('accounts_receivable', 'description', RECEBIVEL),
  cenas: [
    {
      fala: 'Nesta aula você vai acompanhar o que o escritório tem a receber, lançar recebíveis, dar baixa e cobrar o cliente pelo Asaas.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="receivables-stats"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'A lista mostra as contas que vencem no mês escolhido: troque de mês pelas setas. Os botões filtram por em atraso, previsto e recebido, e os totais do topo somam só o que está filtrado. Exportar PDF gera o relatório da tela.',
      acao: async (g) => {
        await g.mover('[data-tour="receivables-month"]')
        await g.espera(2000)
        await g.mover('[data-tour="receivables-status"]')
        await g.espera(2000)
        await g.mover('[data-tour="receivables-stats"]')
        await g.espera(1800)
        await g.mover('[data-tour="receivables-export"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'As parcelas dos contratos chegam aqui sozinhas, mas você também pode lançar em Novo Recebível. Descrição, valor e vencimento são obrigatórios. Para dividir, marque Parcelar recebimento: cada parcela vence um mês depois da anterior.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="receivables-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#description'))
        await g.digitar(RECEBIVEL, { atraso: 50 })
        await g.clicar(dialogo.locator('#value'))
        await g.digitar('900000', { atraso: 90 })
        await g.clicar(dialogo.locator('#due_date'))
        await dialogo.locator('#due_date').fill('2026-11-28')
        await g.clicar(dialogo.locator('#enable_installments'))
        await g.clicar(dialogo.locator('#installments_quantity'))
        await pagina.keyboard.press('Control+A')
        await g.digitar('3', { atraso: 120 })
        await g.espera(1200)
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Conta' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
        await g.mover(parcela1(pagina))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Quando o dinheiro entra, abra o menu da parcela e clique em Marcar como Pago. No mesmo menu ficam Editar e Remover.',
      acao: async (g, { pagina }) => {
        await pagina.getByText(/criad/i).first().waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {})
        await g.clicar(parcela1(pagina).locator('button[aria-haspopup="menu"]'))
        await g.clicar(pagina.getByRole('menuitem', { name: /Marcar como Pago/ }))
        /* Sem cobrança no Asaas a baixa é direta; a confirmação só aparece
           para parcela com cobrança aberta. */
        const confirmar = pagina.getByRole('alertdialog').getByRole('button', { name: /Confirmar Pagamento/ })
        if (await confirmar.isVisible({ timeout: 1500 }).catch(() => false)) {
          await g.espera(1000)
          await g.clicar(confirmar)
        }
        await g.espera(1800)
        await g.mover(parcela1(pagina))
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Para cobrar pelo Asaas, clique na linha da conta e em Gerar cobrança no Asaas. O cliente recebe um link e paga por PIX, boleto ou cartão. A conta precisa ter cliente com CPF ou CNPJ.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.locator('tr').filter({ hasText: COM_COBRANCA }).first().locator('td').first())
        await g.espera(1800)
        const copiar = pagina.getByRole('button', { name: /Copiar link/ }).first()
        if (await copiar.isVisible().catch(() => false)) await g.mover(copiar)
        await g.espera(3500)
        await pagina.keyboard.press('Escape')
        await g.espera(500)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Na coluna Status você acompanha a cobrança. Quando o cliente paga, o Asaas avisa e a parcela vira paga sozinha. Para cancelar ou alterar a cobrança, use o painel do Asaas.',
      acao: async (g, { pagina }) => {
        await g.mover(pagina.locator('tr').filter({ hasText: COM_COBRANCA }).first().getByText(/Aguardando|Cobrança|Baixado/))
        await g.espera(1500)
      },
    },
    {
      fala: 'Na próxima aula, vamos ver Pagamentos, as contas a pagar do escritório.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
