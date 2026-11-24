/*
  AULA 02 — Montar o escritório: equipe, permissões e configurações. Roteiro
  aprovado pelo usuário em 24/11/2026. Só abre formulários e cancela: nada é
  gravado, e "Acessar como" aparece no menu sem ser executado (executar deixa
  registro de auditoria). Integrações fica fechada: lá dentro há chave.
*/
export default {
  numero: '02',
  titulo: 'Montar o escritório: equipe, permissões e configurações',
  arquivo: 'HausOne-Aula-02-Montar-o-escritorio',
  jaLogado: true,
  rotaInicial: '/Collaborators',
  cenas: [
    {
      fala: 'Nesta aula, o Diretor prepara o escritório para a equipe começar: cadastra as pessoas, define o que cada uma acessa e ajusta as configurações.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="team-new"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Em Equipe ficam todas as pessoas do escritório, com função, área e status. Só o Diretor mexe nesta tela. O selo sem login indica quem está cadastrado, mas ainda não entra no sistema.',
      acao: async (g) => {
        await g.mover('[data-tour="team-person"]')
        await g.espera(2500)
        await g.mover('[data-tour="team-no-login"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para cadastrar alguém, clique em Novo Membro. Nome, função e e-mail são obrigatórios. Para a pessoa entrar no sistema, defina uma senha provisória com pelo menos oito caracteres: no primeiro acesso, ela cria a própria senha. Depois é só clicar em Criar Colaborador.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="team-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#name'))
        await g.digitar('Paula Exemplo')
        await g.clicar(dialogo.getByRole('combobox').first())
        await g.clicar(pagina.getByRole('option', { name: 'Arquiteto', exact: true }))
        await g.clicar(dialogo.locator('#email'))
        await g.digitar('paula.exemplo@fc-teste.com.br', { atraso: 45 })
        await g.clicar(dialogo.locator('#senha_provisoria'))
        await g.digitar('provisoria2026', { atraso: 55 })
        await g.mover(dialogo.getByRole('button', { name: 'Criar Colaborador' }))
        await g.espera(1600)
        await g.clicar(dialogo.getByRole('button', { name: 'Cancelar' }))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'No menu de três pontos de cada pessoa ficam Editar, Permissões, Acessar como e Remover. Em Permissões, Acesso faz a tela aparecer na barra lateral, e Gerenciar deixa criar, editar e excluir. Os perfis prontos preenchem tudo de uma vez, e nada é gravado até você clicar em Salvar. Com Acessar como, o Diretor vê o sistema exatamente como aquela pessoa vê.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="team-menu"]')
        await g.espera(500)
        const permissoes = pagina.getByRole('menuitem', { name: 'Permissões' })
        await g.mover(permissoes)
        const acessarComo = pagina.getByRole('menuitem', { name: /Acessar como/ })
        if (await acessarComo.isVisible().catch(() => false)) await g.mover(acessarComo)
        await g.espera(600)
        await g.clicar(permissoes)
        const dialogo = pagina.getByRole('dialog')
        await dialogo.waitFor({ state: 'visible' })
        await g.espera(1500)
        await g.clicar(dialogo.getByRole('button', { name: 'Perfil Projetos' }))
        await g.espera(1500)
        await g.clicar(dialogo.getByRole('checkbox').nth(2))
        await g.espera(1200)
        await g.mover(dialogo.getByRole('button', { name: 'Salvar Controle de Acesso' }))
        await g.espera(5500)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Em Controle de Acesso chegam os pedidos de quem tentou entrar e ainda não faz parte da equipe. Ao aprovar, a pessoa entra sem nenhuma tela liberada, então configure as permissões dela logo em seguida.',
      acao: async (g) => {
        await g.abrirGrupo('Equipe', 'Controle de Acesso')
        await g.clicar(g.barra('Controle de Acesso'))
        await g.espera(1500)
        await g.mover('[data-tour="access-request"]')
        await g.espera(1800)
        await g.mover('[data-tour="access-approve"]')
        await g.espera(1500)
        await g.mover('[data-tour="access-reject"]')
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Em Configurações ficam as opções do escritório. Tipos de Serviço são os serviços oferecidos no Pipeline: o interruptor desativa um tipo sem apagar o histórico, e a alça muda a ordem. Em Quadros ficam as etapas do Fluxo do Projeto, e em Status Operacional, os crachás que pausam o prazo de uma tarefa.',
      acao: async (g) => {
        await g.clicar(g.barra('Configurações'))
        await g.espera(1500)
        await g.mover('[data-tour="settings-new"]')
        await g.espera(1500)
        await g.mover('[data-tour="settings-type-switch"]')
        await g.espera(1500)
        await g.mover('[data-tour="settings-type"]')
        await g.espera(1500)
        await g.clicar('[data-tour="settings-kanban"]')
        await g.espera(2500)
        await g.clicar('[data-tour="settings-tags"]')
        await g.espera(2000)
        await g.mover('[data-tour="settings-integrations"]')
      },
    },
    {
      fala: 'Com o escritório montado, a equipe já pode trabalhar. Na próxima aula, vamos cadastrar clientes no CRM.',
      acao: async (g) => {
        await g.abrirGrupo('Equipe', 'Controle de Acesso')
        await g.clicar(g.link('Equipe'))
        await g.espera(1500)
      },
    },
  ],
}
