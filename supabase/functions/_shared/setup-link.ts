/*
  O link de criar senha do Diretor que nasceu por assinatura, e o endereço do app.

  O E-MAIL SAI PELO SUPABASE AUTH, NÃO DAQUI
    `resetPasswordForEmail` pede ao Auth um link de recuperação e o Auth manda
    pelo SMTP configurado no projeto. É o mesmo e-mail que a recuperação de
    senha vai usar quando ela existir, e por isso é o modelo "Reset password"
    do painel (Authentication > Email Templates) que precisa ganhar o texto do
    protótipo (prototypes/assinatura.html, telas 4 e 5).

    Enquanto o SMTP próprio (Resend) não estiver configurado, o Auth usa o
    remetente embutido do Supabase, que só entrega para endereços da equipe do
    projeto e tem teto de poucos e-mails por hora. Ou seja: hoje o envio pode
    falhar, ou "dar certo" sem chegar a ninguém. Quem chama trata a falha como
    aviso e nunca desfaz o escritório por causa dela.

  O REDIRECT
    `<APP_URL>/criar-senha`. O Auth só aceita redirect que esteja na lista de
    URLs permitidas do projeto (Authentication > URL Configuration); fora dela,
    ele cai no Site URL sem avisar. O link chega com a sessão no fragmento
    (fluxo implícito, que é o padrão deste cliente sem sessão persistida), e a
    tela de criar senha é quem a consome.
*/

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.111.0'

export function appUrl(): string {
  const url = Deno.env.get('APP_URL')?.trim().replace(/\/+$/, '')
  if (!url || !/^https?:\/\/[^/\s]+$/.test(url)) {
    throw new Error('APP_URL ausente ou invalida no ambiente da funcao.')
  }
  return url
}

export async function sendSetupLink(
  admin: SupabaseClient,
  email: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { error } = await admin.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl()}/criar-senha`,
  })
  if (error) {
    /* A mensagem do Auth às vezes cita o endereço ("Email address "x" is
       invalid"). O motivo vai para log e para stripe_webhook_events.error, que
       não guardam dado pessoal (0133): o e-mail sai daqui. */
    const reason = `${error.status ?? ''} ${error.message}`
      .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '<email>')
      .trim()
      .slice(0, 300)
    return { ok: false, reason }
  }
  return { ok: true }
}
