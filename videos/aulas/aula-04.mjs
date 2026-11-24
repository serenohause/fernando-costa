/*
  AULA 04 — Pipeline. Roteiro aprovado pelo usuário em 24/11/2026. Cria de
  verdade a negociação fictícia abaixo, ligada a uma cliente do seed, move de
  etapa, marca como ganha e desfaz. `limpar` apaga a negociação antes e depois
  da gravação; briefing, serviços e histórico de responsável saem em cascata.
*/
const NEGOCIACAO = 'Negociação Exemplo da Aula'

export default {
  numero: '04',
  titulo: 'Pipeline: da oportunidade à negociação ganha',
  arquivo: 'HausOne-Aula-04-Pipeline',
  jaLogado: true,
  rotaInicial: '/Negociacoes',
  limpar: (banco) => banco.apagar('negotiations', 'name', NEGOCIACAO),
  cenas: [
    {
      fala: 'Nesta aula você vai conhecer o Pipeline, o funil de vendas do escritório. Cada oportunidade começa em Lead recebido e termina ganha ou perdida.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-rfd-droppable-id]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'No topo ficam os números do funil. O aviso amarelo mostra as negociações paradas há mais de cinco dias. Na aba Funil, cada coluna é uma etapa, e as abas Ativas, Ganhas e Perdidas mostram as mesmas negociações em lista.',
      acao: async (g, { pagina }) => {
        await g.mover(pagina.getByText('Negociações Ativas').first())
        await g.espera(1500)
        await g.mover('[data-tour="pipeline-stalled"]')
        await g.espera(2500)
        await g.mover('[data-tour="pipeline-tabs"]')
        await g.espera(1500)
        await g.mover(pagina.locator('[data-rfd-droppable-id]').nth(1))
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'Para registrar uma oportunidade, clique em Nova Oportunidade. Nome, tipos de serviço e responsável são obrigatórios. Escolha também o cliente, a etapa e a origem do lead, e clique em Criar Negociação. Ela aparece na primeira coluna do funil.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="pipeline-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.clicar(dialogo.locator('#negotiation_name'))
        await g.digitar(NEGOCIACAO, { atraso: 55 })
        await g.clicar(dialogo.locator('#negotiation_client'))
        await g.clicar(pagina.getByPlaceholder('Buscar cliente pelo nome...'))
        await g.digitar('Beatriz', { atraso: 100 })
        await g.espera(600)
        await g.clicar(pagina.getByRole('button', { name: 'Beatriz Salgado Pinheiro', exact: true }))
        await g.clicar(dialogo.locator('[id^="service-"]').first())
        await g.clicar(dialogo.locator('#commercial_owner'))
        await g.clicar(pagina.getByRole('option').first())
        await g.clicar(dialogo.getByRole('button', { name: 'Criar Negociação' }))
        await dialogo.waitFor({ state: 'hidden', timeout: 15000 })
        await g.espera(1200)
        await g.mover(pagina.locator('[data-rfd-draggable-id]').filter({ hasText: NEGOCIACAO }))
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'Conforme a conversa avança, arraste o cartão para a próxima coluna. Arrastar só muda a etapa: a negociação continua ativa, mesmo em Fechamento.',
      acao: async (g, { pagina }) => {
        const cartao = pagina.locator('[data-rfd-draggable-id]').filter({ hasText: NEGOCIACAO })
        await g.arrastar(cartao, pagina.locator('[data-rfd-droppable-id]').nth(1))
        await g.espera(1500)
        await g.mover(pagina.locator('[data-rfd-draggable-id]').filter({ hasText: NEGOCIACAO }))
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Para encerrar, vá na aba Ativas. O visto verde marca como ganha, e o X vermelho como perdida. Ganhar exige cliente vinculado, e o sistema copia o link do formulário de briefing para você enviar ao cliente. Marcou por engano? É só clicar em Desfazer no próprio aviso.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="pipeline-tab-active"]')
        await g.espera(1200)
        const linha = pagina.locator('tr').filter({ hasText: NEGOCIACAO }).first()
        await g.mover(linha.locator('button[class*="text-rose-600"]'))
        await g.espera(1500)
        await g.clicar(linha.locator('button[class*="text-emerald-600"]'))
        const desfazer = pagina.getByRole('button', { name: 'Desfazer' })
        await desfazer.waitFor({ state: 'visible', timeout: 15000 })
        await g.espera(3500)
        await g.clicar(desfazer)
        await g.espera(2000)
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'No menu de três pontos do cartão ficam Editar e Excluir. E quando o cliente responde o briefing, ele aparece no aviso azul e em Briefings recebidos.',
      acao: async (g, { pagina }) => {
        await g.clicar(pagina.getByRole('tab', { name: /Funil/ }))
        await g.espera(1200)
        const cartao = pagina.locator('[data-rfd-draggable-id]').filter({ hasText: NEGOCIACAO })
        await g.clicar(cartao.locator('button[aria-haspopup="menu"]'))
        await g.espera(1800)
        await pagina.keyboard.press('Escape')
        await g.espera(400)
        await g.mover('[data-tour="pipeline-intake"]')
        await g.espera(1500)
        await g.mover('[data-tour="pipeline-briefings"]')
      },
    },
    {
      fala: 'Na próxima aula, vamos ver o briefing: o link que o cliente preenche e a conferência que vira contrato.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
