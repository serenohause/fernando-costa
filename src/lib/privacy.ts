/*
  MODO PRIVACIDADE (prototypes/privacidade.html, aprovado): o olho da barra do
  topo, que troca valores, nomes de clientes e fornecedores, contatos,
  documentos e endereços por máscara para compartilhar a tela.

  ESTADO NUM MÓDULO, NÃO NUM CONTEXTO. A máscara é lida em formatador puro
  (formatCurrencyBRL, formatBRL...), em `useMemo`, em `title`, em toast — lugares
  onde um contexto do React não chega. O estado mora aqui e é lido de forma
  síncrona por quem pinta; quem precisa reagir à troca assina com
  `usePrivacy()` (src/lib/use-privacy.ts). A casca (AppLayout) assina e REMONTA o conteúdo das telas, das
  janelas, do sino e da busca quando o modo vira: é o que garante que nenhum
  `useMemo` antigo continue com o texto real na tela.

  LIDO ANTES DA PRIMEIRA PINTURA: a leitura do localStorage acontece na
  avaliação deste módulo, antes do `createRoot().render`. Recarregar a página
  durante um compartilhamento de tela não pisca o dado real.

  SEM IMPORT NENHUM de propósito: overview.ts e format.ts dependem daqui e são
  importados direto pelo Node nos testes (tests/painel-*.mjs).

  NÃO É SEGURANÇA (decisão 11 do protótipo): protege a tela, não o dado. O
  navegador continua com tudo no cache do React Query.
*/

export const PRIVACY_STORAGE_KEY = 'hausone:privacidade'

function readInitial(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PRIVACY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

let privacyOn = readInitial()
const listeners = new Set<() => void>()

function paintRoot() {
  if (typeof document === 'undefined') return
  if (privacyOn) document.documentElement.dataset.priv = '1'
  else delete document.documentElement.dataset.priv
}
paintRoot()

/* O modo agora. Síncrono: pode ser chamado em formatador, memo e handler. */
export function isPrivate(): boolean {
  return privacyOn
}

export function setPrivacy(on: boolean) {
  if (on === privacyOn) return
  privacyOn = on
  try {
    localStorage.setItem(PRIVACY_STORAGE_KEY, on ? '1' : '0')
  } catch {
    /* navegador sem storage: o modo vale até recarregar */
  }
  paintRoot()
  for (const listener of listeners) listener()
}

export function togglePrivacy() {
  setPrivacy(!privacyOn)
}

export function subscribePrivacy(listener: () => void) {
  listeners.add(listener)
  /* Outra aba do mesmo navegador mudou o modo: esta acompanha. */
  const onStorage = (event: StorageEvent) => {
    if (event.key === PRIVACY_STORAGE_KEY) setPrivacy(event.newValue === '1')
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/* ------------------------------------------------------------------------
   AS MÁSCARAS — uma por tipo de dado (tabela "Como mascarar" do protótipo).
   Bullets de comprimento fixo: comprimento variável revelaria o tamanho.
   ------------------------------------------------------------------------ */

export const MASK = {
  money: 'R$ ••••',
  percent: '••%',
  email: '•••••@•••••',
  phone: '(••) •••••-••••',
  cpf: '•••.•••.•••-••',
  cnpj: '••.•••.•••/••••-••',
  date: '••/••/••••',
  street: '••••••••, •••',
  link: 'https://••••••••',
  note: 'Observação oculta',
} as const

/* Todo texto mascarado tem "••": é como a casca reconhece uma máscara. */
export const MASK_MARK = '••'

const MASKED_NAME_RE = /^(Cliente|Projeto|Negociação|Fornecedor|Pessoa) [A-Z][2-9][A-Z]$/
const MASKED_TEXT = new Set<string>([MASK.note, 'Descrição oculta'])

export function isMasked(text: string | null | undefined): boolean {
  return (
    typeof text === 'string' &&
    (text.includes(MASK_MARK) || (privacyOn && (MASKED_NAME_RE.test(text) || MASKED_TEXT.has(text))))
  )
}

export type NameKind = 'client' | 'project' | 'negotiation' | 'supplier' | 'person'

const KIND_LABEL: Record<NameKind, string> = {
  client: 'Cliente',
  project: 'Projeto',
  negotiation: 'Negociação',
  supplier: 'Fornecedor',
  person: 'Pessoa',
}

/* Sem I e O, que se confundem com 1 e 0; sem 0 e 1 pelo mesmo motivo. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'

/*
  O CÓDIGO FIXO POR REGISTRO (decisão 1): letra-dígito-letra, derivado do id
  por hash (FNV-1a). Mesmo registro, mesmo código, em toda tela e toda sessão.
  Sem id, deriva do próprio nome — continua estável, e o mesmo nome rende o
  mesmo código.
*/
export function maskCode(kind: NameKind, key: string): string {
  let h = 0x811c9dc5
  const s = `${kind}:${key}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  const a = LETTERS[h % LETTERS.length]
  const b = DIGITS[Math.floor(h / LETTERS.length) % DIGITS.length]
  const c = LETTERS[Math.floor(h / (LETTERS.length * DIGITS.length)) % LETTERS.length]
  return `${a}${b}${c}`
}

export function maskedName(kind: NameKind, key: string | null | undefined): string {
  return `${KIND_LABEL[kind]} ${maskCode(kind, key ?? '')}`
}

/*
  "Cliente K7F" com o modo ligado; o nome real com ele desligado. Nome vazio
  continua vazio (quem chama mostra o "Sem cliente" de sempre).
*/
export function privateName(
  kind: NameKind,
  id: string | null | undefined,
  name: string | null | undefined,
): string {
  if (!name) return name ?? ''
  if (!privacyOn) return name
  return maskedName(kind, id || name)
}

/* Contato, documento, data pessoal, percentual comercial, link. */
export function privateText(kind: Exclude<keyof typeof MASK, 'money' | 'street' | 'note'>, value: string | null | undefined) {
  if (!value || !privacyOn) return value ?? ''
  return MASK[kind]
}

export function privateDoc(value: string | null | undefined): string {
  if (!value || !privacyOn) return value ?? ''
  return value.replace(/\D/g, '').length > 11 ? MASK.cnpj : MASK.cpf
}

/*
  Endereço: rua, número, complemento, bairro, CEP e lote somem; cidade e UF
  ficam (não identificam). `city` é o "Fortaleza – CE" que a tela já monta.
*/
export function privateStreet(value: string | null | undefined): string {
  if (!value || !privacyOn) return value ?? ''
  return MASK.street
}

/* Iniciais de cliente no avatar somem (identificam numa carteira pequena). */
export function privateInitials(value: string): string {
  return privacyOn ? '' : value
}

/*
  Endereço composto com o modo ligado: "••••••••, ••• · Goiânia – GO" — rua,
  número, complemento, bairro e CEP somem; cidade e UF ficam.
*/
export function privateAddress(
  full: string | null | undefined,
  city: string | null | undefined,
  state: string | null | undefined,
): string {
  if (!full || !privacyOn) return full ?? ''
  const place = [city, state].filter(Boolean).join(' – ')
  return place ? `${MASK.street} · ${place}` : MASK.street
}

/*
  Descrição em texto livre que costuma levar nome ("Pró-labore …", "Aluguel
  sala …") — a da conta a pagar. Vira "Descrição oculta"; a categoria fica.
*/
export const DESCRIPTION_MASK = 'Descrição oculta'

export function privateDescription(value: string | null | undefined): string {
  if (!value || !privacyOn) return value ?? ''
  return DESCRIPTION_MASK
}

/* Nome de arquivo anexado ("Orcamento_Alves.pdf") vira "Arquivo PDF". */
export function privateFileName(value: string | null | undefined): string {
  if (!value || !privacyOn) return value ?? ''
  const ext = value.includes('.') ? value.slice(value.lastIndexOf('.') + 1).toUpperCase() : ''
  return ext && ext.length <= 5 ? `Arquivo ${ext}` : 'Arquivo'
}
