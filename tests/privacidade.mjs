/*
  MODO PRIVACIDADE (prototypes/privacidade.html): o olho da barra do topo
  esconde valores, nomes de clientes/fornecedores/projetos/negociações,
  contatos, documentos e endereços para compartilhar a tela.

  COMO RODAR
    npm run dev          (em outro terminal, com .env apontando para dev)
    npm run test:privacidade
    BASE_URL=http://localhost:5426 npm run test:privacidade   (outra porta)

  POR QUE ESTE ARQUIVO EXISTE
    Vazamento de dado na tela não quebra nada: a página renderiza normal, só
    com o nome do cliente no meio. Typecheck não pega, teste de unidade não
    pega. O único jeito de provar é abrir as telas com o modo ligado e varrer o
    texto visível E os atributos que o leitor de tela e o tooltip leem
    (`title`, `aria-label`, `alt`) atrás do dado real.

  O QUE ELE PROVA
    1. O olho liga e desliga pelo botão (aria-pressed) e pelo atalho
       Ctrl+Shift+. — e o estado fica no localStorage.
    2. Recarregar com o modo ligado NÃO pisca o dado real: um observador
       instalado antes de qualquer script da página vigia o texto desde o
       primeiro nó.
    3. Nas telas principais, na ficha, no sino e na busca, nenhum nome real de
       cliente/fornecedor/projeto/negociação/pessoa, nenhum e-mail, telefone ou
       documento, e nenhum "R$ <dígito>" aparece.
    4. Com o modo desligado, o dado real volta (a varredura acha nome real e
       valor em R$) — prova que o teste não passa por tela vazia.

  O QUE ELE NÃO PROVA
    Que o dado está protegido: não está. O modo protege a TELA. O cache do
    React Query continua com tudo (decisão 11 do protótipo).

  EXIGE
    - `npm run dev` no ar (padrão http://localhost:5173)
    - `supabase/seed/credenciais.dev.local` com a conta de Diretora

  RESÍDUO
    Nenhum. Toda escrita na API REST é bloqueada na rota antes de sair do
    navegador (só GET/HEAD/OPTIONS e RPC de leitura passam).

  CUIDADO
    Lê a senha do arquivo de credenciais e NUNCA a imprime. Os nomes reais
    também não: falha imprime só a quantidade e o tamanho do trecho achado.
*/

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.BASE_URL ?? 'http://localhost:5173'
const CHAVE = 'hausone:privacidade'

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
  const caminho = `${RAIZ}/supabase/seed/credenciais.dev.local`
  let texto
  try {
    texto = readFileSync(caminho, 'utf8')
  } catch {
    console.error(`nao achei ${caminho}. Rode: npm run seed`)
    process.exit(2)
  }
  const linhas = texto.split('\n')
  const i = linhas.findIndex((linha) => /funcao:\s*director/.test(linha))
  if (i < 0) {
    console.error('o arquivo de credenciais nao tem conta de director')
    process.exit(2)
  }
  const bloco = linhas.slice(i, i + 4).join('\n')
  const email = bloco.match(/email:\s*(\S+)/)?.[1]
  const senha = bloco.match(/senha:\s*(\S+)/)?.[1]
  if (!email || !senha) {
    console.error('bloco de director sem email ou senha')
    process.exit(2)
  }
  return { email, senha }
}

function lerEnv() {
  const texto = readFileSync(`${RAIZ}/.env`, 'utf8')
  const pares = texto
    .split('\n')
    .filter((linha) => /^[A-Z_]+=/.test(linha))
    .map((linha) => [linha.slice(0, linha.indexOf('=')), linha.slice(linha.indexOf('=') + 1).trim()])
  return Object.fromEntries(pares)
}

/*
  O QUE CONTA COMO VAZAMENTO. Fornecedor entra pelo contato, telefone e e-mail
  em todas as telas; o NOME do fornecedor só é cobrado na tela de Fornecedores,
  e sem os nomes que também são marca (decisão 9: marca não é escondida, e no
  seed há fornecedor com o mesmo nome da própria marca).
*/
const VALOR_REAL = /R\$\s?-?\d/

function vazamentos(texto, segredos) {
  const achados = []
  for (const s of segredos) if (texto.includes(s)) achados.push(s)
  const valor = texto.match(VALOR_REAL)
  if (valor) achados.push(valor[0])
  return achados
}

const resumo = (achados) => (achados.length ? `${achados.length} trecho(s) real(is)` : 'nenhum')

async function textoDaTela(pagina) {
  return pagina.evaluate(() => {
    const atributos = [...document.querySelectorAll('[title],[aria-label],[alt]')].map((el) =>
      [el.getAttribute('title'), el.getAttribute('aria-label'), el.getAttribute('alt')].filter(Boolean).join(' | '),
    )
    return `${document.body.innerText}\n${atributos.join('\n')}\n${document.title}`
  })
}

async function esperarTela(pagina) {
  await pagina.waitForLoadState('networkidle').catch(() => {})
  await pagina.waitForTimeout(1800)
}

const navegador = await chromium.launch()
const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } })
await contexto.route('**/rest/v1/**', (rota) => {
  const metodo = rota.request().method()
  const leitura = ['GET', 'HEAD', 'OPTIONS'].includes(metodo) || rota.request().url().includes('/rpc/')
  return leitura ? rota.continue() : rota.abort()
})
const pagina = await contexto.newPage()
const errosDePagina = []
pagina.on('pageerror', (erro) => errosDePagina.push(erro.message))

try {
  const env = lerEnv()
  const { email, senha } = contaDiretora()
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await pagina.evaluate((chave) => localStorage.removeItem(chave), CHAVE)
  await pagina.fill('#email', email)
  await pagina.fill('#password', senha)
  await pagina.click('button[type="submit"]')
  await pagina.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 })
  await esperarTela(pagina)

  /* Os segredos saem da própria API, com o token da Diretora, só leitura. */
  const dados = await pagina.evaluate(
    async ({ url, chave }) => {
      const k = Object.keys(localStorage).find((x) => x.includes('auth-token'))
      const token = JSON.parse(localStorage.getItem(k)).access_token
      const get = async (q) =>
        (await fetch(`${url}/rest/v1/${q}`, { headers: { apikey: chave, Authorization: `Bearer ${token}` } })).json()
      const segredos = new Set()
      const add = (v) => {
        if (typeof v === 'string' && v.trim().length >= 5) segredos.add(v.trim())
      }
      const clientes = await get('clients?select=id,name,email,phone,tax_id,company_legal_name')
      for (const r of clientes) [r.name, r.email, r.phone, r.tax_id, r.company_legal_name].forEach(add)
      const fornecedores = await get('suppliers?select=id,name,contact_name,phone,contact_email')
      for (const r of fornecedores) [r.contact_name, r.phone, r.contact_email].forEach(add)
      const marcas = new Set((await get('supplier_brands?select=name')).map((r) => r.name))
      for (const r of await get('projects?select=name')) add(r.name)
      for (const r of await get('negotiations?select=name')) add(r.name)
      for (const r of await get('client_people?select=name,email,phone')) [r.name, r.email, r.phone].forEach(add)
      return {
        segredos: [...segredos],
        nomesDeFornecedor: fornecedores.map((r) => r.name).filter((n) => n && n.length >= 5 && !marcas.has(n)),
        clienteId: clientes[0]?.id ?? null,
        fornecedorId: fornecedores[0]?.id ?? null,
      }
    },
    { url: env.VITE_SUPABASE_URL, chave: env.VITE_SUPABASE_ANON_KEY },
  )
  const { segredos, nomesDeFornecedor, clienteId, fornecedorId } = dados
  caso('há dado real para procurar (clientes/projetos no seed)', true, segredos.length > 5 && !!clienteId)

  /* ---------- 1. botão e atalho ---------- */
  await pagina.goto(`${BASE}/Dashboard`)
  await esperarTela(pagina)
  const olho = pagina.locator('[data-privacy-toggle]')
  caso('olho começa desligado (aria-pressed)', 'false', await olho.getAttribute('aria-pressed'))
  caso('com o modo desligado o painel mostra R$ real', true, VALOR_REAL.test(await textoDaTela(pagina)))

  await olho.click()
  await pagina.waitForTimeout(800)
  caso('clique liga (aria-pressed)', 'true', await olho.getAttribute('aria-pressed'))
  caso('clique grava no localStorage', '1', await pagina.evaluate((c) => localStorage.getItem(c), CHAVE))
  caso('olho ligado só troca o ícone, sem texto ao lado', '', (await olho.innerText()).trim())
  caso('painel sem R$ real depois do clique', 'nenhum', resumo(vazamentos(await textoDaTela(pagina), segredos)))

  await pagina.keyboard.press('Control+Shift+Period')
  await pagina.waitForTimeout(800)
  caso('Ctrl+Shift+. desliga', 'false', await olho.getAttribute('aria-pressed'))
  caso('atalho grava no localStorage', '0', await pagina.evaluate((c) => localStorage.getItem(c), CHAVE))
  await pagina.keyboard.press('Control+Shift+Period')
  await pagina.waitForTimeout(800)
  caso('Ctrl+Shift+. liga de novo', 'true', await olho.getAttribute('aria-pressed'))
  /* Sino e atalhos remontam a cada troca (key com o modo); chave repetida entre
     irmãos fazia o React deixar a cópia velha: um sino a mais por clique. */
  const botoesDoTopo = () => olho.locator('xpath=..').evaluate((el) => el.children.length)
  const antes = await botoesDoTopo()
  for (let i = 0; i < 3; i++) {
    await olho.click()
    await pagina.waitForTimeout(400)
  }
  caso('trocar o modo 3 vezes não duplica sino nem botões do topo', antes, await botoesDoTopo())
  caso('3 trocas a partir de ligado terminam desligado', 'false', await olho.getAttribute('aria-pressed'))
  await olho.click()
  await pagina.waitForTimeout(800)

  /* ---------- 2. recarregar sem piscar ---------- */
  await pagina.addInitScript(
    ({ segredos: lista }) => {
      window.__vazouNaCarga = []
      const vigiar = () => {
        const texto = document.body?.innerText ?? ''
        if (/R\$\s?-?\d/.test(texto)) window.__vazouNaCarga.push('R$')
        for (const s of lista) if (texto.includes(s)) window.__vazouNaCarga.push('nome')
      }
      new MutationObserver(vigiar).observe(document, { childList: true, subtree: true, characterData: true })
    },
    { segredos },
  )
  for (const tela of ['Dashboard', 'Clients', 'AccountsReceivable']) {
    await pagina.goto(`${BASE}/${tela}`)
    await esperarTela(pagina)
    const vazou = await pagina.evaluate(() => window.__vazouNaCarga.length)
    caso(`recarregar ${tela} com o modo ligado não pisca dado real`, 0, vazou)
  }
  caso('olho continua ligado depois de recarregar', 'true', await olho.getAttribute('aria-pressed'))
  caso('<html data-priv> marcado', '1', await pagina.evaluate(() => document.documentElement.dataset.priv))

  /* ---------- 3. varredura das telas ---------- */
  const TELAS = [
    ['Visão Geral', '/Dashboard'],
    ['Executivo', '/DashboardExecutivo'],
    ['Comercial', '/DashboardComercial'],
    ['CRM', '/Clients'],
    ['Detalhe do cliente', `/ClientDetail?id=${clienteId}`],
    ['Pipeline', '/Negociacoes'],
    ['Contratos', '/Contracts'],
    ['Projetos', '/Projects'],
    ['Recebíveis', '/AccountsReceivable'],
    ['Contas a Pagar', '/AccountsPayable'],
    ['Fornecedores', '/Fornecedores'],
    ['Orçamento', '/OrcamentoCliente'],
    ['Mapa', '/MapaProjetos'],
    ['Fluxo', '/Tasks'],
    ['Ficha do cliente (janela)', `/Clients?ficha=cliente:${clienteId}`],
  ]
  if (fornecedorId) TELAS.push(['Ficha do fornecedor (janela)', `/Fornecedores?ficha=fornecedor:${fornecedorId}`])

  for (const [nome, caminho] of TELAS) {
    await pagina.goto(`${BASE}${caminho}`)
    await esperarTela(pagina)
    caso(`${nome}: sem dado real`, 'nenhum', resumo(vazamentos(await textoDaTela(pagina), segredos)))
  }

  /*
    ATIVIDADES: só valor e atributo. A descrição da atividade é texto livre de
    quem escreveu (decisão 6: texto de tarefa e diário não é escondido) e o seed
    escreve o nome do projeto dentro dela ("Revisar pranchas — <projeto>"). O
    nome do projeto como CAMPO (filtro, agrupamento) é cobrado pelos atributos.
  */
  await pagina.goto(`${BASE}/Atividades`)
  await esperarTela(pagina)
  {
    const atributos = await pagina.evaluate(() =>
      [...document.querySelectorAll('[title],[aria-label],[alt],option')]
        .map((el) => [el.getAttribute('title'), el.getAttribute('aria-label'), el.getAttribute('alt'), el.tagName === 'OPTION' ? el.textContent : null].filter(Boolean).join(' | '))
        .join('\n'),
    )
    const corpo = await pagina.evaluate(() => document.body.innerText)
    caso('Atividades: sem R$ real', 'nenhum', resumo(vazamentos(corpo, [])))
    caso('Atividades: atributos sem dado real', 'nenhum', resumo(vazamentos(atributos, segredos)))
  }

  /* Na lista e na ficha de Fornecedores o nome do fornecedor também some. */
  await pagina.goto(`${BASE}/Fornecedores`)
  await esperarTela(pagina)
  caso('Fornecedores: nome do fornecedor mascarado', 'nenhum', resumo(vazamentos(await textoDaTela(pagina), nomesDeFornecedor)))

  /* Sino */
  await pagina.goto(`${BASE}/Dashboard`)
  await esperarTela(pagina)
  await pagina.locator('header button[aria-label*="aviso" i], header button[aria-label*="notifica" i]').first().click()
  await pagina.waitForTimeout(1200)
  caso('Sino aberto: sem dado real', 'nenhum', resumo(vazamentos(await textoDaTela(pagina), segredos)))
  await pagina.keyboard.press('Escape')

  /* Busca: acha pelo nome real, mostra mascarado. */
  const nomeBuscado = segredos.find((s) => /^[A-Za-zÀ-ú ]+$/.test(s)) ?? segredos[0]
  await pagina.locator('header button:has(svg.lucide-search)').first().click()
  await pagina.fill('input[placeholder^="Buscar clientes"]', nomeBuscado.split(' ')[0])
  await pagina.waitForTimeout(2000)
  const textoBusca = await textoDaTela(pagina)
  caso('Busca acha resultado pelo nome real', true, !/Nenhum resultado/i.test(textoBusca))
  caso('Busca: resultado sem dado real', 'nenhum', resumo(vazamentos(textoBusca, segredos)))
  await pagina.keyboard.press('Escape')

  /* ---------- 4. desligado, o dado real volta ---------- */
  await pagina.evaluate((c) => localStorage.setItem(c, '0'), CHAVE)
  await pagina.goto(`${BASE}/Clients`)
  await esperarTela(pagina)
  caso('desligado: CRM mostra nome real', true, vazamentos(await textoDaTela(pagina), segredos).length > 0)
  caso('desligado: <html data-priv> ausente', 'undefined', String(await pagina.evaluate(() => document.documentElement.dataset.priv)))

  caso('nenhum erro de página', 0, errosDePagina.length)
} finally {
  await navegador.close()
}

console.log(`\n${ok} passaram, ${falhas} falharam`)
process.exit(falhas ? 1 : 0)
