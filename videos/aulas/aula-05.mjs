/*
  AULA 05 — O briefing do cliente. Roteiro aprovado pelo usuário em 24/11/2026.

  `preparar` cria, fora da câmera, um cliente e uma negociação fictícios: o
  "Aplicar" da conferência grava no cliente, e não pode mexer em cliente do
  seed. O contrato não é gerado. `limpar` apaga negociação (o briefing sai em
  cascata) e cliente, antes e depois.
*/
const CLIENTE = 'Cliente Exemplo do Briefing'
const NEGOCIACAO = 'Negociação Exemplo do Briefing'

let link = null

export default {
  numero: '05',
  titulo: 'O briefing do cliente: do link à conferência',
  arquivo: 'HausOne-Aula-05-Briefing-do-cliente',
  jaLogado: true,
  rotaInicial: '/Negociacoes',
  async limpar(banco) {
    const n = await banco.apagar('negotiations', 'name', NEGOCIACAO)
    return n + (await banco.apagar('clients', 'name', CLIENTE))
  },
  async preparar(g, { pagina, APP_URL }) {
    await pagina.goto(APP_URL + '/Clients')
    await pagina.locator('[data-tour="crm-new"]').click()
    const d1 = pagina.getByRole('dialog')
    await d1.locator('#name').fill(CLIENTE)
    await d1.locator('#phone').pressSequentially('11977771234')
    await d1.locator('#address_city').fill('Campinas')
    await d1.locator('#address_state').pressSequentially('SP')
    if (!(await d1.locator('#address_country').inputValue())) await d1.locator('#address_country').fill('Brasil')
    await d1.getByRole('button', { name: 'Criar Cliente' }).click()
    await d1.waitFor({ state: 'hidden', timeout: 15000 })

    await pagina.goto(APP_URL + '/Negociacoes')
    await pagina.locator('[data-tour="pipeline-new"]').click()
    const d2 = pagina.getByRole('dialog')
    await d2.locator('#negotiation_name').fill(NEGOCIACAO)
    await d2.locator('#negotiation_client').click()
    await pagina.getByPlaceholder('Buscar cliente pelo nome...').fill('Exemplo do Briefing')
    await pagina.getByRole('button', { name: CLIENTE, exact: true }).click()
    await d2.locator('[id^="service-"]').first().click()
    await d2.locator('#commercial_owner').click()
    await pagina.getByRole('option').first().click()
    await d2.getByRole('button', { name: 'Criar Negociação' }).click()
    await d2.waitFor({ state: 'hidden', timeout: 15000 })
  },
  cenas: [
    {
      fala: 'Quando uma negociação é ganha, o cliente recebe um formulário de briefing. Nesta aula você vai ver o que ele preenche e como o escritório confere as respostas.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="pipeline-tabs"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Ao marcar a negociação como ganha, o link do formulário já vem copiado para você colar na conversa com o cliente. Ele vale vinte e quatro horas. Para copiar de novo, use o ícone de elo na aba Ganhas.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="pipeline-tab-active"]')
        await g.espera(1000)
        const linha = pagina.locator('tr').filter({ hasText: NEGOCIACAO }).first()
        await g.clicar(linha.locator('button[class*="text-emerald-600"]'))
        const aviso = pagina.getByText(/Link copiado! Envie ao cliente:/)
        await aviso.waitFor({ state: 'visible', timeout: 15000 })
        link = (await aviso.textContent()).match(/https?:\/\/\S+/)[0]
        await g.espera(3500)
        await g.clicar(pagina.getByRole('tab', { name: /Ganhas/ }))
        await g.espera(1200)
        const ganha = pagina.locator('tr').filter({ hasText: NEGOCIACAO }).first()
        await g.mover(ganha.locator('button:has(svg.lucide-link)'))
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'O cliente abre o link sem precisar de login. No primeiro passo, ele informa quem está preenchendo e os dados de contato. Se for o cônjuge ou um representante, o formulário pede o nome dele e deixa claro que os dados seguintes são do cliente.',
      acao: async (g, { pagina }) => {
        await pagina.goto(link)
        await pagina.locator('#full_name').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(1000)
        await g.clicar('#filled_by_relationship')
        await g.clicar(pagina.getByRole('option', { name: 'Sou o cliente' }))
        await g.clicar('#full_name')
        await pagina.keyboard.press('Control+A')
        await g.digitar(CLIENTE, { atraso: 45 })
        await g.clicar('#email')
        await g.digitar('cliente.exemplo@exemplo.com.br', { atraso: 40 })
        await g.clicar('#city')
        await pagina.keyboard.press('Control+A')
        await g.digitar('Sorocaba', { atraso: 70 })
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Depois vêm documento e endereço, e o endereço da obra. O CEP preenche a rua e o bairro sozinho. Ao clicar em Salvar e Enviar, as respostas chegam ao escritório. Cada link aceita um envio só.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.getByRole('button', { name: /Próximo/ }))
        await g.espera(800)
        await g.clicar('#address_zipcode')
        await g.digitar('01310100', { atraso: 90 })
        await g.espera(2200)
        await g.clicar('#address_number')
        await g.digitar('1000', { atraso: 90 })
        await g.clicar(pagina.getByRole('button', { name: /Próximo/ }))
        await g.espera(800)
        await g.clicar('#site_zipcode')
        await g.digitar('01310100', { atraso: 90 })
        await g.espera(2200)
        await g.clicar('#site_number')
        await g.digitar('1500', { atraso: 90 })
        await g.clicar('#site_city')
        await pagina.keyboard.press('Control+A')
        await g.digitar('São Paulo', { atraso: 70 })
        await g.clicar('#site_state')
        await pagina.keyboard.press('Control+A')
        await g.digitar('SP', { atraso: 90 })
        await g.clicar(pagina.getByRole('button', { name: /Salvar e Enviar/ }))
        await pagina.getByText('Dados Enviados com Sucesso', { exact: true }).first().waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(1200)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'No Pipeline, as respostas aparecem em Briefings recebidos. O briefing não altera o cadastro sozinho: em cada campo diferente, Aplicar grava o valor novo no cliente, e Manter cadastro dispensa a diferença.',
      acao: async (g, { pagina, APP_URL }) => {
        await pagina.goto(APP_URL + '/Negociacoes')
        await pagina.locator('[data-tour="pipeline-briefings"]').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(800)
        await g.clicar('[data-tour="pipeline-briefings"]')
        const dialogo = pagina.getByRole('dialog')
        await dialogo.waitFor({ state: 'visible' })
        await g.espera(800)
        await g.clicar(dialogo.getByRole('combobox').first())
        await g.clicar(pagina.getByRole('option').filter({ hasText: /Exemplo do Briefing/ }).first())
        await g.espera(1500)
        await g.clicar(dialogo.getByRole('button', { name: 'Aplicar' }).first())
        await g.espera(1500)
        const manter = dialogo.getByRole('button', { name: 'Manter cadastro' }).first()
        if (await manter.isVisible().catch(() => false)) await g.clicar(manter)
        await g.espera(1000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'O endereço da obra vai para o contrato desta negociação, sem mexer no cadastro do cliente. Com tudo conferido, Gerar contrato cria o contrato em Contratos e Propostas.',
      acao: async (g, { pagina }) => {
        const dialogo = pagina.getByRole('dialog')
        await g.mover(dialogo.getByText('Endereço da obra deste projeto'))
        await g.espera(2000)
        /* O botão de gerar só aparece com todas as diferenças resolvidas. */
        const aplicar = dialogo.getByRole('button', { name: 'Aplicar' })
        for (let i = 0; i < 15 && (await aplicar.count()); i++) {
          await g.clicar(aplicar.first(), { ms: 350 })
          await g.espera(500)
        }
        await g.mover(dialogo.getByRole('button', { name: 'Gerar contrato' }))
        await g.espera(1500)
      },
    },
    {
      fala: 'Na próxima aula, vamos ver o Orçamento por Cliente e os Fornecedores.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
