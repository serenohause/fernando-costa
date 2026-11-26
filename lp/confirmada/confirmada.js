/*
  PAGAMENTO CONFIRMADO (prototypes/assinatura.html, tela 4).

  Preenche e-mail, escritório e a trilha do teste com o que o formulário
  deixou no sessionStorage, e liga o "Mandar o link de novo" à edge function
  `resend-setup-link`. Ver o cabeçalho de index.html para o caso sem dado.
*/

import { createIcons, Check, CircleAlert, MailCheck, Send } from 'lucide'
import { formatBrl, isPlanKey, planPriceCents } from '@/lib/plan-catalog'
import { datasDoTeste, diaMes, lerAssinatura, mesmoDia } from '../assinatura-sessao.js'

createIcons({ icons: { Check, CircleAlert, MailCheck, Send } })

const $ = (seletor) => document.querySelector(seletor)
const dados = lerAssinatura()
const temDados = typeof dados?.email === 'string' && dados.email !== ''

if (temDados) {
  $('[data-c-email]').textContent = dados.email
  $('[data-c-escritorio]').textContent = dados.escritorio ?? ''
  $('[data-c-com-dados]').hidden = false
  $('[data-c-sem-dados]').hidden = true
  $('[data-c-reenvio]').hidden = false

  if (isPlanKey(dados.plano) && typeof dados.inicio === 'number') {
    const datas = datasDoTeste(dados.inicio)
    /* "Hoje" só é verdade no dia: quem recarrega a página amanhã vê a data. */
    $('[data-c-hoje]').textContent = mesmoDia(datas.inicio, new Date())
      ? `Hoje, ${diaMes(datas.inicio)}`
      : diaMes(datas.inicio)
    $('[data-c-ultimo]').textContent = diaMes(datas.ultimoDia)
    $('[data-c-cobranca]').textContent = diaMes(datas.primeiraCobranca)
    $('[data-c-primeira]').textContent = formatBrl(
      planPriceCents(dados.plano, dados.ciclo === 'anual' ? 'anual' : 'mensal'),
      true,
    )
    $('[data-c-trilha]').hidden = false
  }
}

/*
  O REENVIO RESPONDE SEMPRE IGUAL ({ status: 'sent' }) e manda depois da
  resposta, para a página não virar consulta de quem é cliente. Então o texto
  de sucesso também não confirma nada: é o mesmo "se o e-mail tiver conta" da
  tela de link vencido (tela 5). Recusa por limite (429) traz a frase do
  servidor.
*/
const URL_REENVIO = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resend-setup-link`
const botao = $('[data-reenviar]')
const ok = $('[data-reenvio-ok]')
const erro = $('[data-reenvio-erro]')

botao?.addEventListener('click', async () => {
  if (!temDados || botao.getAttribute('aria-busy') === 'true') return
  botao.setAttribute('aria-busy', 'true')
  ok.hidden = true
  erro.hidden = true

  let mensagemDeErro = null
  try {
    const resposta = await fetch(URL_REENVIO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: dados.email }),
    })
    if (!resposta.ok) {
      const corpo = await resposta.json().catch(() => null)
      mensagemDeErro =
        resposta.status === 429 && corpo?.error?.message
          ? corpo.error.message
          : 'Não foi possível pedir o link agora. Tente de novo em instantes.'
    }
  } catch {
    mensagemDeErro = 'Não foi possível pedir o link agora. Confira sua conexão e tente de novo.'
  } finally {
    botao.removeAttribute('aria-busy')
  }

  if (mensagemDeErro) {
    $('[data-reenvio-erro-texto]').textContent = mensagemDeErro
    erro.hidden = false
  } else {
    ok.hidden = false
  }
})

