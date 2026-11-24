/*
  AULA 08 — Projetos e Mapa. Roteiro aprovado pelo usuário em 24/11/2026.
  Não grava nada: o Novo Projeto é cancelado, nenhuma foto sobe, nenhum pino
  é marcado. O mapa abre uma vez (carga na cota do Google, a mesma de prod).

  O pino é desenhado pelo Google dentro do mapa, sem elemento próprio na
  página. Clicar na propriedade da lista centraliza o mapa nela com zoom 18,
  então o pino fica no centro: o clique vai um pouco acima, na cabeça dele.
*/
export default {
  numero: '08',
  titulo: 'Projetos e Mapa',
  arquivo: 'HausOne-Aula-08-Projetos-e-mapa',
  jaLogado: true,
  rotaInicial: '/Projects',
  cenas: [
    {
      fala: 'Nesta aula você vai conhecer a lista de projetos do escritório e o mapa com a localização de cada obra.',
      acao: async (g) => {
        await g.espera(800)
        await g.mover('[data-tour="projects-search"]')
      },
    },
    {
      selo: 'Passo 1 de 5',
      fala: 'Em Projetos ficam todos os projetos, com cliente, tipo, cidade, prazos e status. Busque pelo nome do projeto ou do cliente, e use as abas para filtrar. O nome do cliente abre a ficha dele no CRM.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="projects-search"] input')
        await g.digitar('Alphaville', { atraso: 100 })
        await g.espera(1800)
        await pagina.keyboard.press('Control+A')
        await pagina.keyboard.press('Backspace')
        await g.mover('[data-tour="projects-tabs"]')
        await g.espera(1500)
        await g.mover('[data-tour="projects-client"]')
      },
    },
    {
      selo: 'Passo 2 de 5',
      fala: 'A maioria dos projetos nasce da aprovação de um contrato, mas você também pode cadastrar em Novo Projeto: nome e tipo são obrigatórios. Na lista, a alça muda a ordem, e o menu tem Editar e Excluir.',
      acao: async (g, { pagina }) => {
        await g.clicar('[data-tour="projects-new"]')
        const dialogo = pagina.getByRole('dialog')
        await g.mover(dialogo.locator('#name'))
        await g.espera(1200)
        await g.mover(dialogo.getByRole('combobox').first())
        await g.espera(1500)
        await g.clicar(dialogo.getByRole('button', { name: 'Cancelar' }))
        await g.espera(500)
        await g.mover('[data-tour="projects-grip"]')
        await g.espera(1200)
        await g.clicar('[data-tour="projects-menu"]')
        await g.espera(1500)
        await pagina.keyboard.press('Escape')
      },
    },
    {
      selo: 'Passo 3 de 5',
      fala: 'No Mapa de Projetos, a coluna da esquerda filtra por cliente, projeto, status, cidade e finalidade. Clique numa propriedade da lista para o mapa ir até ela.',
      acao: async (g, { pagina }) => {
        await g.clicar(g.barra('Mapa de Projetos'))
        await pagina.locator('[data-tour="map-list"]').waitFor({ state: 'visible', timeout: 20000 })
        await g.espera(2500)
        await g.mover('[data-tour="map-filters"]')
        await g.espera(1800)
        await g.clicar('[data-tour="map-list"]')
        await g.espera(2500)
      },
    },
    {
      selo: 'Passo 4 de 5',
      fala: 'Clique no pino para ver fotos, cliente, status e endereço. Ver Detalhes Completos abre o resumo com terreno, finalidade e loteamento, e lá você pode adicionar fotos e ajustar a localização.',
      acao: async (g, { pagina }) => {
        const canvas = await pagina.locator('[data-tour="map-canvas"]').boundingBox()
        const alvo = pagina.locator('[data-tour="map-canvas"]')
        await g.mover(alvo)
        for (const dy of [-18, -10, -26]) {
          await pagina.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2 + dy)
          await pagina.waitForTimeout(200)
          await pagina.mouse.down()
          await pagina.waitForTimeout(80)
          await pagina.mouse.up()
          if (await pagina.getByText('Ver Detalhes Completos').isVisible({ timeout: 1500 }).catch(() => false)) break
        }
        const detalhes = pagina.getByText('Ver Detalhes Completos')
        if (await detalhes.isVisible().catch(() => false)) {
          await g.espera(2500)
          await g.clicar(detalhes)
          await g.espera(3500)
        }
      },
    },
    {
      selo: 'Passo 5 de 5',
      fala: 'No canto do mapa, troque entre mapa, satélite, híbrido e relevo. Buscar Localização leva a qualquer endereço, e Nova Propriedade marca um ponto novo: é só clicar no lugar exato.',
      acao: async (g, { pagina }) => {
        await pagina.keyboard.press('Escape')
        await g.espera(600)
        const camadas = pagina.locator('[data-tour="map-layers"]')
        await g.clicar(camadas.getByRole('button', { name: /Satélite/ }))
        await g.espera(2200)
        await g.clicar(camadas.getByRole('button', { name: /^Mapa/ }))
        await g.espera(1000)
        await g.mover('[data-tour="map-geo"]')
        await g.espera(1500)
        await g.mover('[data-tour="map-new"]')
      },
    },
    {
      fala: 'Na próxima aula, vamos ver o Fluxo do Projeto.',
      acao: async (g) => {
        await g.espera(1500)
      },
    },
  ],
}
