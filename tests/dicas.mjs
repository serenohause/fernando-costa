/*
  A DICA "i" NO NAVEGADOR DE VERDADE (prototypes/dicas.html,
  src/components/shared/info-tip/InfoTip.tsx).

  COMO RODAR
    npm run dev          (em outro terminal, com .env apontando para dev)
    npm run test:dicas   (BASE_URL=http://localhost:5424 para outra porta)

  POR QUE ESTE ARQUIVO EXISTE
    Tudo o que a dica promete é comportamento de ponteiro e de foco, que só
    existe com a página montada:
    - abre 300ms depois do mouse parar em cima, e não antes;
    - abre na hora no foco do TECLADO; Esc fecha e o foco fica no ícone;
    - clique/toque abre e FIXA; clicar fora fecha; uma aberta por vez;
    - o "i" mora dentro de cartão clicável, e clicar nele NÃO pode abrir a
      janela do cartão — enquanto clicar no cartão continua abrindo;
    - Tab chega no cartão e no "i" separadamente; Enter no cartão abre;
    - dentro da janela de detalhe (Dialog modal), clicar no balão não fecha a
      janela e o primeiro Esc fecha só a dica.

  EXIGE
    - `npm run dev` no ar, com `.env` de DEV
    - `supabase/seed/credenciais.dev.local` com a conta de Diretora

  RESÍDUO
    Nenhum: o teste só lê. Toda escrita na API REST é bloqueada na rede.

  CUIDADO
    Lê a senha do arquivo de credenciais e NUNCA a imprime.
*/

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.BASE_URL ?? 'http://localhost:5173'

{
  const host = new URL(BASE).hostname
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') {
    console.error(`BASE_URL precisa apontar para a maquina local; recebi "${host}"`)
    process.exit(2)
  }
}

let ok = 0
let falhas = 0
const caso = (nome, esperado, obtido) => {
  if (String(esperado) === String(obtido)) {
    console.log(`PASS  ${nome.padEnd(64)} ${esperado}`)
    ok++
  } else {
    console.log(`FAIL  ${nome.padEnd(64)} esperado=${esperado} obtido=${obtido}`)
    falhas++
  }
}

function contaDiretora() {
  /* CREDENCIAIS troca o arquivo (worktree sem o .local, que não é versionado). */
  const texto = readFileSync(process.env.CREDENCIAIS ?? `${RAIZ}/supabase/seed/credenciais.dev.local`, 'utf8')
  const linhas = texto.split('\n')
  const i = linhas.findIndex((linha) => /funcao:\s*director/.test(linha))
  const bloco = linhas.slice(i, i + 4).join('\n')
  return { email: bloco.match(/email:\s*(\S+)/)?.[1], senha: bloco.match(/senha:\s*(\S+)/)?.[1] }
}

const navegador = await chromium.launch()
const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } })
/* Só leitura: qualquer escrita REST morre na rede. */
await contexto.route('**/rest/v1/**', (rota) => {
  const req = rota.request()
  return ['GET', 'HEAD', 'OPTIONS'].includes(req.method()) || req.url().includes('/rpc/') ? rota.continue() : rota.abort()
})
const pagina = await contexto.newPage()

const dica = (nome) => pagina.locator(`[data-info-tip][aria-label="Sobre: ${nome}"]`).first()
const aberta = () => pagina.locator('[role="tooltip"][id$="-dica"]:not([hidden])')
const balaoDe = async (nome) => {
  const id = await dica(nome).getAttribute('aria-describedby')
  return pagina.locator(`[id="${id}"]`)
}
const janela = () => pagina.locator('[role="dialog"][data-detail-window]')
const fora = () => pagina.mouse.click(700, 120)

try {
  const { email, senha } = contaDiretora()
  await pagina.goto(BASE, { waitUntil: 'networkidle' })
  await pagina.fill('#email', email)
  await pagina.fill('#password', senha)
  await pagina.click('button[type="submit"]')
  await pagina.waitForTimeout(2500)
  await pagina.goto(`${BASE}/Dashboard`, { waitUntil: 'networkidle' })
  await dica('Recebido').waitFor({ timeout: 20000 })

  console.log('\nInventário\n')
  caso('D1  Visão Geral tem 13 dicas', 13, await pagina.locator('[data-info-tip]').count())
  caso('D2  balão ligado por aria-describedby, com role tooltip', 'tooltip', await (await balaoDe('Recebido')).getAttribute('role'))

  console.log('\nMouse\n')
  const recebido = dica('Recebido')
  await recebido.hover()
  await pagina.waitForTimeout(120)
  caso('M1  antes de 300ms parado, nada abre', 0, await aberta().count())
  await pagina.waitForTimeout(350)
  caso('M2  depois de 300ms, abre a dica dele', true, await (await balaoDe('Recebido')).isVisible())
  const texto = await (await balaoDe('Recebido')).innerText()
  caso('M3  texto literal do inventário', true, texto.includes('Parcelas a receber pagas, pela data do pagamento dentro do período.'))
  const cartao = recebido.locator('xpath=ancestor::div[.//*[@data-stat-hit]][1]')
  const fundoComDica = await cartao.evaluate((el) => getComputedStyle(el).backgroundColor)
  await pagina.mouse.move(5, 500)
  await pagina.waitForTimeout(300)
  caso('M4  sair do ícone fecha (150ms)', 0, await aberta().count())
  await cartao.hover({ position: { x: 40, y: 80 } })
  await pagina.waitForTimeout(250)
  const fundoNoCartao = await cartao.evaluate((el) => getComputedStyle(el).backgroundColor)
  caso('M5  mouse no "i" não acende o cartão; no cartão, acende', true, fundoComDica !== fundoNoCartao)
  await pagina.mouse.move(5, 500)

  console.log('\nClique e toque\n')
  await recebido.click()
  await pagina.waitForTimeout(400)
  caso('C1  clique no "i" NÃO abre a janela do cartão', 0, await janela().count())
  caso('C2  clique no "i" abre a dica', 1, await aberta().count())
  await pagina.mouse.move(5, 500)
  await pagina.waitForTimeout(400)
  caso('C3  aberta por clique fica (fixa) ao tirar o mouse', 1, await aberta().count())
  await dica('Pago').click()
  await pagina.waitForTimeout(200)
  caso('C4  abrir outra fecha a primeira (uma por vez)', 1, await aberta().count())
  caso('C5  a aberta é a nova', true, await (await balaoDe('Pago')).isVisible())
  await fora()
  await pagina.waitForTimeout(200)
  caso('C6  clicar fora fecha', 0, await aberta().count())
  await dica('Pago').click()
  await dica('Pago').click()
  await pagina.waitForTimeout(200)
  caso('C7  segundo clique no mesmo "i" fecha', 0, await aberta().count())

  const tela = await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await tela.addCookies(await contexto.cookies())
  const estado = await pagina.evaluate(() => JSON.stringify(localStorage))
  const toque = await tela.newPage()
  await tela.route('**/rest/v1/**', (rota) =>
    ['GET', 'HEAD', 'OPTIONS'].includes(rota.request().method()) || rota.request().url().includes('/rpc/')
      ? rota.continue()
      : rota.abort(),
  )
  await toque.goto(BASE)
  await toque.evaluate((s) => Object.entries(JSON.parse(s)).forEach(([k, v]) => localStorage.setItem(k, v)), estado)
  await toque.goto(`${BASE}/Dashboard`, { waitUntil: 'networkidle' })
  const iToque = toque.locator('[data-info-tip][aria-label="Sobre: Recebido"]').first()
  await iToque.waitFor({ timeout: 20000 })
  await iToque.tap()
  await toque.waitForTimeout(500)
  caso('T1  toque abre e fica', 1, await toque.locator('[role="tooltip"][id$="-dica"]:not([hidden])').count())
  caso('T2  toque no "i" não abre a janela', 0, await toque.locator('[role="dialog"][data-detail-window]').count())
  const caixa = await toque.locator('[role="tooltip"][id$="-dica"]:not([hidden])').boundingBox()
  caso('T3  no celular o balão fica a 8px ou mais da borda', true, caixa.x >= 8 && caixa.x + caixa.width <= 390 - 8)
  await toque.touchscreen.tap(200, 30)
  await toque.waitForTimeout(300)
  caso('T4  tocar fora fecha', 0, await toque.locator('[role="tooltip"][id$="-dica"]:not([hidden])').count())
  await tela.close()

  console.log('\nTeclado\n')
  const alvo = pagina.locator('[data-stat-hit][aria-label^="Recebido"]')
  await alvo.focus()
  await pagina.keyboard.press('Tab')
  caso('K1  Tab sai do cartão e chega no "i" dele', 'Sobre: Recebido', await pagina.evaluate(() => document.activeElement?.getAttribute('aria-label')))
  caso('K2  foco do teclado abre na hora', 1, await aberta().count())
  await pagina.keyboard.press('Escape')
  caso('K3  Esc fecha', 0, await aberta().count())
  caso('K4  e o foco fica no ícone', 'Sobre: Recebido', await pagina.evaluate(() => document.activeElement?.getAttribute('aria-label')))
  await pagina.keyboard.press('Tab')
  caso('K5  blur fecha (nada aberto depois do Tab)', 0, await aberta().count())
  await alvo.focus()
  await pagina.keyboard.press('Enter')
  await janela().waitFor({ timeout: 10000 })
  caso('K6  Enter no cartão abre a janela, como antes', 1, await janela().count())

  console.log('\nDentro da janela\n')
  const iJanela = janela().locator('[data-info-tip]').first()
  await iJanela.waitFor({ timeout: 15000 })
  await iJanela.click()
  await pagina.waitForTimeout(200)
  caso('J1  dica abre dentro da janela', 1, await aberta().count())
  /* Clique de gente no meio do balão (sem a rolagem automática do Playwright). */
  const bb = await aberta().boundingBox()
  await pagina.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await pagina.waitForTimeout(300)
  caso('J2  clicar no balão não fecha a janela', 1, await janela().count())
  const zBalao = await aberta().evaluate((el) => Number(getComputedStyle(el).zIndex))
  caso('J3  balão fica acima da camada da janela', true, zBalao > 50001)
  await pagina.keyboard.press('Escape')
  await pagina.waitForTimeout(300)
  caso('J4  primeiro Esc fecha só a dica', '0/1', `${await aberta().count()}/${await janela().count()}`)
  await pagina.keyboard.press('Escape')
  await pagina.waitForTimeout(400)
  caso('J5  segundo Esc fecha a janela', 0, await janela().count())

  console.log('\nCartão clicável\n')
  await pagina.locator('[data-stat-hit][aria-label^="Pago"]').click()
  await janela().waitFor({ timeout: 10000 })
  caso('Q1  clique no cartão abre a janela', 1, await janela().count())
} finally {
  await navegador.close()
}

console.log(`\n${ok} ok, ${falhas} falha(s)\n`)
process.exit(falhas ? 1 : 0)
