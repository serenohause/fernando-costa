/*
  APRESENTAÇÃO DE UMA PÁGINA DO HAUSONE — prints reais + PDF.

    node materiais/one-pager/gerar.mjs              tira os prints e gera o PDF
    node materiais/one-pager/gerar.mjs --sem-prints só gera o PDF (prints já existem)

  De onde vem cada imagem
    Os prints saem do site de DEV (videos/config.mjs: APP_URL), logados como a
    diretora de teste (supabase/seed/credenciais.dev.local). Se a página
    autenticar em outro projeto que não o de dev, o script aborta.

  Nada é gravado no banco
    Toda requisição REST que não seja leitura é bloqueada no navegador (RPC de
    leitura passa). O formulário público do cliente não usa link real: abrir um
    link de verdade marca acesso no servidor, então a chamada à edge function
    `open-client-intake` é respondida aqui mesmo com um intake fictício e a tela
    real do formulário renderiza em cima disso. Os campos digitados no celular
    nunca são enviados.

  O que muda só no navegador do print
    - registros fora do seed somem pela mesma ocultação das aulas
      (videos/sobreposicao.js + lista OCULTAR), mais dois restos de teste;
    - o cursor e o selo das aulas ficam escondidos;
    - o nome do escritório de teste no topo da barra lateral vira "HAUSONE".

  Emoji nos crachás do app (ex: "Fiscalização") precisa de fonte de emoji no
  sistema, senão sai quadradinho: Noto Color Emoji em ~/.local/share/fonts.

  Saída
    prints em materiais/one-pager/prints/, PDF em SAIDA_PDF (Downloads do
    Windows) e um PNG da página para revisão em SAIDA_PNG.
*/
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP_URL, CHROME_LIBS, OCULTAR, PROJETO_DE_DEV, RAIZ } from '../../videos/config.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const PRINTS = resolve(AQUI, 'prints')
const SAIDA_PDF = process.env.SAIDA_PDF ?? '/mnt/c/Users/hugoc/Downloads/HausOne-apresentacao.pdf'
const SAIDA_PNG = process.env.SAIDA_PNG ?? '/tmp/claude-1000/s/828681929223/scratchpad/one-pager.png'
const PAGINA = { width: 1345, height: 896 }

const { chromium } = createRequire(resolve(RAIZ, 'package.json'))('playwright')
const SOBREPOSICAO = readFileSync(resolve(RAIZ, 'videos/sobreposicao.js'), 'utf8')
const ESCONDER = [...OCULTAR, 'teste api', 'ZZ Test']

const navegador = await chromium.launch({
  env: { ...process.env, LD_LIBRARY_PATH: [CHROME_LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
})

/* Roda dentro da página: esconde cursor/selo das aulas e troca o nome do
   escritório de teste pela marca. */
function ajustesDoPrint() {
  const trocar = () => {
    if (!document.head || !document.body) return
    if (!document.getElementById('__print-css')) {
      const s = document.createElement('style')
      s.id = '__print-css'
      s.textContent = '#__aula-cursor,#__aula-selo,.__aula-onda{display:none!important}'
      document.head.appendChild(s)
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      /* O nome vem do banco em caixa mista; a barra lateral põe em maiúscula
         por CSS. Embaixo dele vem a linha "HAUSONE", que ficaria repetida. */
      if (n.nodeValue.trim().toUpperCase() !== 'FC TESTE') continue
      n.nodeValue = 'HausOne'
      const sub = n.parentElement?.closest('h1')?.nextElementSibling
      if (sub && /hausone/i.test(sub.textContent)) sub.style.visibility = 'hidden'
    }
  }
  new MutationObserver(trocar).observe(document, { childList: true, subtree: true, characterData: true })
  addEventListener('DOMContentLoaded', trocar)
}

async function contexto(viewport, extra = {}) {
  const ctx = await navegador.newContext({
    viewport,
    deviceScaleFactor: 2,
    colorScheme: 'light',
    locale: 'pt-BR',
    timezoneId: 'America/Fortaleza',
    ...extra,
  })
  await ctx.addInitScript(() => localStorage.setItem('theme', 'light'))
  await ctx.addInitScript(`window.__aulaOcultar = ${JSON.stringify(ESCONDER)};`)
  await ctx.addInitScript(SOBREPOSICAO)
  await ctx.addInitScript(ajustesDoPrint)
  await ctx.route('**/rest/v1/**', (r) => {
    const metodo = r.request().method()
    if (['GET', 'HEAD', 'OPTIONS'].includes(metodo)) return r.continue()
    if (metodo === 'POST' && r.request().url().includes('/rest/v1/rpc/')) return r.continue()
    console.log(`   bloqueado: ${metodo} ${r.request().url()}`)
    return r.abort()
  })
  return ctx
}

const cred = readFileSync(resolve(RAIZ, 'supabase/seed/credenciais.dev.local'), 'utf8')
const bloco = cred.slice(cred.lastIndexOf('funcao: director'))
const email = bloco.match(/email:\s*(\S+)/)[1]
const senha = bloco.match(/senha:\s*(\S+)/)[1]

async function entrar(ctx) {
  const p = await ctx.newPage()
  await p.goto(APP_URL + '/login')
  await p.fill('#email', email)
  await p.fill('#password', senha)
  await p.click('button[type="submit"]')
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 })
  const refs = await p.evaluate(() =>
    Object.keys(localStorage).flatMap((k) => k.match(/^sb-([a-z0-9]+)-auth-token$/)?.slice(1) ?? []))
  if (!refs.length || refs.some((r) => r !== PROJETO_DE_DEV)) {
    console.error(`ABORTADO: a página autenticou em ${refs.join(', ') || 'nenhum projeto'}, não no de dev.`)
    process.exit(2)
  }
  return p
}

async function ir(p, rota) {
  await p.goto(APP_URL + rota)
  await p.waitForLoadState('networkidle')
  await p.waitForTimeout(2500)
}

/* Retângulo do primeiro ancestral, a partir do texto, com pelo menos `largura`
   pixels: a coluna, o cartão ou a seção que contém aquele rótulo. */
async function caixa(p, texto, largura) {
  return p.evaluate(([texto, largura]) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeValue.trim().toLowerCase() !== texto.toLowerCase()) continue
      let el = n.parentElement
      if (!el.getClientRects().length) continue
      while (el && el.getBoundingClientRect().width < largura) el = el.parentElement
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  }, [texto, largura])
}

async function recorte(p, nome, texto, largura, { altura = 640, folga = 6, acima = 0, ate = null } = {}) {
  const c = await caixa(p, texto, largura)
  if (!c) throw new Error(`recorte ${nome}: não achei "${texto}"`)
  const vp = p.viewportSize()
  const x = Math.max(0, c.x - folga)
  const clip = {
    x,
    y: Math.max(0, c.y - folga - acima),
    width: Math.min(vp.width - x, c.width + folga * 2),
    height: altura,
  }
  /* `ate`: não passa da borda de baixo desse elemento (o diálogo), senão o
     recorte pega o fundo escurecido da página. */
  if (ate) {
    const fim = await p.locator(ate).first().evaluate((el) => el.getBoundingClientRect().bottom)
    clip.height = Math.min(clip.height, fim - clip.y - 2)
  }
  await p.screenshot({ path: resolve(PRINTS, nome), clip })
  console.log(`   ${nome}`)
}

async function tirarPrints() {
  console.log('prints (dev):')

  /* Notebook: o quadro por fase, em tela de computador. */
  const desk = await contexto({ width: 1366, height: 854 })
  const d = await entrar(desk)
  await ir(d, '/Tasks')
  await d.screenshot({ path: resolve(PRINTS, 'notebook-fluxo-do-projeto.png') })
  console.log('   notebook-fluxo-do-projeto.png')
  await desk.close()

  /* Recortes dos cartões: tela estreita, onde o componente refaz a grade e
     o texto continua legível depois de reduzido. */
  const estreito = await contexto({ width: 360, height: 2200 })
  const e = await entrar(estreito)

  await ir(e, '/Negociacoes')
  await recorte(e, '01-pipeline.png', 'Lead recebido', 250, { altura: 600 })

  await e.getByRole('button', { name: 'Conferir' }).click()
  await e.waitForTimeout(2000)
  /* Primeiro briefing da lista, o único com divergência a conferir hoje no dev
     (o do seed, do Eduardo, já foi conferido). O recorte começa abaixo do
     endereço da obra: só o nome e o telefone, lado a lado. */
  await recorte(e, '02-conferencia.png', 'O nome do briefing é diferente do cadastro', 280,
    { altura: 740, folga: 10, ate: '[role="dialog"]' })
  await e.keyboard.press('Escape')

  await ir(e, '/MinhasAtividades')
  await recorte(e, '03-minhas-atividades.png', 'Meus Projetos (Responsável)', 320, { altura: 640 })

  await ir(e, '/Tasks')
  const cartao = e.locator('[data-rfd-draggable-id]').filter({ hasText: 'Sede administrativa' }).first()
  await cartao.scrollIntoViewIfNeeded()
  await cartao.locator('button').first().click()
  await e.waitForTimeout(600)
  await e.getByText('Diário do Projeto').first().click()
  await e.waitForTimeout(2500)
  await e.getByRole('button', { name: /Obra/ }).last().click()
  await e.waitForTimeout(2000)
  await recorte(e, '04-diario-de-obra.png', 'Pendências Abertas', 320, { altura: 660, folga: 8 })
  await e.keyboard.press('Escape')

  await ir(e, '/AccountsReceivable')
  await e.locator('button:has(svg.lucide-chevron-left)').first().click()
  await e.waitForTimeout(2500)
  await recorte(e, '05-recebiveis.png', 'Total', 320, { altura: 660, folga: 8 })
  await estreito.close()

  /* Celular: o formulário público do cliente. A abertura do link é respondida
     aqui (intake fictício); a rota genérica vem primeiro porque no Playwright
     a rota registrada por último é a que ganha. */
  const cel = await contexto({ width: 390, height: 844 }, { isMobile: true, hasTouch: true })
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await cel.route('**/functions/v1/**', (r) =>
    r.request().method() === 'OPTIONS' ? r.fulfill({ status: 200, headers: cors }) : r.abort())
  await cel.route('**/functions/v1/open-client-intake', (r) =>
    r.request().method() === 'OPTIONS'
      ? r.fallback()
      : r.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify({
            status: 'resolved',
            outcome: 'active',
            clientName: 'Marina e Paulo',
            expiresAt: new Date(Date.now() + 20 * 3600e3).toISOString(),
          }),
        }))
  const c = await cel.newPage()
  await c.goto(APP_URL + '/FormularioCliente?token=exemplo')
  await c.getByPlaceholder('Seu nome completo').waitFor({ timeout: 20000 })
  await c.getByPlaceholder('Seu nome completo').fill('Marina Duarte')
  await c.getByPlaceholder('(00) 00000-0000').fill('62999990000')
  await c.getByPlaceholder('seu@email.com').fill('marina@exemplo.com')
  await c.getByPlaceholder('Cidade').fill('Goiânia')
  await c.getByPlaceholder('UF').fill('GO')
  await c.locator(':focus').blur().catch(() => {})
  await c.waitForTimeout(800)
  await c.screenshot({ path: resolve(PRINTS, 'celular-briefing.png') })
  console.log('   celular-briefing.png')
  await cel.close()
}

async function gerarPdf() {
  console.log('pdf:')
  const ctx = await navegador.newContext({ viewport: PAGINA, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  await p.goto(pathToFileURL(resolve(AQUI, 'index.html')).href)
  await p.waitForLoadState('networkidle')
  await p.evaluate(() => document.fonts.ready)
  await p.waitForFunction(() => window.__pronto === true, null, { timeout: 20000 })
  await p.screenshot({ path: SAIDA_PNG })
  console.log(`   ${SAIDA_PNG}`)
  await p.pdf({
    path: SAIDA_PDF,
    width: `${PAGINA.width}px`,
    height: `${PAGINA.height}px`,
    printBackground: true,
    pageRanges: '1',
  })
  console.log(`   ${SAIDA_PDF}`)
  await ctx.close()
}

if (!process.argv.includes('--sem-prints')) await tirarPrints()
for (const f of ['notebook-fluxo-do-projeto.png', 'celular-briefing.png', '01-pipeline.png', '02-conferencia.png',
  '03-minhas-atividades.png', '04-diario-de-obra.png', '05-recebiveis.png']) {
  if (!existsSync(resolve(PRINTS, f))) throw new Error(`falta o print ${f}`)
}
await gerarPdf()
await navegador.close()
