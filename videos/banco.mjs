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
  /* DELETE em `tabela` onde `coluna` começa com `prefixo` (ex: as parcelas
     "Nome - Parcela 1/3"). O prefixo vem do código da aula, nunca de fora. */
  apagarComeco: async (tabela, coluna, prefixo) =>
    (await rest('DELETE', `${tabela}?${coluna}=like.${encodeURIComponent(prefixo.replace(/[%_*]/g, ''))}*`)).length,
  /* Os ids das linhas de `tabela` onde `coluna` é exatamente `valor`. */
  ids: async (tabela, coluna, valor) => (await rest('GET', `${tabela}?select=id&${eq(coluna, valor)}`)).map((l) => l.id),
  /* Chama uma função do banco COMO a Diretora de teste, pelo mesmo caminho da
     tela: funções security definer que conferem o tenant e a permissão do JWT
     (ex: delete_contract_cascade) recusam a chave de serviço. */
  async rpcComoDiretora(funcao, args) {
    exigirDev()
    const cred = readFileSync(resolve(RAIZ, 'supabase/seed/credenciais.dev.local'), 'utf8')
    const bloco = cred.slice(cred.lastIndexOf('funcao: director'))
    const email = bloco.match(/email:\s*(\S+)/)[1]
    const senha = bloco.match(/senha:\s*(\S+)/)[1]
    const anon = { apikey: env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }
    const login = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: anon,
      body: JSON.stringify({ email, password: senha }),
    })
    if (!login.ok) throw new Error(`login da Diretora: HTTP ${login.status}`)
    const { access_token } = await login.json()
    const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/${funcao}`, {
      method: 'POST',
      headers: { ...anon, Authorization: `Bearer ${access_token}` },
      body: JSON.stringify(args),
    })
    if (!r.ok) throw new Error(`rpc ${funcao}: HTTP ${r.status} ${await r.text()}`)
    return r.json()
  },
  /* DELETE em `tabela` onde `coluna` está na lista. */
  async apagarEm(tabela, coluna, valores) {
    if (!valores.length) return 0
    return (await rest('DELETE', `${tabela}?${coluna}=in.(${valores.map(encodeURIComponent).join(',')})`)).length
  },
}
