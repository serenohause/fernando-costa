#!/usr/bin/env node
/*
  Gera uma aula inteira: narração, vinhetas, gravação da tela e montagem.

    node videos/gerar.mjs aula-01

  Grava no ambiente de DEV, logado na conta de teste da Diretora
  (supabase/seed/credenciais.dev.local), e aborta se a página autenticar em
  outro banco. A aula só navega: nada é criado nem alterado.
*/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_URL, BUILD, PROJETO_DE_DEV, RAIZ, SAIDA, VIDEOS } from './config.mjs'
import { banco } from './banco.mjs'
import { abrirGravador, gestos } from './gravar.mjs'
import { efeitos, finalizar, quadrosParaVideo } from './montar.mjs'
import { narrar } from './narrar.mjs'

const nome = process.argv[2]
if (!nome) {
  console.error('uso: node videos/gerar.mjs <aula>   (ex: aula-01)')
  process.exit(1)
}
const aula = (await import(pathToFileURL(resolve(VIDEOS, 'aulas', `${nome}.mjs`)).href)).default
const pasta = resolve(BUILD, nome)
mkdirSync(pasta, { recursive: true })

const cred = readFileSync(resolve(RAIZ, 'supabase/seed/credenciais.dev.local'), 'utf8')
const bloco = cred.slice(cred.lastIndexOf('funcao: director'))
const email = bloco.match(/email:\s*(\S+)/)[1]
const senha = bloco.match(/senha:\s*(\S+)/)[1]

console.log('1/5 narração')
const falas = narrar(aula.cenas, resolve(pasta, 'falas'))

async function gravarVinheta(hash, segundos, destino) {
  const g = await abrirGravador(resolve(pasta, `quadros-${destino}`))
  await g.pagina.goto(pathToFileURL(resolve(VIDEOS, 'vinheta.html')).href + '#about')
  const inicio = await g.iniciar()
  await g.pagina.evaluate((h) => { location.hash = h; location.reload() }, hash)
  await g.pagina.waitForTimeout(segundos * 1000 + 300)
  const { quadros } = await g.parar()
  const comeco = quadros.find((q) => q.t >= inicio + 0.25)?.t ?? inicio
  return quadrosParaVideo({ quadros, inicio: comeco, fim: comeco + segundos, saida: resolve(pasta, `${destino}.mp4`),
    lista: resolve(pasta, `${destino}.txt`), fadeOut: 0.5 })
}

console.log('2/5 vinhetas')
const durAbertura = await gravarVinheta(`abertura|${aula.numero}|${aula.titulo}`, 5.5, 'abertura')
const durFim = await gravarVinheta('fim', 3.2, 'fim')

/* O que a aula cria fica no banco só durante a gravação: limpa antes (sobra de
   rodada que falhou) e depois. */
if (aula.limpar) console.log(`limpeza antes: ${await aula.limpar(banco)} registro(s)`)

console.log('3/5 gravação da tela')
const g = await abrirGravador(resolve(pasta, 'quadros-tela'), {
  initScripts: [() => { if (location.protocol === 'https:') localStorage.setItem('theme', 'dark') }],
})
/* Aula que não ensina o login começa já dentro do sistema: entra antes de gravar. */
if (aula.jaLogado) {
  await g.pagina.goto(APP_URL + '/login')
  await g.pagina.fill('#email', email)
  await g.pagina.fill('#password', senha)
  await g.pagina.click('button[type="submit"]')
  await g.pagina.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 })
}
const gest = gestos(g.pagina)
/* Dados que a aula precisa e que não aparecem sendo criados: montados pela
   própria tela do app, antes de a gravação começar. */
if (aula.preparar) {
  console.log('   preparando dados da aula')
  await aula.preparar(gest, { pagina: g.pagina, APP_URL })
}
await g.pagina.goto(APP_URL + aula.rotaInicial)
await g.pagina.waitForLoadState('networkidle')
await g.pagina.waitForTimeout(1500)
const inicioTela = await g.iniciar()
const marcas = []
let conferido = false
for (const [i, cena] of aula.cenas.entries()) {
  const em = Date.now() / 1000
  marcas.push(em)
  await gest.selo(cena.selo ?? '')
  const ctx = { pagina: g.pagina, email, senha, duracaoFala: falas[i].segundos, APP_URL }
  const minimo = g.pagina.waitForTimeout(Math.round((falas[i].segundos + 0.6) * 1000))
  await cena.acao(gest, ctx)
  await minimo
  if (!conferido && !new URL(g.pagina.url()).pathname.startsWith('/login')) {
    const refs = await g.pagina.evaluate(() =>
      Object.keys(localStorage).flatMap((k) => k.match(/^sb-([a-z0-9]+)-auth-token$/)?.slice(1) ?? []))
    if (!refs.length || refs.some((r) => r !== PROJETO_DE_DEV)) {
      console.error(`ABORTADO: a página autenticou em ${refs.join(', ') || 'nenhum projeto'}, não no de dev.`)
      process.exit(2)
    }
    conferido = true
  }
}
await g.pagina.waitForTimeout(700)
const { quadros, fim } = await g.parar()
if (aula.limpar) console.log(`limpeza depois: ${await aula.limpar(banco)} registro(s)`)
const durTela = quadrosParaVideo({ quadros, inicio: inicioTela, fim, saida: resolve(pasta, 'tela.mp4'),
  lista: resolve(pasta, 'tela.txt'), fadeIn: 0.4, fadeOut: 0.5 })

console.log('4/5 montagem')
const sfx = efeitos(pasta)
const sons = [
  { arquivo: sfx.whoosh, em: 0.25, volume: 0.9 },
  { arquivo: sfx.toque, em: 2.25, volume: 0.8 },
  { arquivo: sfx.whoosh, em: durAbertura + durTela + 0.15, volume: 0.6 },
]
falas.forEach((f, i) => {
  if (f.arquivo) sons.push({ arquivo: f.arquivo, em: durAbertura + (marcas[i] - inicioTela) + 0.15 })
})
if (!existsSync(SAIDA)) mkdirSync(SAIDA, { recursive: true })
const mp4 = resolve(SAIDA, `${aula.arquivo}.mp4`)
finalizar({
  videos: [resolve(pasta, 'abertura.mp4'), resolve(pasta, 'tela.mp4'), resolve(pasta, 'fim.mp4')],
  sons,
  duracaoTotal: durAbertura + durTela + durFim,
  lista: resolve(pasta, 'final.txt'),
  saida: mp4,
})

console.log('5/5 legenda')
const hms = (s) => {
  const ms = Math.round(s * 1000)
  const p = (n, d = 2) => String(n).padStart(d, '0')
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
}
const srt = aula.cenas.flatMap((c, i) => {
  if (!c.fala) return []
  const de = durAbertura + (marcas[i] - inicioTela) + 0.15
  return [{ de, ate: de + falas[i].segundos, texto: c.fala }]
}).map((l, i) => `${i + 1}\n${hms(l.de)} --> ${hms(l.ate)}\n${l.texto}\n`).join('\n')
writeFileSync(resolve(SAIDA, `${aula.arquivo}.srt`), srt)

console.log(`pronto: ${mp4} (${(durAbertura + durTela + durFim).toFixed(1)}s)`)
