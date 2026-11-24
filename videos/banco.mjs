import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PROJETO_DE_DEV, RAIZ } from './config.mjs'

/*
  Acesso ao banco de DEV com a chave de serviço, só para a aula apagar o que
  ela mesma criou. Recusa rodar se o .env ativo não for o de dev.
*/
const env = Object.fromEntries(
  readFileSync(resolve(RAIZ, '.env'), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)

function exigirDev() {
  if (env.HAUSONE_ENV !== 'dev' || env.SUPABASE_PROJECT_REF !== PROJETO_DE_DEV || !env.VITE_SUPABASE_URL?.includes(PROJETO_DE_DEV)) {
    throw new Error('O .env ativo não é o de dev: a aula não mexe em outro banco.')
  }
}

export const banco = {
  /* DELETE em `tabela` onde `coluna` é exatamente `valor`. Devolve quantas linhas saíram. */
  async apagar(tabela, coluna, valor) {
    exigirDev()
    const url = `${env.VITE_SUPABASE_URL}/rest/v1/${tabela}?${coluna}=eq.${encodeURIComponent(valor)}`
    const r = await fetch(url, {
      method: 'DELETE',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: 'return=representation',
      },
    })
    if (!r.ok) throw new Error(`apagar ${tabela}: HTTP ${r.status} ${await r.text()}`)
    return (await r.json()).length
  },
}
