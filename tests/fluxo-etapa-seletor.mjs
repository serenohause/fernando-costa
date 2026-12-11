/*
  O SELETOR DE ETAPA NO CARTÃO ABERTO DO FLUXO (prototypes/fluxo-etapa.html).

  COMO RODAR
    npm run dev          (em outro terminal, com .env apontando para dev)
    npm run test:fluxo-etapa
    BASE_URL=http://localhost:5425 npm run test:fluxo-etapa   (outra porta)
    SHOTS=/pasta/ npm run test:fluxo-etapa                     (salva prints)

  O QUE ELE PROVA
    1. A lista oferece as colunas VISÍVEIS do quadro, na ordem do quadro.
    2. A trava: etapas depois da atual ficam trancadas quando falta objetivo
       obrigatório, com a linha "Faltam N objetivos…"; escolher uma abre o aviso
       rosa do quadro e NÃO grava nada.
    3. Teclado: ↑ ↓ Home End andam, Esc fecha e devolve o foco ao gatilho.
    4. Voltar de etapa grava (etapa nova no banco) e mostra o toast de sucesso.
    5. "Finalizado" conclui: status completed, a etapa fica onde parou, e a
       linha mostra "parou em …".
    6. O histórico conta as duas: 'moveu de “X” para “Finalizado”' e, ao
       reabrir, 'moveu de “Finalizado” para “Y”'.
    7. Só leitura (sem `can_edit` no Fluxo): a etapa aparece, sem seletor.

  ESCRITA NO BANCO — SÓ NO ESCRITÓRIO DE TESTE, E DESFEITA
    Escolhe uma tarefa EM ANDAMENTO, sem status operacional, com obrigatório
    pendente na etapa atual e com uma etapa ANTERIOR visível cujos objetivos já
    existem e estão concluídos (assim voltar não cria objetivo novo). Faz
    atual → anterior → Finalizado → atual, o que devolve a tarefa ao estado em
    que estava. O `finally` confere e, se algo ficou diferente (falha no meio),
    grava de volta etapa, situação, data de conclusão e status operacional.
    FICAM, por serem histórico: as linhas de `task_events` e os eventos
    `phase_change` no Diário do projeto.

  CUIDADO
    Lê a senha do arquivo de credenciais e NUNCA a imprime. Recusa rodar se o
    escritório da conta não for o de teste.
*/

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.BASE_URL ?? 'http://localhost:5173'
const SHOTS = process.env.SHOTS ?? null
const TENANT_DE_TESTE = 'fernando-costa-teste'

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
    console.log(`PASS  ${nome}`)
    ok++
  } else {
    console.log(`FAIL  ${nome}\n        esperado=${esperado}\n        obtido=${obtido}`)
    falhas++
  }
}

function contaDiretora() {
  const texto = readFileSync(`${RAIZ}/supabase/seed/credenciais.dev.local`, 'utf8')
  const linhas = texto.split('\n')
  const i = linhas.findIndex((linha) => /funcao:\s*director/.test(linha))
  const bloco = linhas.slice(i, i + 4).join('\n')
  return { email: bloco.match(/email:\s*(\S+)/)?.[1], senha: bloco.match(/senha:\s*(\S+)/)?.[1] }
}

function envDoVite() {
  const texto = readFileSync(`${RAIZ}/.env`, 'utf8')
  return {
    url: texto.match(/^VITE_SUPABASE_URL=(.*)$/m)?.[1].trim(),
    key: texto.match(/^VITE_SUPABASE_ANON_KEY=(.*)$/m)?.[1].trim(),
  }
}

const { url: SUPA, key: ANON } = envDoVite()

async function entrar(pagina) {
  const { email, senha } = contaDiretora()
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await pagina.fill('#email', email)
  await pagina.fill('#password', senha)
  await pagina.click('button[type="submit"]')
  await pagina.waitForTimeout(3000)
}

/* REST do Supabase com a sessão da página — a mesma RLS da tela. */
function rest(pagina, caminho, init = {}) {
  return pagina.evaluate(
    async ([u, k, c, i]) => {
      const chave = Object.keys(localStorage).find((x) => x.includes('auth-token'))
      const token = JSON.parse(localStorage.getItem(chave)).access_token
      const resposta = await fetch(`${u}/rest/v1/${c}`, {
        ...i,
        headers: {
          apikey: k,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(i.headers ?? {}),
        },
      })
      const corpo = await resposta.text()
      return corpo ? JSON.parse(corpo) : null
    },
    [SUPA, ANON, caminho, init],
  )
}

const estadoDa = async (pagina, id) =>
  (await rest(pagina, `tasks?id=eq.${id}&select=phase,status,completion_date,operational_tag`))[0]

const abrirFicha = async (pagina, id) => {
  await pagina.goto(`${BASE}/Tasks?ficha=tarefa:${id}`, { waitUntil: 'networkidle' })
  await pagina.getByText('Etapa', { exact: true }).first().waitFor({ timeout: 20000 })
  await pagina.waitForTimeout(800)
}

const gatilho = (pagina) => pagina.getByRole('button', { name: /Alterar etapa/ })
const opcoes = (pagina) => pagina.locator('[role="listbox"] [role="option"]')
const abrirLista = async (pagina) => {
  await gatilho(pagina).click()
  await pagina.locator('[role="listbox"]').waitFor()
  await pagina.waitForTimeout(250)
}
const escolher = async (pagina, rotulo) => {
  await abrirLista(pagina)
  const exato = rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  /* Pelo teclado (foco + Enter), que é também o caso de Enter escolher. A
     trancada é `aria-disabled`, e o clique do Playwright a recusaria. */
  await opcoes(pagina)
    .filter({ hasText: new RegExp(`^${exato}`) })
    .first()
    .focus()
  await pagina.keyboard.press('Enter')
}
const esperarEstado = async (pagina, id, confere) => {
  for (let i = 0; i < 40; i++) {
    const estado = await estadoDa(pagina, id)
    if (confere(estado)) return estado
    await pagina.waitForTimeout(250)
  }
  return estadoDa(pagina, id)
}
/* O realce põe cada etapa num `inline-flex`, e o innerText quebra a linha ali. */
const historico = async (pagina) =>
  (await pagina.locator('[role="dialog"] section').filter({ hasText: 'Atividade' }).first().innerText()).replace(
    /\s+/g,
    ' ',
  )
const print = async (pagina, nome) => {
  if (SHOTS) await pagina.screenshot({ path: `${SHOTS}${nome}.png` })
}

const navegador = await chromium.launch()
const pagina = await navegador.newPage({ viewport: { width: 1440, height: 1000 } })
let alvo = null
let original = null

try {
  await entrar(pagina)

  const tenants = await rest(pagina, 'tenants?select=slug')
  if (tenants.length !== 1 || tenants[0].slug !== TENANT_DE_TESTE) {
    console.error('a conta nao esta (so) no escritorio de teste; nada sera gravado')
    process.exit(2)
  }

  const colunas = await rest(pagina, 'kanban_columns?select=key,label,is_active,display_order&order=display_order')
  const visiveis = colunas.filter((coluna) => coluna.is_active)
  const ordem = colunas.map((coluna) => coluna.key)

  /* A tarefa do teste — ver o cabeçalho. */
  const tarefas = await rest(
    pagina,
    'tasks?select=id,phase,status,operational_tag,task_checklist_items(phase,is_required,is_completed)&status=eq.in_progress&operational_tag=is.null',
  )
  for (const tarefa of tarefas) {
    const atual = visiveis.find((coluna) => coluna.key === tarefa.phase)
    if (!atual) continue
    const itens = (fase) => tarefa.task_checklist_items.filter((item) => item.phase === fase)
    const pendentes = itens(tarefa.phase).filter((item) => item.is_required && !item.is_completed).length
    if (pendentes === 0) continue
    const anterior = visiveis
      .filter((coluna) => ordem.indexOf(coluna.key) < ordem.indexOf(tarefa.phase) && coluna.key !== 'not_started')
      .reverse()
      .find(
        (coluna) =>
          itens(coluna.key).length > 0 && itens(coluna.key).every((item) => !item.is_required || item.is_completed),
      )
    if (anterior) {
      alvo = { id: tarefa.id, atual, anterior, pendentes }
      break
    }
  }
  if (!alvo) {
    console.error('nenhuma tarefa do escritorio de teste serve para o teste (ver o cabecalho)')
    process.exit(2)
  }
  original = await estadoDa(pagina, alvo.id)
  const finalizado = colunas.find((coluna) => coluna.key === 'finished').label

  await abrirFicha(pagina, alvo.id)

  /* 1. A lista = colunas visíveis, na ordem. */
  await abrirLista(pagina)
  await print(pagina, '01-lista')
  const rotulos = (await opcoes(pagina).allInnerTexts()).map((texto) => texto.split('\n')[0].trim())
  caso(
    '1  lista = colunas visiveis na ordem do quadro',
    visiveis.map((coluna) => coluna.label).join(' | '),
    rotulos.join(' | '),
  )
  caso(
    '1b a atual tem a marca',
    alvo.atual.label,
    (await pagina.locator('[role="option"][aria-current="true"]').innerText()).split('\n')[0],
  )

  /* 2. A trava. */
  const linhaTrava = pagina.locator('[role="listbox"] li', { hasText: /objetivos? obrigatórios? em/ })
  caso(
    '2  linha da trava',
    `${alvo.pendentes === 1 ? 'Falta 1 objetivo obrigatório' : `Faltam ${alvo.pendentes} objetivos obrigatórios`} em ${alvo.atual.label} para avançar`,
    (await linhaTrava.innerText()).trim(),
  )
  const depois = visiveis.filter((coluna) => ordem.indexOf(coluna.key) > ordem.indexOf(alvo.atual.key))
  const trancadas = await pagina.locator('[role="option"][aria-disabled="true"]').count()
  caso('2b todas as etapas seguintes trancadas', depois.length, trancadas)

  /* 3. Teclado. */
  const focado = () => pagina.evaluate(() => document.activeElement?.textContent?.trim())
  caso('3  abre com o foco na atual', true, (await focado()).startsWith(alvo.atual.label))
  await pagina.keyboard.press('Home')
  caso('3b Home vai para a primeira', true, (await focado()).startsWith(visiveis[0].label))
  await pagina.keyboard.press('ArrowDown')
  caso('3c ↓ anda uma', true, (await focado()).startsWith(visiveis[1].label))
  await pagina.keyboard.press('ArrowUp')
  caso('3d ↑ volta uma', true, (await focado()).startsWith(visiveis[0].label))
  await pagina.keyboard.press('End')
  caso('3e End vai para a última', true, (await focado()).startsWith(visiveis.at(-1).label))
  await pagina.keyboard.press('Escape')
  await pagina.waitForTimeout(250)
  caso('3f Esc fecha', 0, await pagina.locator('[role="listbox"]').count())
  caso('3g Esc devolve o foco ao gatilho', true, await gatilho(pagina).evaluate((el) => el === document.activeElement))

  /* 2c. Escolher trancada: aviso rosa, nada gravado. */
  await escolher(pagina, depois[0].label)
  await pagina.waitForTimeout(400)
  const aviso = pagina.locator('[role="dialog"] [role="alert"]', { hasText: 'Não é possível avançar' })
  caso(
    '2c aviso rosa do quadro',
    `Não é possível avançar para "${depois[0].label}"`,
    (await aviso.locator('h3').innerText()).trim(),
  )
  await print(pagina, '02-bloqueado-aviso')
  const semMudanca = await estadoDa(pagina, alvo.id)
  caso('2d trancada nao grava', JSON.stringify(original), JSON.stringify(semMudanca))
  await aviso.getByRole('button', { name: 'Fechar aviso' }).click()

  /* 4. Voltar uma etapa. */
  await escolher(pagina, alvo.anterior.label)
  const voltou = await esperarEstado(pagina, alvo.id, (estado) => estado.phase === alvo.anterior.key)
  caso('4  voltar grava a etapa', alvo.anterior.key, voltou.phase)
  caso('4b voltar nao muda a situacao', 'in_progress', voltou.status)
  const toast = pagina.locator('[data-sonner-toast]', { hasText: `Tarefa movida para “${alvo.anterior.label}”` })
  await toast
    .first()
    .waitFor({ timeout: 8000 })
    .catch(() => {})
  caso('4c toast de sucesso', 1, Math.min(1, await toast.count()))
  await pagina.waitForTimeout(1500)

  /* 5. Finalizado conclui. */
  await escolher(pagina, finalizado)
  const concluiu = await esperarEstado(pagina, alvo.id, (estado) => estado.status === 'completed')
  caso('5  Finalizado conclui', 'completed', concluiu.status)
  caso('5b a etapa fica onde parou', alvo.anterior.key, concluiu.phase)
  caso('5c data de conclusao gravada', true, Boolean(concluiu.completion_date))
  await pagina.waitForTimeout(2000)
  caso(
    '5d linha mostra "parou em"',
    true,
    (await gatilho(pagina).innerText()).includes(`parou em ${alvo.anterior.label}`),
  )

  /* 6. O histórico. */
  await pagina.waitForTimeout(800)
  await print(pagina, '03-finalizada-historico')
  caso(
    '6  historico: conclusao como movimento',
    true,
    (await historico(pagina)).includes(`moveu de “${alvo.anterior.label}” para “${finalizado}”`),
  )
  caso(
    '6b historico: a volta',
    true,
    (await historico(pagina)).includes(`moveu de “${alvo.atual.label}” para “${alvo.anterior.label}”`),
  )

  /* 7. Reabrir na etapa de origem — devolve o estado original. */
  await escolher(pagina, alvo.atual.label)
  const reaberta = await esperarEstado(
    pagina,
    alvo.id,
    (estado) => estado.status !== 'completed' && estado.phase === alvo.atual.key,
  )
  caso('7  reabrir volta a etapa', alvo.atual.key, reaberta.phase)
  caso('7b reabrir poe Em andamento', 'in_progress', reaberta.status)
  caso('7c reabrir limpa a data de conclusao', 'null', String(reaberta.completion_date))
  await pagina.waitForTimeout(2500)
  caso(
    '7d historico: reabrir como movimento',
    true,
    (await historico(pagina)).includes(`moveu de “${finalizado}” para “${alvo.atual.label}”`),
  )
  await print(pagina, '04-reaberta-historico')

  /* 8. Só leitura: o mesmo cartão, sem `can_edit` no Fluxo. */
  const leitura = await navegador.newContext({ viewport: { width: 1440, height: 1000 } })
  await leitura.route('**/rest/v1/collaborators?*', async (rota) => {
    const resposta = await rota.fetch()
    const corpo = await resposta.json()
    const trocar = (linha) => (linha && linha.role === 'director' ? { ...linha, role: 'architect' } : linha)
    await rota.fulfill({ response: resposta, json: Array.isArray(corpo) ? corpo.map(trocar) : trocar(corpo) })
  })
  await leitura.route('**/rest/v1/collaborator_permissions?*', (rota) =>
    rota.fulfill({ json: [{ menu_key: 'project_flow', can_view: true, can_edit: false }] }),
  )
  const paginaLeitura = await leitura.newPage()
  await entrar(paginaLeitura)
  await abrirFicha(paginaLeitura, alvo.id)
  caso('8  so leitura: sem seletor', 0, await gatilho(paginaLeitura).count())
  const linhaEtapa = paginaLeitura.locator('aside div', { hasText: /^Etapa/ }).first()
  caso('8b so leitura: a etapa aparece', true, (await linhaEtapa.innerText()).includes(alvo.atual.label))
  await print(paginaLeitura, '05-so-leitura')
  await leitura.close()
} finally {
  if (alvo && original) {
    const agora = await estadoDa(pagina, alvo.id)
    if (JSON.stringify(agora) !== JSON.stringify(original)) {
      console.log('restaurando a tarefa ao estado original')
      await rest(pagina, `tasks?id=eq.${alvo.id}`, { method: 'PATCH', body: JSON.stringify(original) })
    }
    caso(
      '9  tarefa devolvida ao estado original',
      JSON.stringify(original),
      JSON.stringify(await estadoDa(pagina, alvo.id)),
    )
  }
  await navegador.close()
}

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
