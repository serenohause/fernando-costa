#!/usr/bin/env node
/*
  Aplica no Auth hospedado os e-mails do login: assunto e HTML dos cinco
  modelos de supabase/templates/, aprovados em prototypes/emails.html.

    node scripts/auth-email-templates.mjs            ambiente ativo do .env

  O ALVO É O .env ATIVO (npm run env:dev | env:prod), mostrado antes de
  gravar. Em produção, exige --sim-producao, para não ser por engano.

  O HTML NÃO PODE TER COMENTÁRIO: o Auth renderiza com html/template do Go,
  que apaga comentários — inclusive o <!--[if mso]> do Outlook. O script
  recusa arquivo com "<!--".

  O texto diz que o link vale 1 hora: o script grava mailer_otp_exp = 3600.
  E grava o limite de envio (ver `corpo` abaixo).
*/
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  readFileSync(resolve(RAIZ, '.env'), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const { HAUSONE_ENV, SUPABASE_PROJECT_REF: REF, SUPABASE_ACCESS_TOKEN: TOKEN } = env
if (!REF || !TOKEN || !HAUSONE_ENV) {
  console.error('ABORTADO: .env sem HAUSONE_ENV, SUPABASE_PROJECT_REF ou SUPABASE_ACCESS_TOKEN.')
  process.exit(2)
}
if (HAUSONE_ENV === 'prod' && !process.argv.includes('--sim-producao')) {
  console.error('ABORTADO: o .env ativo é de PRODUÇÃO. Rode de novo com --sim-producao se for de propósito.')
  process.exit(2)
}

const PASTA = resolve(RAIZ, 'supabase/templates')
const assuntos = JSON.parse(readFileSync(resolve(PASTA, 'assuntos.json'), 'utf8'))
/* LIMITE DE ENVIO: o padrão do Supabase é 2 e-mails por hora para o projeto
   inteiro. Com ele, o segundo escritório que assina na mesma hora fica sem o
   link de criar senha. 30/h cabe no plano grátis do Resend (100/dia). */
const corpo = { mailer_otp_exp: 3600, rate_limit_email_sent: 30 }
for (const [tipo, assunto] of Object.entries(assuntos)) {
  const html = readFileSync(resolve(PASTA, `${tipo}.html`), 'utf8')
  if (html.includes('<!--')) {
    console.error(`ABORTADO: ${tipo}.html tem comentário HTML, que o Auth apaga.`)
    process.exit(2)
  }
  if (!html.includes('{{ .ConfirmationURL }}')) {
    console.error(`ABORTADO: ${tipo}.html sem {{ .ConfirmationURL }}.`)
    process.exit(2)
  }
  corpo[`mailer_subjects_${tipo}`] = assunto
  corpo[`mailer_templates_${tipo}_content`] = html
}

console.log(`alvo: ${HAUSONE_ENV} / ${REF}`)
const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(corpo),
})
const d = await r.json()
if (!r.ok) {
  console.error(`falhou: HTTP ${r.status} ${d.message ?? ''}`)
  process.exit(1)
}
for (const tipo of Object.keys(assuntos)) {
  const ok = d[`mailer_templates_${tipo}_content`] === corpo[`mailer_templates_${tipo}_content`]
  console.log(`${ok ? 'ok   ' : 'DIFERE'} ${tipo.padEnd(13)} ${d[`mailer_subjects_${tipo}`].slice(0, 60)}`)
}
console.log(`prazo do link: ${d.mailer_otp_exp}s · limite: ${d.rate_limit_email_sent}/h · site_url: ${d.site_url}`)
