/*
  AULA 03 — Clientes no CRM. Roteiro aprovado pelo usuário em 24/11/2026.
  Cria de verdade o cliente fictício abaixo e o apaga antes e depois da
  gravação (`limpar`). O titular do Passo 4 é cancelado, não gravado.
*/
const CLIENTE = 'Cliente Exemplo da Aula'

const limparBusca = async (g, pagina) => {
  await g.clicar('[data-tour="crm-search"] input')
  await pagina.keyboard.press('Control+A')
  await pagina.keyboard.press('Backspace')
}

export default {
  numero: '03',
  titulo: 'Clientes no CRM',
  arquivo: 'HausOne-Aula-03-Clientes-no-CRM',
  jaLogado: true,
  rotaInicial: '/Clients',
  limpar: (banco) => banco.apagar('clients', 'name', CLIENTE),
  cenas: [
    {
      fala: 'Nesta aula você vai cadastrar e encontrar clientes no CRM, a base de leads e clientes do escritório. Todo o resto, da negociação ao contrato, parte daqui.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="crm-client"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'A lista mostra cada cliente com contato, localização e origem. O selo Com contrato marca quem já fechou com o escritório. A busca acha por nome, e-mail, telefone, cidade ou documento, e encontra também cônjuges e sócios cadastrados na ficha.',
      acao: async (g, { pagina }) => {
        await g.mover('[data-tour="crm-contract"]')
        await g.espera(2500)
        await g.clicar('[data-tour="crm-search"] input')
        await g.digitar('Beatriz', { atraso: 110 })
        await g.espera(2500)
        await limparBusca(g, pagina)
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para cadastrar, clique em Novo Lead. Nome, telefone, cidade, estado e país são obrigatórios. Se o documento, o e-mail ou o telefone já pertencer a outro cliente, o formulário avisa e oferece abrir esse cadastro. Clique em Criar Cliente, e ele já aparece na lista.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="crm-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#name'))
        await g.digitar(CLIENTE, { atraso: 55 })
        await g.clicar(dialogo.locator('#phone'))
        await g.digitar('11987654321', { atraso: 70 })
        await g.clicar(dialogo.locator('#address_city'))
        await g.digitar('Campinas', { atraso: 60 })
        await g.clicar(dialogo.locator('#address_state'))
        await g.digitar('SP', { atraso: 90 })
        const pais = dialogo.locator('#address_country')
        if (!(await pais.inputValue())) {
          await g.clicar(pais)
          await g.digitar('Brasil', { atraso: 70 })
        }
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Cliente' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(800)
        await g.clicar('[data-tour="crm-search"] input')
        await g.digitar('Exemplo da Aula', { atraso: 80 })
        await g.espera(1500)
        await g.mover('[data-tour="crm-client"]')
        await g.espera(1200)
        await limparBusca(g, pagina)
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Clique na linha para abrir a ficha. No topo ficam contato, documento, origem e endereços. Endereços de obra lista uma obra por projeto, e o Histórico do Cliente mostra projetos, valor faturado e ticket médio.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="crm-search"] input')
        await g.digitar('Beatriz Salgado', { atraso: 70 })
        await g.espera(1200)
        await g.clicar('[data-tour="crm-client"]')
        await pagina.waitForURL(/ClientDetail/, { timeout: 15000 })
        await g.espera(1800)
        await g.mover(pagina.getByText('Endereços de obra', { exact: false }).first())
        await g.espera(1800)
        await g.mover(pagina.getByText('Histórico do Cliente').first())
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Em Titulares e contatos você guarda cônjuge, sócio ou representante. Só o nome é obrigatório, e dá para marcar quem assina o contrato.',
      acao: async (g, { pagina }) => {
        const cabecalho = pagina.getByRole('heading', { name: 'Titulares e contatos' }).locator('xpath=../..')
        await g.clicar(cabecalho.getByRole('button', { name: 'Adicionar' }))
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#person-name'))
        await g.digitar('Carlos Exemplo', { atraso: 70 })
        const relacao = dialogo.getByRole('combobox').first()
        if (await relacao.isVisible().catch(() => false)) {
          await g.clicar(relacao)
          await g.clicar(pagina.getByRole('option').first())
        }
        await g.mover(dialogo.locator('#person-signer'))
        await g.espera(1500)
        await g.clicar(dialogo.getByRole('button', { name: 'Cancelar' }))
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'Editar Cliente abre o mesmo formulário do cadastro. Adicionar ao Pipeline já cria uma negociação com este cliente. E, na lista, o menu de três pontos tem Editar Perfil e Remover, que pede confirmação e não pode ser desfeito.',
      acao: async (g, { pagina }) => {
        await g.mover(pagina.getByRole('button', { name: 'Editar Cliente' }))
        await g.espera(1800)
        await g.mover(pagina.getByRole('button', { name: 'Adicionar ao Pipeline' }))
        await g.espera(1800)
        await g.clicar(g.barra('CRM'))
        await g.espera(1500)
        await g.clicar('[data-tour="crm-menu"]')
        await g.espera(400)
        await g.mover(pagina.getByRole('menuitem', { name: 'Editar Perfil' }))
        await g.espera(900)
        await g.mover(pagina.getByRole('menuitem', { name: 'Remover' }))
        await g.espera(1200)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      fala: 'Com o cliente cadastrado, o próximo passo é a negociação. Na próxima aula, vamos ver o Pipeline.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
