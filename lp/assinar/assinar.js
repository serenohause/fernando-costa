/*
  O FORMULÁRIO DE ASSINATURA (prototypes/assinatura.html, tela 2).

  Mesmo desenho do formulário de lead em lp/lp.js: a validação daqui é só
  conveniência, e quem decide é a edge function (zod) e, atrás dela, os checks
  de subscription_intents (0133). Isto evita uma ida à rede para descobrir o
  que já se sabia.

  Em JS puro, e não em React, pela mesma razão da LP: é página pública sem
  sessão, e quem abre não baixa o app.
*/

import { createIcons, ArrowLeft, ArrowRight, CircleAlert, Info, Lock } from 'lucide'
import { PLAN_CATALOG, formatBrl, isPlanKey, planPriceCents } from '@/lib/plan-catalog'
import { datasDoTeste, diaMes, guardarAssinatura, lerAssinatura } from '../assinatura-sessao.js'

createIcons({ icons: { ArrowLeft, ArrowRight, CircleAlert, Info, Lock } })

/*
  A VERSÃO DOS TERMOS QUE A PESSOA ACEITA. Vai para
  subscription_intents.terms_version, e é o que permite responder depois "o que
  ela aceitou?". Os documentos ainda são rascunho (docs/ARCHITECTURE.md:
  revisão de advogado antes de produção); quando a versão revisada entrar no
  ar, este valor muda junto com o texto.
*/
const VERSAO_DOS_TERMOS = 'rascunho-2026-11-26'

const URL_ASSINATURA = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/start-subscription`

const parametros = new URLSearchParams(window.location.search)
const guardado = lerAssinatura()

/* Plano e ciclo vêm do botão do cartão. Sem eles (ou com lixo), o resumo abre
   no Profissional mensal, o estado inicial do protótipo. O servidor confere o
   plano de novo: plano inexistente é recusado lá. */
const plano = isPlanKey(parametros.get('plano'))
  ? parametros.get('plano')
  : isPlanKey(guardado?.plano)
    ? guardado.plano
    : 'profissional'
const ciclo = (parametros.get('ciclo') ?? guardado?.ciclo) === 'anual' ? 'anual' : 'mensal'
const voltouDoStripe = parametros.get('checkout') === 'cancelado'

/* ---------- o resumo ---------- */
const $ = (seletor) => document.querySelector(seletor)
const anual = ciclo === 'anual'
const valor = planPriceCents(plano, ciclo)
$('[data-r-nome]').textContent = PLAN_CATALOG[plano].name
$('[data-r-limite]').textContent = PLAN_CATALOG[plano].limitLabel
$('[data-r-ciclo]').textContent = anual ? 'Anual' : 'Mensal'
$('[data-r-valor]').textContent = `${formatBrl(valor, true)} ${anual ? 'por ano' : 'por mês'}`
$('[data-r-primeira]').textContent = formatBrl(valor, true)

const datas = datasDoTeste(Date.now())
$('[data-r-hoje]').textContent = diaMes(datas.inicio)
$('[data-r-ultimo]').textContent = diaMes(datas.ultimoDia)
$('[data-r-cobranca]').textContent = diaMes(datas.primeiraCobranca)

/* ---------- o formulário ---------- */
const form = $('[data-assinar]')
const escritorio = $('#f-escritorio')
const nome = $('#f-nome')
const email = $('#f-email')
const termos = $('#f-termos')
const pote = $('[data-pote]')
const erro = $('[data-erro]')
const erroTexto = $('[data-erro-texto]')

/* VOLTOU DO STRIPE SEM PAGAR: o aviso neutro e os dados de volta no lugar. */
if (voltouDoStripe) {
  $('[data-voltou]').hidden = false
  if (guardado) {
    escritorio.value = guardado.escritorio ?? ''
    nome.value = guardado.nome ?? ''
    email.value = guardado.email ?? ''
    termos.checked = guardado.termos === true
  }
}

const emailValido = (texto) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto.trim())
const campos = [escritorio, nome, email]

const limparErro = () => {
  erro.hidden = true
  for (const c of [...campos, termos]) c.removeAttribute('aria-invalid')
}

const mostrarErro = (texto, alvo) => {
  erroTexto.textContent = texto
  erro.hidden = false
  alvo?.setAttribute('aria-invalid', 'true')
  alvo?.focus()
}

for (const c of [...campos, termos]) {
  c.addEventListener(c === termos ? 'change' : 'input', () => {
    if (c.getAttribute('aria-invalid') === 'true') c.removeAttribute('aria-invalid')
    if (![...campos, termos].some((x) => x.getAttribute('aria-invalid') === 'true')) erro.hidden = true
  })
}

form.addEventListener('submit', async (evento) => {
  evento.preventDefault()
  if (form.getAttribute('aria-busy') === 'true') return

  /*
    AS TRÊS FRASES DO PROTÓTIPO, nesta ordem, e todas as marcas de uma vez:
    quem deixou dois campos vazios vê os dois em vermelho, e não um por vez.
  */
  const vazios = campos.filter((c) => c.value.trim() === '')
  const emailRuim = email.value.trim() !== '' && !emailValido(email.value)
  for (const c of campos) c.setAttribute('aria-invalid', String(vazios.includes(c)))
  if (emailRuim) email.setAttribute('aria-invalid', 'true')
  termos.setAttribute('aria-invalid', String(!termos.checked))

  let mensagem = ''
  let alvo = null
  if (vazios.length) {
    mensagem = 'Preencha os três campos.'
    alvo = vazios[0]
  } else if (emailRuim) {
    mensagem = 'Digite um e-mail válido.'
    alvo = email
  } else if (!termos.checked) {
    mensagem = 'Para seguir, aceite os termos.'
    alvo = termos
  }
  if (mensagem) {
    mostrarErro(mensagem, alvo)
    return
  }

  limparErro()
  form.setAttribute('aria-busy', 'true')

  const dados = {
    escritorio: escritorio.value.trim(),
    nome: nome.value.trim(),
    email: email.value.trim(),
    plano,
    ciclo,
    termos: true,
  }

  let resposta
  try {
    resposta = await fetch(URL_ASSINATURA, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        office_name: dados.escritorio,
        contact_name: dados.nome,
        email: dados.email,
        plan: plano,
        interval: anual ? 'year' : 'month',
        terms_version: VERSAO_DOS_TERMOS,
        /* Viaja sempre, cheio ou vazio, pelo mesmo motivo do lead: mandar só
           quando preenchido diria ao robô qual campo evitar. */
        observacao_extra: pote ? pote.value : '',
      }),
    })
  } catch {
    form.removeAttribute('aria-busy')
    mostrarErro('Não foi possível abrir o pagamento agora. Confira sua conexão e tente de novo.')
    return
  }

  const corpo = await resposta.json().catch(() => null)

  if (!resposta.ok || typeof corpo?.url !== 'string') {
    form.removeAttribute('aria-busy')
    /*
      400 (campo recusado, plano fora de venda), 409 (e-mail que já tem conta)
      e 429 (limite de requisições) trazem frase escrita para a tela. O resto
      é falha nossa, e o detalhe não ajuda quem está do outro lado.
    */
    const doServidor = [400, 409, 429].includes(resposta.status) && corpo?.error?.message
    const alvoDoErro = corpo?.error?.code === 'email_unavailable' ? email : null
    mostrarErro(
      doServidor || 'Não foi possível abrir o pagamento agora. Tente de novo em instantes.',
      alvoDoErro,
    )
    return
  }

  /* Antes de sair: a confirmação e a volta sem pagar leem daqui. `inicio` é
     o dia em que o teste começa, para a trilha da confirmação. */
  guardarAssinatura({ ...dados, inicio: Date.now() })
  window.location.assign(corpo.url)
})
