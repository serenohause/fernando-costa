import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { CHROME_LIBS, ESCALA, OCULTAR, RAIZ, VIDEOS, VIEWPORT } from './config.mjs'

const { chromium } = createRequire(resolve(RAIZ, 'package.json'))('playwright')
const SOBREPOSICAO = readFileSync(resolve(VIDEOS, 'sobreposicao.js'), 'utf8')
const agora = () => Date.now() / 1000

/*
  GRAVA PELO SCREENCAST DO CHROME, quadro a quadro em JPEG, e não pelo
  recordVideo do Playwright: aquele sai em VP8 de taxa fixa, e texto miúdo
  borra. O screencast só manda quadro quando a tela muda; a montagem estica
  cada quadro até o seguinte pelo carimbo de tempo.
*/
export async function abrirGravador(pasta, { initScripts = [] } = {}) {
  rmSync(pasta, { recursive: true, force: true })
  mkdirSync(pasta, { recursive: true })
  const navegador = await chromium.launch({
    env: { ...process.env, LD_LIBRARY_PATH: [CHROME_LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  })
  const contexto = await navegador.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: ESCALA,
    colorScheme: 'dark',
    locale: 'pt-BR',
    timezoneId: 'America/Fortaleza',
  })
  for (const s of initScripts) await contexto.addInitScript(s)
  await contexto.addInitScript(`window.__aulaOcultar = ${JSON.stringify(OCULTAR)};`)
  await contexto.addInitScript(SOBREPOSICAO)
  const pagina = await contexto.newPage()
  const quadros = []
  let cdp = null

  return {
    pagina,
    async iniciar() {
      cdp = await contexto.newCDPSession(pagina)
      cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
        const arquivo = resolve(pasta, `q${String(quadros.length).padStart(6, '0')}.jpg`)
        writeFileSync(arquivo, Buffer.from(data, 'base64'))
        quadros.push({ arquivo, t: metadata.timestamp })
        await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      })
      await cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 92,
        maxWidth: VIEWPORT.width * ESCALA,
        maxHeight: VIEWPORT.height * ESCALA,
      })
      return agora()
    },
    async parar() {
      const fim = agora()
      await cdp?.send('Page.stopScreencast').catch(() => {})
      await navegador.close()
      return { quadros, fim }
    },
  }
}

/* Os gestos de quem está ensinando: cursor que anda, clique, digitação. */
export function gestos(pagina) {
  let pos = [VIEWPORT.width / 2, VIEWPORT.height / 2]
  const g = {
    espera: (ms) => pagina.waitForTimeout(ms),
    async mover(alvo, { ms = 650 } = {}) {
      /* A mesma marca pode existir duas vezes (versão de celular escondida e a
         de computador): fica com a que está visível. */
      const loc = (typeof alvo === 'string' ? pagina.locator(alvo) : alvo).filter({ visible: true }).first()
      await loc.waitFor({ state: 'visible', timeout: 15000 })
      await loc.scrollIntoViewIfNeeded().catch(() => {})
      /* Alvo colado na borda de baixo fica embaixo do aviso (toast) e do selo
         de passo; colado em cima, embaixo do cabeçalho fixo. Traz para o meio. */
      let box = await loc.boundingBox()
      if (box && (box.y < 90 || box.y + box.height > VIEWPORT.height - 140)) {
        await loc.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {})
        await pagina.waitForTimeout(250)
        box = await loc.boundingBox()
      }
      const destino = [box.x + box.width / 2, box.y + box.height / 2]
      const passos = Math.max(12, Math.round(ms / 16))
      const [x0, y0] = pos
      for (let i = 1; i <= passos; i++) {
        const k = i / passos
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
        await pagina.mouse.move(x0 + (destino[0] - x0) * e, y0 + (destino[1] - y0) * e)
        await pagina.waitForTimeout(16)
      }
      pos = destino
      return loc
    },
    async clicar(alvo, opts) {
      await g.mover(alvo, opts)
      await pagina.waitForTimeout(180)
      await pagina.mouse.down()
      await pagina.waitForTimeout(90)
      await pagina.mouse.up()
      await pagina.waitForTimeout(350)
    },
    /* Arrastar e soltar como uma pessoa: segura, sai do lugar devagar (a
       biblioteca do quadro só começa o arrasto depois de alguns pixels) e
       solta no alvo. `alvoY` escolhe a altura dentro do alvo, de 0 a 1. */
    async arrastar(origem, destino, { alvoY = 0.15, ms = 1100 } = {}) {
      await g.mover(origem)
      await pagina.waitForTimeout(200)
      await pagina.mouse.down()
      for (let i = 1; i <= 6; i++) {
        await pagina.mouse.move(pos[0] + i * 2, pos[1] + i)
        await pagina.waitForTimeout(30)
      }
      pos = [pos[0] + 12, pos[1] + 6]
      const loc = typeof destino === 'string' ? pagina.locator(destino).first() : destino
      const box = await loc.boundingBox()
      const fim = [box.x + box.width / 2, box.y + Math.min(box.height * alvoY, 120)]
      const passos = Math.round(ms / 16)
      const [x0, y0] = pos
      for (let i = 1; i <= passos; i++) {
        const k = i / passos
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
        await pagina.mouse.move(x0 + (fim[0] - x0) * e, y0 + (fim[1] - y0) * e)
        await pagina.waitForTimeout(16)
      }
      pos = fim
      await pagina.waitForTimeout(300)
      await pagina.mouse.up()
      await pagina.waitForTimeout(600)
    },
    async digitar(texto, { atraso = 75 } = {}) {
      await pagina.keyboard.type(texto, { delay: atraso })
    },
    selo: (texto) => pagina.evaluate((t) => window.__aulaSelo(t), texto),
    diagrama: (titulo, nos, segundos) =>
      pagina.evaluate(([a, b, c]) => window.__aulaDiagrama(a, b, c), [titulo, nos, segundos]),
    barra: (rotulo) => pagina.locator('aside').getByText(rotulo, { exact: true }).first(),
    async abrirGrupo(grupo, item) {
      if (!(await g.barra(item).isVisible().catch(() => false))) await g.clicar(g.barra(grupo))
    },
    link: (rotulo) => pagina.locator('aside a').filter({ hasText: new RegExp(`^\\s*${rotulo}\\s*$`) }).first(),
  }
  return g
}
