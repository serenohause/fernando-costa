/*
  O QUE O FORMULÁRIO DE ASSINATURA DEIXA PARA AS PÁGINAS SEGUINTES.

  Duas páginas precisam do que a pessoa digitou, e nenhuma delas tem de onde
  ler: a volta do Stripe sem pagar (o cancel_url cai de novo no formulário, e
  o protótipo promete "seus dados continuam aqui") e a confirmação depois do
  pagamento (o success_url só traz o id da sessão do Checkout, e não há
  endpoint que responda e-mail e escritório a partir dele — nem deve haver:
  seria uma porta pública que devolve dado pessoal a quem tiver o id).

  sessionStorage, e não localStorage: o Checkout volta na MESMA aba, e o dado
  some quando a aba fecha. Num computador compartilhado, o próximo que abrir a
  LP não encontra o e-mail de quem assinou antes.

  É dado da própria pessoa, no navegador dela. Nada aqui é confiado pelo
  servidor: o que vale é o que a edge function gravou.
*/

const CHAVE = 'hausone.assinatura'

export function guardarAssinatura(dados) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(dados))
  } catch {
    /* Navegação privada com storage bloqueado: as páginas seguintes caem no
       texto sem e-mail. O pagamento não depende disto. */
  }
}

export function lerAssinatura() {
  try {
    const bruto = sessionStorage.getItem(CHAVE)
    if (!bruto) return null
    const dados = JSON.parse(bruto)
    return dados && typeof dados === 'object' ? dados : null
  } catch {
    return null
  }
}

/*
  AS DATAS DO TESTE, a partir do dia da assinatura. 14 dias com tudo liberado:
  o último é o 13º dia depois de hoje, e a primeira cobrança é no 15º (decisão
  do usuário; trial_period_days = 14 em start-subscription). Exemplo do
  protótipo: 26/11 → último dia 09/12 → cobrança 10/12.
*/
export function datasDoTeste(inicio) {
  const base = new Date(inicio)
  const somar = (dias) => {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate())
    d.setDate(d.getDate() + dias)
    return d
  }
  return { inicio: somar(0), ultimoDia: somar(13), primeiraCobranca: somar(14) }
}

export const diaMes = (data) =>
  data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export const mesmoDia = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
