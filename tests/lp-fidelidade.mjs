/*
  A landing page construída é IGUAL ao protótipo aprovado, pixel por pixel.

  POR QUE ESTE TESTE EXISTE
    O CLAUDE.md diz que o protótipo aprovado é a fonte da verdade visual e que
    divergência sutil — "um espaçamento diferente, uma cor parecida, um
    breakpoint que não bate" — conta como bug de implementação, não como
    polimento. Até aqui isso era uma promessa conferida a olho.

    Ela é especialmente frágil nesta página, porque o protótipo roda no CDN do
    Tailwind v3 e a página roda no v4, e as duas versões divergem em coisas que
    ninguém nota lendo o diff: o `shadow-sm` do v3 virou `shadow-xs` no v4, o
    `outline-none` virou `outline-hidden`, a cor padrão de borda deixou de ser
    gray-200 e passou a ser currentColor, o `ring` deixou de ter 3px e passou a
    ter 1px. Qualquer uma dessas muda a tela em silêncio.

    Existe ainda uma armadilha pior, de categoria diferente: `@theme` sem
    `inline` congelaria as cores no `:root` e as seções escuras sairiam claras.
    Isso NÃO aparece em teste de unidade nenhum. Aparece aqui.

  O QUE ELE AFIRMA
    Zero pixel de diferença em 1280, 768 e 375, do topo até o fim do rodapé.
    O protótipo é mais alto porque tem a ÁREA DE DEMONSTRAÇÃO depois do rodapé
    (aparato de revisão, que não vai para produção); a comparação corta as duas
    imagens na altura da menor, que é exatamente o fim do rodapé.

  UMA FONTE DA VERDADE POR PÁGINA (27/11/2026)
    A LP (/lp/) inteira, com a seção de planos (8-A), é prototypes/
    lp-hausone.html: desde o protótipo "LP com foco na assinatura" a seção de
    planos mora lá. As duas páginas da assinatura, o formulário (/lp/assinar/)
    e a confirmação do pagamento (/lp/confirmada/), são prototypes/
    assinatura.html (telas 2 e 4). Então a comparação é:

      1. LP inteira × lp-hausone.html, com #planos e tudo, sem esconder nada.
         (Até 27/11 a LP era comparada com #planos escondido, porque a seção
         ainda não existia em lp-hausone.html.)
      2. A seção de planos no ANUAL × a mesma seção em lp-hausone.html, no
         anual, recorte contra recorte. A captura da página inteira só vê o
         estado em que ela nasce (mensal); o anual é texto trocado pelo JS,
         e cada lado tem o seu (lp.js lê src/lib/plan-catalog.ts, o
         protótipo tem uma tabela local), então precisa da própria prova.
      3. Cada página da assinatura × a moldura dela em assinatura.html,
         recorte a recorte (screenshot do elemento): o formulário (primeira
         vez, erro de envio vazio, volta do Stripe) e a confirmação.

    OS RECORTES DE PLANOS CONTRA assinatura.html (TELA 1) SAÍRAM. Eles
    existiam porque lp-hausone.html não tinha a seção; agora ela é comparada
    dentro da LP inteira, contra a fonte da verdade da LP. Comparar a mesma
    seção também com a tela 1 seria a mesma prova duas vezes, contra dois
    protótipos — e no dia em que um deles mudasse sem o outro, o teste
    acusaria divergência contra o protótipo que deixou de mandar na seção.

    A MOLDURA É ESTICADA À LARGURA DA JANELA. No protótipo cada tela mora numa
    moldura tracejada dentro de uma página de 80rem, e as fontes fluidas usam
    `cqi` (largura da moldura) onde a página usa `vw` (largura da janela). Com
    a moldura sem borda e sem a margem da página, 1cqi = 1vw e as duas
    escalas coincidem; é a condição em que o protótipo diz o que a página
    deve mostrar naquela largura. O mesmo estilo injetado esconde o que é
    chrome de protótipo e não vai para a página: a etiqueta "rascunho" dos
    preços, o tracejado de "o que é novo" e a barra de controles (que é
    `sticky` e cobriria o recorte).

    O RELÓGIO É FIXADO em 26/11/2026 nas duas páginas: o formulário calcula a
    trilha do teste a partir de hoje, e o protótipo escreve 26/11, 09/12 e
    10/12. A confirmação lê e-mail e escritório do sessionStorage, que o teste
    preenche com os dados fictícios do protótipo.

    O FOCO SAI ANTES DA CAPTURA DE ERRO. O formulário leva o cursor ao primeiro
    campo inválido (acessibilidade, como o de lead); o protótipo não faz isso,
    e o anel de foco seria a única diferença. Estado de foco é do navegador,
    não do layout.

  POR QUE COM prefers-reduced-motion
    A página revela conteúdo ao rolar e o carrossel de depoimentos anda sozinho.
    Sem desligar o movimento, duas capturas da MESMA página diferem entre si e
    a comparação não provaria nada. Com `reducedMotion: 'reduce'` o JS não
    escreve a marca `.anim`, a página nasce inteira e o carrossel para — que é,
    de propósito, o estado em que ela já precisa estar correta.

  DEPENDE DA INTERNET: o protótipo carrega o Tailwind pelo CDN e as duas
  páginas carregam a fonte do Google. Sem rede, este teste não roda — e é o
  preço de comparar contra o protótipo como ele é, em vez de contra uma cópia
  dele.

  COMO RODAR
    npm run test:lp-fidelidade

  RESÍDUO
    Nenhum: build e capturas vão para mkdtemp, apagado na saída. Quando há
    diferença, o recorte dela é copiado para ./lp-divergencia-<largura>.png na
    raiz do projeto, porque imagem apagada não ajuda ninguém a entender a falha.
*/

import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createServer } from 'node:http'
import { copyFileSync, createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'

const RAIZ = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const LARGURAS = [1280, 768, 375]

/*
  TOLERÂNCIA DE 1 EM 255 POR CANAL, e ela foi medida, não escolhida.

  A comparação era de igualdade exata e passava com zero. Ao acrescentar dois
  campos ao formulário do fim (migration 0124), o teste acusou 171 pixels
  diferentes em 1280, e NENHUM em 768 nem em 375.

  Medido, pixel a pixel: a maior diferença entre os 171 era de **1 em 255**, a
  mediana 1, e a distribuição inteira era 1. E eles ficavam entre y=211 e y=728,
  ou seja na maquete do sistema lá no topo, uma imagem com transformação 3D que
  eu não toquei, mais de onze mil pixels ACIMA do formulário que mudou.

  Não existe mecanismo de layout pelo qual uma mudança no rodapé mova pixel do
  topo. O que existe é rasterização: o documento ficou ~116px mais alto, e o
  Chromium rasteriza camada transformada em função da geometria do documento.
  Confirmado por bisseção: revertendo só a mudança do topo, os 171 continuavam;
  o gatilho era a altura.

  POR QUE 1 E NÃO MAIS. Diferença de anti-aliasing fica em 1 ou 2; divergência
  de verdade (um espaçamento, uma cor "parecida", um breakpoint que não bate)
  produz dezenas ou centenas por canal. Com teto 1, o teste continua acusando
  tudo que o CLAUDE.md chama de bug de implementação, e para de acusar o
  compositor do navegador.
*/
const TOLERANCIA = 1

const temporario = mkdtempSync(join(tmpdir(), 'lp-fidelidade-'))
process.on('exit', () => rmSync(temporario, { recursive: true, force: true }))

const construido = join(temporario, 'dist')
execSync(`npx vite build --outDir ${construido} --emptyOutDir --logLevel error`, {
  cwd: RAIZ,
  stdio: 'inherit',
})

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

/*
  A CSP DA LP SAI DO vercel.json, E NÃO DE UMA CÓPIA AQUI.

  O servidor de teste manda na página o mesmo cabeçalho que a Vercel vai mandar,
  e isso faz este teste cobrir uma coisa que ele não cobria: CSP que bloqueie a
  folha de estilo ou a fonte muda a tela inteira, e o diff de pixel acusa. Sem
  isto, uma CSP errada só apareceria em produção.

  Ler do vercel.json em vez de repetir o valor é o ponto: cópia diverge, e a que
  ninguém está olhando é a que fica velha.
*/
function cspDaLp() {
  const vercel = JSON.parse(readFileSync(join(RAIZ, 'vercel.json'), 'utf8'))
  const regra = (vercel.headers ?? []).find((h) => h.source === '/lp')
  const csp = regra?.headers?.find((h) => h.key === 'Content-Security-Policy')?.value
  if (!csp) {
    console.error('não achei a Content-Security-Policy de /lp no vercel.json')
    process.exit(2)
  }
  return csp
}

const CSP = cspDaLp()

function servir(diretorio, { comCsp = false } = {}) {
  const s = createServer((req, res) => {
    /* `normalize` e o prefixo conferido depois: nem servidor de teste deve
       entregar o disco inteiro por causa de um `..` no caminho. */
    const pedido = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '')
    let caminho = join(diretorio, pedido)
    if (existsSync(caminho) && statSync(caminho).isDirectory()) caminho = join(caminho, 'index.html')
    if (!caminho.startsWith(diretorio) || !existsSync(caminho)) {
      res.writeHead(404).end('nao encontrado')
      return
    }
    const cabecalhos = { 'Content-Type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }
    /* Só no documento: a CSP dele é que governa os subrecursos, onde quer que
       eles estejam. O protótipo NÃO recebe a CSP — ele carrega o Tailwind pelo
       CDN, que a política bloquearia de propósito. */
    if (comCsp && extname(caminho) === '.html') cabecalhos['Content-Security-Policy'] = CSP
    res.writeHead(200, cabecalhos)
    createReadStream(caminho).pipe(res)
  })
  return new Promise((pronto) => s.listen(0, '127.0.0.1', () => pronto({ s, porta: s.address().port })))
}

const alvoLp = await servir(construido, { comCsp: true })
const alvoProto = await servir(RAIZ)

const PAGINAS = [
  ['proto', `http://127.0.0.1:${alvoProto.porta}/prototypes/lp-hausone.html`],
  ['lp', `http://127.0.0.1:${alvoLp.porta}/lp/`],
]

const nav = await chromium.launch()
const medidas = {}

for (const [nome, url] of PAGINAS) {
  for (const w of LARGURAS) {
    const ctx = await nav.newContext({
      viewport: { width: w, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    const p = await ctx.newPage()
    const problemas = []
    p.on('console', (m) => m.type() === 'error' && problemas.push(m.text()))
    p.on('pageerror', (e) => problemas.push(String(e)))
    p.on('requestfailed', (r) => problemas.push(`requisição falhou: ${r.url()}`))
    const resposta = await p.goto(url, { waitUntil: 'networkidle' })
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(600)
    medidas[`${nome}-${w}`] = {
      csp: (await resposta.headerValue('content-security-policy')) ?? '',
      estouro: await p.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
      iconesNaoTrocados: await p.locator('i[data-lucide]').count(),
      /* CÓPIA, e tirada ANTES da sonda da CSP: a sonda provoca uma recusa de
         propósito, e ela não pode contar como "algo falhou ao carregar". */
      problemas: [...problemas],
    }
    await p.screenshot({ path: join(temporario, `${nome}-${w}.png`), fullPage: true })

    /*
      A SONDA DA CSP VEM POR ÚLTIMO, depois da captura.

      Injetar um script de OUTRA origem tem que ser recusado, e é isso que prova
      que a política está sendo APLICADA, e não apenas enviada: CSP malformada o
      navegador ignora com um aviso, e aí "nada foi recusado" passaria vazio
      justamente quando não houvesse política nenhuma.
    */
    medidas[`${nome}-${w}`].scriptDeFora = await p
      .addScriptTag({ url: 'https://cdn.tailwindcss.com' })
      .then(() => 'carregou')
      .catch(() => 'recusado')

    await ctx.close()
  }
}

/* ------------------------------------------------- assinatura: recortes */

/*
  TOLERÂNCIA DOS RECORTES: 2 EM 255, e não 1, e também medida. Com geometria
  idêntica ao milésimo de pixel (conferida por getBoundingClientRect nos dois
  lados), o formulário de assinatura em 1280 ainda mostrava DOIS pixels com
  diferença 2, na borda vertical lisa de um campo em pílula. É o mesmo
  anti-aliasing do compositor que o comentário de TOLERANCIA descreve ("fica
  em 1 ou 2"), sem mecanismo de layout por trás. Divergência de verdade segue
  dando dezenas ou centenas por canal.
*/
const TOLERANCIA_RECORTE = 2

const PROTO_ASSINATURA = `http://127.0.0.1:${alvoProto.porta}/prototypes/assinatura.html`
const DIA_DA_ASSINATURA = new Date(2026, 10, 26, 12, 0, 0)

/* Moldura na largura da janela, sem o chrome de protótipo. */
const ESTILO_MOLDURA = `
  .proto-page { max-width: none !important; padding: 0 !important; }
  .frame { border: 0 !important; border-radius: 0 !important; }
  .proto-controls { display: none !important; }
  .proto-draft { display: none !important; }
  .show-new .is-new { outline: none !important; }
`

/* Os dados fictícios do protótipo, no formato de lp/assinatura-sessao.js. */
const SESSAO_DO_PROTOTIPO = {
  escritorio: 'Ateliê Exemplo',
  nome: 'Ana Ribeiro',
  email: 'ana@example.com',
  plano: 'profissional',
  ciclo: 'mensal',
  termos: true,
  inicio: DIA_DA_ASSINATURA.getTime(),
}

const PROTO_LP = `http://127.0.0.1:${alvoProto.porta}/prototypes/lp-hausone.html`

/*
  Cada recorte: [nome, página do protótipo, seletor lá, endereço da LP,
  seletor aqui, preparo (recebe a página e de que lado ela é)].
*/
const RECORTES = [
  [
    'planos-anual',
    PROTO_LP,
    '#planos',
    '/lp/',
    '#planos',
    async (p) => {
      await p.click('[data-ciclo] button[data-v="anual"]')
    },
  ],
  ['assinar', PROTO_ASSINATURA, '#t2 .frame > .lp', '/lp/assinar/?plano=profissional&ciclo=mensal', '[data-pagina-assinar]', null],
  [
    'assinar-erro',
    PROTO_ASSINATURA,
    '#t2 .frame > .lp',
    '/lp/assinar/?plano=profissional&ciclo=mensal',
    '[data-pagina-assinar]',
    async (p, lado) => {
      await p.click(lado === 'proto' ? '#t2 button[type="submit"]' : '[data-assinar-enviar]')
      await p.evaluate(() => document.activeElement?.blur())
    },
  ],
  [
    'assinar-voltou',
    PROTO_ASSINATURA,
    '#t2 .frame > .lp',
    '/lp/assinar/?plano=profissional&ciclo=mensal&checkout=cancelado',
    '[data-pagina-assinar]',
    async (p, lado) => {
      if (lado === 'proto') {
        await p.click('[data-seg="form"] button[data-v="voltou"]')
        await p.click('[data-fill]')
      }
    },
  ],
  ['confirmada', PROTO_ASSINATURA, '#t4 .frame > .lp', '/lp/confirmada/', '[data-pagina-confirmada]', null],
]

const recortes = {}
for (const [nomeRecorte, paginaProto, seletorProto, caminhoLp, seletorLp, preparo] of RECORTES) {
  for (const w of LARGURAS) {
    for (const lado of ['proto', 'lp']) {
      const ctx = await nav.newContext({
        viewport: { width: w, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      })
      const p = await ctx.newPage()
      const problemas = []
      p.on('pageerror', (e) => problemas.push(String(e)))
      if (lado === 'lp') p.on('console', (m) => m.type() === 'error' && problemas.push(m.text()))
      await p.clock.setFixedTime(DIA_DA_ASSINATURA)
      if (lado === 'lp') {
        await p.addInitScript((dados) => {
          sessionStorage.setItem('hausone.assinatura', JSON.stringify(dados))
        }, SESSAO_DO_PROTOTIPO)
      }
      await p.goto(lado === 'proto' ? paginaProto : `http://127.0.0.1:${alvoLp.porta}${caminhoLp}`, {
        waitUntil: 'networkidle',
      })
      await p.evaluate(() => document.fonts.ready)
      /*
        O RECORTE COMEÇA NO PIXEL ZERO DOS DOIS LADOS. Tudo o que vem antes
        dele sai do fluxo: no protótipo, as outras telas e o rótulo da tela;
        na LP, a nav fixa (que cobriria o recorte) e as seções anteriores.
        Sem isto o recorte cai numa posição fracionária diferente em cada
        página (344,5px lá, 8118,7px aqui), e o mesmo texto, no mesmo lugar
        dentro do recorte, é rasterizado em outra fração de pixel: medido,
        geometria idêntica ao milésimo e dezenas de milhares de pixels de
        anti-aliasing diferentes.
      */
      /* O preparo vem antes do isolamento: os controles do protótipo que ele
         clica estão fora da moldura e somem com ele. */
      if (preparo) await preparo(p, lado)
      /* O clique do preparo deixa o ponteiro parado em cima de algo, e o
         isolamento logo abaixo move a página: o que fica sob o ponteiro ganha
         hover num lado e não no outro. */
      await p.mouse.move(0, 0)
      /* Lado que é a própria LP (ou lp-hausone.html, que tem a mesma
         estrutura): isola a seção do mesmo jeito dos dois lados. A área de
         demonstração do protótipo (o <aside> depois do rodapé) sai junto. */
      const ehLp = lado === 'lp' || paginaProto === PROTO_LP
      if (!ehLp) {
        const tela = seletorProto.split(' ')[0]
        await p.addStyleTag({
          content: `${ESTILO_MOLDURA}
            .proto-page > :not(${tela}) { display: none !important; }
            ${tela} { margin: 0 !important; }
            ${tela} > :not(.frame) { display: none !important; }`,
        })
      } else {
        await p.addStyleTag({
          content: `[data-nav] { display: none !important; }
            body > footer, body > aside { display: none !important; }
            main > section:not(${lado === 'lp' ? seletorLp : seletorProto}) { display: none !important; }`,
        })
      }
      await p.waitForTimeout(400)
      const arquivo = join(temporario, `recorte-${nomeRecorte}-${lado}-${w}.png`)
      const alvo = p.locator(lado === 'proto' ? seletorProto : seletorLp)
      await alvo.screenshot({ path: arquivo })
      const caixa = await alvo.boundingBox()
      recortes[`${nomeRecorte}-${lado}-${w}`] = { alturaFracionaria: caixa.height % 1 !== 0 }
      if (lado === 'lp') {
        recortes[`${nomeRecorte}-${w}`] = {
          problemas: [...problemas],
          iconesNaoTrocados: await p.locator('i[data-lucide]').count(),
        }
      }
      await ctx.close()
    }
  }
}

await nav.close()
alvoLp.s.close()
alvoProto.s.close()

/* ------------------------------------------------------------------ casos */

let ok = 0
let falhas = 0
const caso = (nome, esperado, obtido) => {
  if (String(esperado) === String(obtido)) {
    console.log(`PASS  ${nome.padEnd(48)} ${esperado}`)
    ok++
  } else {
    console.log(`FAIL  ${nome.padEnd(48)} esperado=${esperado} obtido=${obtido}`)
    falhas++
  }
}

const ler = (arquivo) => PNG.sync.read(readFileSync(join(temporario, arquivo)))

for (const w of LARGURAS) {
  const m = medidas[`lp-${w}`]
  caso(`${w}: a CSP do vercel.json chegou na página`, CSP, m.csp)
  caso(`${w}: e ela recusa script de outra origem`, 'recusado', m.scriptDeFora)
  caso(`${w}: sem rolagem horizontal`, '0', m.estouro)
  caso(`${w}: todo <i data-lucide> virou svg`, '0', m.iconesNaoTrocados)
  caso(`${w}: nada falhou ao carregar`, '', m.problemas.join(' | '))
  caso(
    `${w}: a CSP não recusou nada`,
    '',
    m.problemas.filter((t) => /content security policy|refused to/i.test(t)).join(' | '),
  )

  const a = ler(`proto-${w}.png`)
  const b = ler(`lp-${w}.png`)
  /* O protótipo é mais alto: a área de demonstração vem depois do rodapé. */
  const altura = Math.min(a.height, b.height)
  let diferentes = 0
  let primeiraLinha = null
  let ultimaLinha = null
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const delta = Math.max(
        Math.abs(a.data[i] - b.data[i]),
        Math.abs(a.data[i + 1] - b.data[i + 1]),
        Math.abs(a.data[i + 2] - b.data[i + 2]),
      )
      if (delta > TOLERANCIA) {
        diferentes++
        if (primeiraLinha === null) primeiraLinha = y
        ultimaLinha = y
      }
    }
  }
  caso(`${w}: zero pixel diferente do protótipo (${altura}px)`, '0', diferentes)
  if (diferentes > 0) {
    console.log(`        primeira linha divergente: y=${primeiraLinha}, última: y=${ultimaLinha}`)
    for (const nome of [`proto-${w}.png`, `lp-${w}.png`]) {
      copyFileSync(join(temporario, nome), join(RAIZ, `lp-divergencia-${nome}`))
    }
    console.log(`        capturas copiadas para ${RAIZ}/lp-divergencia-*-${w}.png`)
  }
}

for (const [nomeRecorte] of RECORTES) {
  for (const w of LARGURAS) {
    const m = recortes[`${nomeRecorte}-${w}`]
    caso(`${nomeRecorte} ${w}: nada falhou na página`, '', m.problemas.join(' | '))
    caso(`${nomeRecorte} ${w}: todo <i data-lucide> virou svg`, '0', m.iconesNaoTrocados)
    const a = ler(`recorte-${nomeRecorte}-proto-${w}.png`)
    const b = ler(`recorte-${nomeRecorte}-lp-${w}.png`)
    caso(`${nomeRecorte} ${w}: mesmo tamanho do protótipo`, `${a.width}x${a.height}`, `${b.width}x${b.height}`)
    const largura = Math.min(a.width, b.width)
    /*
      A ÚLTIMA LINHA DO RECORTE NÃO É DELE QUANDO A ALTURA É FRACIONÁRIA. A
      captura arredonda para cima, e o pixel da borda de baixo mistura o fim
      do elemento com o que vem depois — no protótipo, o fundo claro da página
      de revisão; aqui, o fundo escuro do <body> da LP. Nenhuma das duas cores
      é da peça comparada.
    */
    const fracionaria =
      recortes[`${nomeRecorte}-proto-${w}`].alturaFracionaria ||
      recortes[`${nomeRecorte}-lp-${w}`].alturaFracionaria
    const altura = Math.min(a.height, b.height) - (fracionaria ? 1 : 0)
    let diferentes = 0
    let primeiraLinha = null
    for (let y = 0; y < altura; y++) {
      for (let x = 0; x < largura; x++) {
        const ia = (y * a.width + x) * 4
        const ib = (y * b.width + x) * 4
        const delta = Math.max(
          Math.abs(a.data[ia] - b.data[ib]),
          Math.abs(a.data[ia + 1] - b.data[ib + 1]),
          Math.abs(a.data[ia + 2] - b.data[ib + 2]),
        )
        if (delta > TOLERANCIA_RECORTE) {
          diferentes++
          if (primeiraLinha === null) primeiraLinha = y
        }
      }
    }
    caso(`${nomeRecorte} ${w}: zero pixel diferente do protótipo`, '0', diferentes)
    if (diferentes > 0 || a.width !== b.width || a.height !== b.height) {
      if (primeiraLinha !== null) console.log(`        primeira linha divergente: y=${primeiraLinha}`)
      for (const lado of ['proto', 'lp']) {
        const nome = `recorte-${nomeRecorte}-${lado}-${w}.png`
        copyFileSync(join(temporario, nome), join(RAIZ, `lp-divergencia-${nome}`))
      }
      console.log(`        recortes copiados para ${RAIZ}/lp-divergencia-recorte-${nomeRecorte}-*-${w}.png`)
    }
  }
}

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
process.exit(falhas ? 1 : 0)
