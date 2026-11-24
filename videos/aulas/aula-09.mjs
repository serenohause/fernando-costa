/*
  AULA 09 — Fluxo do Projeto. Roteiro aprovado pelo usuário em 24/11/2026.

  `preparar` cria, fora da câmera, um cartão fictício num projeto do seed, pelo
  botão do próprio quadro. Tudo o que a aula muda (objetivos, responsável,
  etapa) acontece só nele. `limpar` apaga primeiro os avisos do sino ligados a
  ele (a FK deles vira null em vez de cascatear) e depois o cartão; objetivos
  saem em cascata.
*/
const TAREFA = 'Tarefa Exemplo da Aula'

const cartao = (pagina) => pagina.locator('[data-rfd-draggable-id]').filter({ hasText: TAREFA }).first()

export default {
  numero: '09',
  titulo: 'Fluxo do Projeto',
  arquivo: 'HausOne-Aula-09-Fluxo-do-projeto',
  jaLogado: true,
  rotaInicial: '/Tasks',
  async limpar(banco) {
    const tarefas = await banco.ids('tasks', 'title', TAREFA)
    const n = await banco.apagarEm('notifications', 'task_id', tarefas)
    return n + (await banco.apagar('tasks', 'title', TAREFA))
  },
  async preparar(g, { pagina, APP_URL }) {
    await pagina.goto(APP_URL + '/Tasks')
    await pagina.getByRole('button', { name: 'Novo Projeto' }).first().click()
    const d = pagina.getByRole('dialog')
    await d.locator('#title').fill(TAREFA)
    await d.getByText('Projeto', { exact: true }).locator('xpath=..').getByRole('combobox').click()
    await pagina.getByRole('option', { name: /Alphaville/ }).first().click()
    await d.locator('#start_date').fill('2026-11-20')
    await d.locator('#due_date').fill('2026-12-20')
    await d.getByRole('button', { name: 'Criar Tarefa' }).click()
    await d.waitFor({ state: 'hidden', timeout: 15000 })
  },
  cenas: [
    {
      fala: 'Nesta aula você vai acompanhar a execução dos projetos no quadro do Fluxo do Projeto, etapa por etapa.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="flow-column"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Cada coluna é uma etapa do projeto, e no alto você filtra por responsável e por projeto. O ponto vermelho marca prioridade alta, e a borda vermelha, prazo vencido. O cartão inicial de cada projeto nasce quando o contrato é aprovado.',
      acao: async (g) => {
        await g.mover('[data-tour="flow-filters"]')
        await g.espera(2500)
        await g.mover('[data-tour="flow-card"]')
        await g.espera(2500)
        await g.mover('[data-tour="flow-responsible"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Clique no cartão para abrir o detalhe, com descrição, objetivos, responsável e prazos. Marque cada objetivo quando ele estiver feito. Os obrigatórios, com asterisco, precisam estar marcados para o cartão avançar.',
      acao: async (g, { pagina }) => {
        await g.clicar(cartao(pagina))
        const dialogo = pagina.getByRole('dialog')
        await dialogo.waitFor({ state: 'visible', timeout: 15000 })
        await g.espera(1500)
        const caixas = dialogo.locator('[aria-label^="Marcar "]')
        const total = await caixas.count()
        for (let i = 0; i < total; i++) {
          const caixa = caixas.nth(i)
          if ((await caixa.getAttribute('data-state')) === 'checked') continue
          await g.clicar(caixa, { ms: 400 })
          await g.espera(500)
        }
        await g.espera(800)
        await pagina.keyboard.press('Escape')
        await g.espera(600)
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'O responsável operacional se define aqui, no menu do cartão, em Alterar Responsável. A pessoa passa a ver o projeto em Minhas Atividades e recebe um aviso no sino.',
      acao: async (g, { pagina }) => {
        await g.clicar(cartao(pagina).locator('button[aria-haspopup="menu"]'))
        const sub = pagina.getByRole('menuitem', { name: /Alterar Responsável/ })
        await g.mover(sub)
        await pagina.waitForTimeout(500)
        await g.clicar(sub)
        await g.espera(600)
        const opcao = pagina.getByRole('menu').last().getByRole('menuitem').filter({ hasNotText: /Sem respons/ }).first()
        await g.clicar(opcao)
        await g.espera(1500)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Com os objetivos feitos, arraste o cartão para a próxima etapa. Os objetivos da nova etapa entram sozinhos. Voltar uma etapa nunca é bloqueado, e soltar em Finalizado conclui a tarefa.',
      acao: async (g, { pagina }) => {
        const proxima = await cartao(pagina).evaluate((el) => {
          const colunas = [...document.querySelectorAll('[data-rfd-droppable-id]')]
          const atual = el.closest('[data-rfd-droppable-id]')
          return colunas[colunas.indexOf(atual) + 1]?.getAttribute('data-rfd-droppable-id')
        })
        await g.arrastar(cartao(pagina), pagina.locator(`[data-rfd-droppable-id="${proxima}"]`))
        await g.espera(1800)
        await g.clicar(cartao(pagina))
        await g.espera(2500)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'No menu do cartão também fica o atalho para o Diário do Projeto. E, nas etapas com ambientes, o botão Revisar registra o resultado da revisão de cada um, com quem marcou e quando.',
      acao: async (g, { pagina }) => {
        await g.espera(500)
        await g.clicar(cartao(pagina).locator('button[aria-haspopup="menu"]'))
        await g.mover(pagina.getByRole('menuitem', { name: /Diário do Projeto/ }))
        await g.espera(1500)
        await pagina.keyboard.press('Escape')
        const revisar = pagina.getByRole('button', { name: 'Revisar' }).first()
        if (await revisar.isVisible().catch(() => false)) await g.mover(revisar)
      },
    },
    {
      fala: 'Na próxima aula, vamos ver Atividades e Minhas Atividades.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
