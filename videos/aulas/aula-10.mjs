/*
  AULA 10 — Atividades e Minhas Atividades. Roteiro aprovado pelo usuário em
  24/11/2026. Cria a atividade fictícia abaixo para a arquiteta de teste,
  começa e conclui; `limpar` apaga antes e depois. Reordenar fecha sem salvar.

  Minhas Atividades só aparece para Arquiteto, Estagiário e Coordenador: a
  Diretora mostra a tela pelo "Acessar como" (aprovado pelo usuário). Isso
  grava um registro de auditoria, que fica no banco de dev de propósito.
*/
const ATIVIDADE = 'Atividade Exemplo da Aula'
const ARQUITETA = 'Camila Nogueira'

const linha = (pagina) => pagina.locator('tr').filter({ hasText: ATIVIDADE }).first()

export default {
  numero: '10',
  titulo: 'Atividades e Minhas Atividades',
  arquivo: 'HausOne-Aula-10-Atividades',
  jaLogado: true,
  rotaInicial: '/Atividades',
  limpar: (banco) => banco.apagar('activities', 'description', ATIVIDADE),
  cenas: [
    {
      fala: 'Nesta aula você vai distribuir o trabalho da equipe em Atividades e acompanhar o seu dia em Minhas Atividades.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="activities-tabs"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Atividades abre com as suas e as de quem você coordena. As abas separam hoje, semana e atrasadas, e os filtros refinam por prioridade, responsável, projeto e status. A Visão Gerencial mostra as atividades do escritório inteiro.',
      acao: async (g, { pagina }) => {
        await g.mover('[data-tour="activities-filters"]')
        await g.espera(2500)
        const interruptor = pagina.locator('[data-tour="activities-manager"] [role="switch"]').first()
        if (await interruptor.isVisible().catch(() => false)) await g.clicar(interruptor)
        else await g.mover('[data-tour="activities-manager"]')
        await g.espera(1500)
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para distribuir trabalho, clique em Nova Atividade. Descrição, responsável e as datas de início e término são obrigatórios. Você pode ligar a atividade a um projeto ou a um cliente.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="activities-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#description'))
        await g.digitar(ATIVIDADE, { atraso: 50 })
        await g.clicar(dialogo.getByText('Responsável *', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option').filter({ hasText: ARQUITETA }).first())
        await g.clicar(dialogo.locator('#start_date'))
        await dialogo.locator('#start_date').fill('2026-11-24')
        await g.clicar(dialogo.locator('#end_date'))
        await dialogo.locator('#end_date').fill('2026-11-28')
        await g.clicar(dialogo.getByText('Projeto', { exact: true }).locator('xpath=..').getByRole('combobox'))
        await g.clicar(pagina.getByRole('option', { name: /Alphaville/ }).first())
        await g.espera(500)
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Atividade' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
        await g.mover(linha(pagina))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Quando a pessoa começa, clica em Começar agora, e o tempo passa a contar. Ao terminar, Concluir grava o tempo total na atividade.',
      acao: async (g, { pagina }) => {
        /* A atividade nova é a última linha: o aviso de "criada" fica por cima
           do botão dela até sumir. */
        await pagina.getByText(/Atividade criada/).first().waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {})
        await g.clicar(linha(pagina).getByRole('button', { name: /Começar agora/ }))
        await g.espera(3000)
        await g.clicar(linha(pagina).getByRole('button', { name: /Concluir/ }))
        await g.espera(2000)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Em Reordenar, você escolhe um colaborador e arrasta as atividades dele na ordem em que devem ser feitas. O número da ordem aparece na lista.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="activities-reorder"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.getByRole('combobox').first())
        await g.clicar(pagina.getByRole('option').first())
        await g.espera(3000)
        await g.clicar(dialogo.getByRole('button', { name: 'Cancelar' }))
        await g.espera(600)
      },
    },
    /* O Passo 5 vira duas cenas: a troca de conta, sem fala, e depois a fala
       aprovada já sobre Minhas Atividades. Numa cena só, a fala acabava antes
       de a tela chegar. */
    {
      selo: 'Passo 5 de 5',
      acao: async (g, { pagina }) => {
        await g.abrirGrupo('Equipe', 'Controle de Acesso')
        await g.clicar(g.link('Equipe'))
        await g.espera(1200)
        const pessoa = pagina.locator('tr').filter({ hasText: ARQUITETA }).first()
        await g.clicar(pessoa.locator('button[aria-haspopup="menu"]'))
        await g.clicar(pagina.getByRole('menuitem', { name: /Acessar como/ }))
        await g.clicar(pagina.getByRole('button', { name: /Acessar como Camila/ }))
        const voltar = pagina.getByRole('button', { name: /Voltar/ }).first()
        await voltar.waitFor({ state: 'visible', timeout: 30000 })
        await g.espera(1000)
        const minhas = g.barra('Minhas Atividades')
        if (!/MinhasAtividades/.test(pagina.url())) await g.clicar(minhas)
        await pagina.locator('[data-tour="my-stats"]').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(500)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Para quem executa, Minhas Atividades resume o dia: o que vence hoje, o que está em execução e o que atrasou, além dos projetos em que a pessoa é responsável no fluxo.',
      acao: async (g, { pagina }) => {
        const voltar = pagina.getByRole('button', { name: /Voltar/ }).first()
        await g.mover('[data-tour="my-stats"]')
        await g.espera(2000)
        await g.mover('[data-tour="my-project"]').catch(() => {})
        await g.espera(1500)
        await g.clicar(voltar)
        await pagina.locator('aside').getByText('Atividades', { exact: true }).first().waitFor({ state: 'visible', timeout: 30000 })
      },
    },
    {
      fala: 'Na próxima aula, vamos ver Recebíveis e a cobrança.',
      acao: async (g) => {
        await g.clicar(g.barra('Atividades'))
        await g.espera(1500)
      },
    },
  ],
}
