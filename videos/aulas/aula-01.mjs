/*
  AULA 01 — Primeiros passos e ordem dos cadastros. Roteiro aprovado pelo
  usuário em 23/11/2026. Cada cena: o selo, a fala (texto da legenda) e o que
  acontece na tela enquanto ela é dita. A cena dura o que for maior.
*/
const abrirSeFechado = async (g, grupo, item) => {
  if (!(await g.barra(item).isVisible().catch(() => false))) await g.clicar(g.barra(grupo))
}

export default {
  numero: '01',
  titulo: 'Primeiros passos e ordem dos cadastros',
  arquivo: 'HausOne-Aula-01-Primeiros-passos-e-ordem-dos-cadastros',
  rotaInicial: '/login',
  cenas: [
    {
      fala: 'Bem-vindo ao HausOne. Nesta primeira aula você vai entrar no sistema, conhecer a tela, aprender a pedir ajuda e entender em que ordem os cadastros acontecem.',
      acao: async (g) => {
        await g.espera(1200)
        await g.mover('#email')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Para entrar, use o e-mail e a senha provisória que o Diretor te passou. No primeiro acesso, o sistema pede para você criar a sua própria senha, com pelo menos oito caracteres. Esqueceu a senha? Fale com o Diretor: ele define uma nova senha provisória em Equipe.',
      acao: async (g, { email, senha, pagina }) => {
        await g.clicar('#email')
        await g.digitar(email)
        await g.clicar('#password')
        await g.digitar(senha, { atraso: 60 })
        await g.clicar('button[type="submit"]')
        await pagina.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
        await pagina.locator('aside a').first().waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(1500)
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'A barra lateral mostra só as telas liberadas para você. Financeiro e Equipe são grupos: clique para abrir. No rodapé ficam o seu perfil, a Central de ajuda e o botão Sair. Se faltar alguma tela, quem libera é o Diretor.',
      acao: async (g) => {
        await g.mover(g.barra('CRM'))
        await g.mover(g.barra('Pipeline'))
        await g.mover(g.barra('Projetos'))
        await g.espera(400)
        await g.clicar(g.barra('Financeiro'))
        await g.espera(1200)
        await g.mover(g.barra('Central de ajuda'))
        await g.espera(500)
        await g.mover(g.barra('Sair'))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'A lupa do cabeçalho procura em todo o sistema de uma vez: clientes, projetos, contratos, negociações e tarefas. E o sino avisa quando alguém te atribui uma tarefa ou quando um prazo seu vence.',
      acao: async (g, { pagina }) => {
        await g.clicar('header button:has(svg.lucide-search)')
        await g.espera(500)
        await g.digitar('Mariana', { atraso: 110 })
        await g.espera(2600)
        await pagina.keyboard.press('Escape')
        await g.espera(500)
        await g.clicar('header button[aria-label^="Notificações"]')
        await g.espera(2200)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Em qualquer tela, o botão de interrogação mostra um tour guiado do que existe ali. E na Central de ajuda estão os guias completos, na ordem em que você vai usar o sistema.',
      acao: async (g, { pagina }) => {
        await g.clicar('header button[aria-label="Tour guiado desta tela"]')
        await g.espera(2200)
        const proximo = pagina.locator('.driver-popover-next-btn')
        if (await proximo.isVisible().catch(() => false)) {
          await g.clicar(proximo)
          await g.espera(2200)
        }
        await pagina.keyboard.press('Escape')
        await g.espera(500)
        await g.clicar(g.barra('Central de ajuda'))
        await g.espera(1500)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Agora, a ordem dos cadastros, porque cada um alimenta o seguinte.',
      acao: async (g, { duracaoFala }) => {
        await g.diagrama('A ordem dos cadastros', [
          ['1', 'Equipe e configurações'],
          ['2', 'Cliente no CRM'],
          ['3', 'Negociação no Pipeline'],
          ['4', 'Briefing do cliente'],
          ['5', 'Contrato'],
          ['6', 'Projeto e Fluxo'],
          ['7', 'Recebíveis'],
        ], Math.max(duracaoFala - 0.5, 3))
        await g.espera(Math.round(duracaoFala * 1000) + 3000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Primeiro, o Diretor monta o escritório: a equipe, as permissões e as configurações.',
      acao: async (g) => {
        await g.diagrama(null, null)
        await abrirSeFechado(g, 'Equipe', 'Controle de Acesso')
        await g.clicar(g.link('Equipe'))
        await g.espera(1600)
        await g.clicar(g.barra('Configurações'))
        await g.espera(1200)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Depois vem o cliente, no CRM.',
      acao: async (g) => {
        await g.clicar(g.barra('CRM'))
        await g.espera(1000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'A negociação nasce no Pipeline e, quando é ganha, envia o briefing ao cliente.',
      acao: async (g) => {
        await g.clicar(g.barra('Pipeline'))
        await g.espera(1000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Do briefing conferido sai o contrato.',
      acao: async (g) => {
        await g.clicar(g.barra('Contratos & Propostas'))
        await g.espera(1000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Aprovar a proposta cria o projeto e o cartão no Fluxo do Projeto,',
      acao: async (g) => {
        await g.clicar(g.barra('Projetos'))
        await g.espera(1300)
        await g.clicar(g.barra('Fluxo do Projeto'))
        await g.espera(1000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'e as parcelas do contrato viram recebíveis no financeiro.',
      acao: async (g) => {
        await abrirSeFechado(g, 'Financeiro', 'Recebíveis')
        await g.clicar(g.barra('Recebíveis'))
        await g.espera(1200)
      },
    },
    {
      fala: 'Nas próximas aulas, vamos ver cada um desses passos em detalhe. Até lá!',
      acao: async (g) => {
        await g.clicar(g.barra('Central de ajuda'))
        await g.espera(1500)
      },
    },
  ],
}
