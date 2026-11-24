/*
  AULA 13 — Os painéis de acompanhamento. Roteiro aprovado pelo usuário em
  24/11/2026. Só navega e abre listas: nada é criado nem alterado.
*/
export default {
  numero: '13',
  titulo: 'Os painéis de acompanhamento',
  arquivo: 'HausOne-Aula-13-Paineis',
  jaLogado: true,
  rotaInicial: '/Dashboard',
  cenas: [
    {
      fala: 'Nesta última aula você vai ver os três painéis que resumem o escritório: o geral, o executivo e o comercial.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="overview-finance"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'A Visão Geral começa pelo mês. Receita Prevista soma tudo o que vence no mês, Receita Recebida só o que já entrou, e o Resultado é o recebido menos as despesas pagas.',
      acao: async (g, { pagina }) => {
        await g.mover('[data-tour="overview-month"]')
        await g.espera(1800)
        const cartoes = pagina.locator('[data-tour="overview-finance"]')
        await g.mover(cartoes.getByText('Receita Prevista'))
        await g.espera(1500)
        await g.mover(cartoes.getByText('Receita Recebida'))
        await g.espera(1500)
        await g.mover(cartoes.getByText('Resultado'))
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Mais abaixo ficam as contas em atraso, os projetos por etapa e as entregas dos próximos quinze dias, que não dependem do mês escolhido. O nome do cliente abre a ficha dele.',
      acao: async (g) => {
        await g.mover('[data-tour="overview-overdue"]')
        await g.espera(1500)
        await g.mover('[data-tour="overview-client"]')
        await g.espera(1200)
        await g.mover('[data-tour="overview-stages"]')
        await g.espera(1500)
        await g.mover('[data-tour="overview-deliveries"]')
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'O Painel Executivo filtra por período, projeto e colaborador. Ele mostra as atividades em andamento, concluídas e atrasadas, a produtividade, e os projetos ativos, aguardando cliente, em risco ou bloqueados.',
      acao: async (g, { pagina }) => {
        await g.clicar(g.barra('Painel Executivo'))
        await pagina.locator('[data-tour="executive-filters"]').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(1200)
        const filtros = pagina.locator('[data-tour="executive-filters"]')
        await g.clicar(filtros.getByRole('combobox').first())
        await g.clicar(pagina.getByRole('option', { name: 'Este mês' }))
        await g.espera(1200)
        await g.mover('[data-tour="executive-activities"]')
        await g.espera(2000)
        await g.mover('[data-tour="executive-projects"]')
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Em Capacidade do Time, veja quantos projetos cada pessoa tem e clique nela para abrir a lista. Evolução dos Projetos mostra o progresso médio e quem está abaixo de trinta ou acima de oitenta por cento.',
      acao: async (g, { pagina }) => {
        const time = pagina.locator('[data-tour="executive-team"]')
        await g.mover(time)
        await g.espera(800)
        const pessoa = time.locator('button, [role="button"]').first()
        if (await pessoa.isVisible().catch(() => false)) {
          await g.clicar(pessoa)
          await g.espera(2500)
          await pagina.keyboard.press('Escape')
          await g.espera(500)
        }
        await g.mover('[data-tour="executive-progress"]')
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'O Painel Comercial mostra o funil de hoje: negociações ativas, valor em negociação e as que estão em risco. Ganhos, perdas e taxa de conversão seguem o mês escolhido, e Negociações Paradas aponta os gargalos.',
      acao: async (g, { pagina }) => {
        await g.clicar(g.barra('Painel Comercial'))
        await pagina.locator('[data-tour="commercial-funnel"]').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(1000)
        await g.mover('[data-tour="commercial-funnel"]')
        await g.espera(1800)
        await g.mover('[data-tour="commercial-won"]')
        await g.espera(1500)
        await g.mover('[data-tour="commercial-lost"]')
        await g.espera(1500)
        await g.mover('[data-tour="commercial-stalled"]')
      },
    },
    {
      fala: 'Com isso, você conhece o HausOne de ponta a ponta. Em qualquer dúvida, o botão de interrogação e a Central de ajuda estão sempre à mão.',
      acao: async (g) => {
        await g.mover('header button[aria-label="Tour guiado desta tela"]')
        await g.espera(1200)
        await g.clicar(g.barra('Central de ajuda'))
        await g.espera(1500)
      },
    },
  ],
}
