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

async function rest(metodo, caminho) {
  exigirDev()
  const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'return=representation',
    },
  })
  if (!r.ok) throw new Error(`${metodo} ${caminho}: HTTP ${r.status} ${await r.text()}`)
  return r.json()
}

const eq = (coluna, valor) => `${coluna}=eq.${encodeURIComponent(valor)}`

export const banco = {
  /* DELETE em `tabela` onde `coluna` é exatamente `valor`. Devolve quantas linhas saíram. */
  apagar: async (tabela, coluna, valor) => (await rest('DELETE', `${tabela}?${eq(coluna, valor)}`)).length,
  /* Os ids das linhas de `tabela` onde `coluna` é exatamente `valor`. */
  ids: async (tabela, coluna, valor) => (await rest('GET', `${tabela}?select=id&${eq(coluna, valor)}`)).map((l) => l.id),
  /* DELETE em `tabela` onde `coluna` está na lista. */
  async apagarEm(tabela, coluna, valores) {
    if (!valores.length) return 0
    return (await rest('DELETE', `${tabela}?${coluna}=in.(${valores.map(encodeURIComponent).join(',')})`)).length
  },
}
