// Seed de VOLUME — tres meses de operacao no escritorio de teste.
//
// POR QUE ISTO EXISTE
//   Os seeds 01..10 criam um punhado de linhas por modulo, escolhidas a dedo para
//   exercitar casos de borda. Isso prova que a tela desenha cada estado, mas nao
//   mostra o sistema como um escritorio de verdade o ve: listas longas, graficos
//   com curva, funil com gente em toda etapa, recebimento todo mes. Este seed
//   ACRESCENTA ao escritorio de teste ~3 meses de operacao (15/09/2026 a
//   11/12/2026, com parcelas e prazos ate meados de 2027), sem apagar nada dos
//   seeds anteriores.
//
// COMO RODAR
//   npm run seed:volume            apaga o lote anterior (se houver) e recria
//   npm run seed:volume -- --remove so apaga o lote, sem recriar
//
//   Depende dos seeds 01..10 (escritorio, equipe, quadro do Fluxo, categorias).
//   Nao cria usuario de login nem mexe em colaborador/permissao: usa a equipe
//   que ja existe no escritorio.
//
// COMO O LOTE E RECONHECIDO (para remover e recriar)
//   Toda linha que este seed cria tem um id DETERMINISTICO com o prefixo
//   `5eed0b1e-` (ex: 5eed0b1e-0001-4000-8000-000000000001). A remocao apaga, em
//   cada tabela, as linhas do escritorio de teste cujo id cai na faixa
//   5eed0b1e-0000-0000-0000-000000000000 .. 5eed0b1e-ffff-ffff-ffff-ffffffffffff.
//   Nao precisa de arquivo de ids, nao suja texto que aparece na tela e nao usa
//   `legacy_id` — que relaxaria metade dos checks do banco (eles tem a forma
//   "... OR legacy_id IS NOT NULL") e marcaria o dado como importado.
//   O que gatilho cria em cima do lote (historico de etapa, eventos de tarefa,
//   eventos de pendencia) vai junto por cascade; avisos do sino gerados pela
//   atribuicao de tarefa sao apagados explicitamente.
//
// DETERMINISMO
//   RNG com semente fixa e "hoje" fixo em 2026-12-11 (VOLUME_TODAY no ambiente
//   troca a ancora). Rodar duas vezes gera exatamente o mesmo dado.
//
// SEGURANCA
//   - So roda no projeto Supabase de DESENVOLVIMENTO (ref conferido na URL).
//   - Mesma regra de supabase/seed/tenants.mjs: tenant fora da lista de teste e
//     sinal de dado real. A diferenca: o banco de dev tem um escritorio criado
//     pelo fluxo de assinatura (teste do checkout), sem cliente nenhum. Em vez de
//     `assertOnlyTestTenants` — que abortaria por causa dele — a trava daqui
//     aceita tenant estranho SO se ele nao tiver cliente, negociacao, contrato
//     nem projeto, e so no ref de dev. Qualquer dado de cliente fora dos
//     escritorios de teste aborta.
//   - Toda escrita e no escritorio `fernando-costa-teste`. Nada de Asaas, nada
//     de API externa, nada de migration.

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { TEST_TENANT_SLUGS } from './tenants.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const TEST_TENANT_SLUG = 'fernando-costa-teste'
const DEV_REF = 'muqaoymjsoyvwqfdanod'
const PROD_REF = 'yctbmijdyjjcoydasndy'

function loadEnv() {
  const env = { ...process.env }
  try {
    for (const line of readFileSync(resolve(ROOT, '.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  } catch {
    /* .env opcional */
  }
  return env
}

const env = loadEnv()
const URL = env.VITE_SUPABASE_URL
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
if (!URL || !SERVICE_KEY) {
  console.error('Faltam VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.')
  process.exit(1)
}

const db = createClient(URL, SERVICE_KEY, { auth: { persistSession: false } })

function fail(message) {
  console.error(`\n  ABORTADO: ${message}\n`)
  process.exit(1)
}

/* ── Ids do lote ─────────────────────────────────────────────────────────── */

const PREFIX = '5eed0b1e'
const ID_MIN = `${PREFIX}-0000-0000-0000-000000000000`
const ID_MAX = `${PREFIX}-ffff-ffff-ffff-ffffffffffff`
const TABLE_CODE = {
  suppliers: '0001',
  supplier_brands: '0002',
  clients: '0003',
  client_people: '0004',
  negotiations: '0005',
  negotiation_services: '0006',
  negotiation_stage_history: '0007',
  negotiation_owner_history: '0008',
  client_intakes: '0009',
  contracts: '000a',
  accounts_receivable: '000b',
  projects: '000c',
  project_purposes: '000d',
  project_land_types: '000e',
  project_rooms: '000f',
  tasks: '0010',
  task_checklist_items: '0011',
  project_diary_entries: '0012',
  project_site_visits: '0013',
  project_issues: '0014',
  activities: '0015',
  accounts_payable: '0016',
  budget_checklists: '0017',
  budget_checklist_items: '0018',
  map_properties: '0019',
  map_property_land_types: '001a',
  map_property_purposes: '001b',
}
const counters = {}
function vid(table) {
  const n = (counters[table] = (counters[table] ?? 0) + 1)
  return `${PREFIX}-${TABLE_CODE[table]}-4000-8000-${n.toString(16).padStart(12, '0')}`
}

/* ── RNG deterministico ──────────────────────────────────────────────────── */

function mulberry32(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20260915)
const int = (a, b) => a + Math.floor(rand() * (b - a + 1))
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const chance = (p) => rand() < p
function weighted(pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0)
  let r = rand() * total
  for (const [v, w] of pairs) {
    r -= w
    if (r <= 0) return v
  }
  return pairs[pairs.length - 1][0]
}
function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/* ── Datas ───────────────────────────────────────────────────────────────── */

const TODAY = env.VOLUME_TODAY || '2026-12-11'
const START = '2026-09-15'
const PRE_START = '2026-08-18'

function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function diffDays(a, b) {
  return Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000)
}
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d, last))
  return target.toISOString().slice(0, 10)
}
function weekday(iso) {
  return new Date(`${iso}T12:00:00Z`).getUTCDay()
}
function toWorkday(iso) {
  const w = weekday(iso)
  if (w === 6) return addDays(iso, 2)
  if (w === 0) return addDays(iso, 1)
  return iso
}
function ts(iso, hour = int(8, 18), minute = int(0, 59)) {
  return `${iso}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-03:00`
}
const minDate = (a, b) => (a < b ? a : b)
const maxDate = (a, b) => (a > b ? a : b)
const monthFirst = (iso) => `${iso.slice(0, 7)}-01`

/* Dia sorteado na janela com densidade crescente: o escritorio cresce. */
function growingDay(from, to, growth = 1.1) {
  const span = diffDays(from, to)
  const u = rand()
  const x = (-1 + Math.sqrt(1 + 2 * growth * u * (1 + growth / 2))) / growth
  let day = addDays(from, Math.min(span, Math.floor(x * (span + 1))))
  if (weekday(day) % 6 === 0 && chance(0.75)) day = toWorkday(day)
  return day > to ? to : day
}

/* ── Documentos, nomes, telefones ────────────────────────────────────────── */

function cpf() {
  const n = Array.from({ length: 9 }, () => int(0, 9))
  for (const len of [9, 10]) {
    let sum = 0
    for (let i = 0; i < len; i++) sum += n[i] * (len + 1 - i)
    const r = (sum * 10) % 11
    n.push(r === 10 ? 0 : r)
  }
  const s = n.join('')
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`
}
function cnpj() {
  const n = [...Array.from({ length: 8 }, () => int(0, 9)), 0, 0, 0, 1]
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const w2 = [6, ...w1]
  for (const w of [w1, w2]) {
    const sum = w.reduce((s, wi, i) => s + wi * n[i], 0)
    const r = sum % 11
    n.push(r < 2 ? 0 : 11 - r)
  }
  const s = n.join('')
  return `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}`
}
const digits = (s) => (s ?? '').replace(/\D/g, '')
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const FEMALE = ['Ana', 'Beatriz', 'Camila', 'Carolina', 'Daniela', 'Fernanda', 'Gabriela', 'Isabela', 'Juliana', 'Larissa', 'Letícia', 'Luana', 'Mariana', 'Natália', 'Patrícia', 'Paula', 'Renata', 'Sabrina', 'Tatiana', 'Vanessa', 'Cláudia', 'Débora', 'Aline', 'Bruna', 'Cristina', 'Eliane', 'Flávia', 'Giovana', 'Heloísa', 'Lívia', 'Marina', 'Priscila', 'Raquel', 'Simone', 'Thaís', 'Valéria', 'Adriana', 'Rafaela', 'Lorena', 'Yasmin']
const MALE = ['André', 'Bruno', 'Carlos', 'Daniel', 'Eduardo', 'Felipe', 'Gustavo', 'Henrique', 'Igor', 'João', 'José', 'Leonardo', 'Lucas', 'Marcelo', 'Mateus', 'Paulo', 'Pedro', 'Rafael', 'Ricardo', 'Rodrigo', 'Sérgio', 'Thiago', 'Vinícius', 'Wagner', 'Otávio', 'Fábio', 'Márcio', 'Renato', 'Alexandre', 'Diego', 'Guilherme', 'Murilo', 'Caio', 'Antônio', 'Luiz', 'Fernando', 'Roberto', 'Samuel', 'Arthur', 'Heitor']
const SURNAMES = ['Silva', 'Souza', 'Oliveira', 'Pereira', 'Almeida', 'Costa', 'Rodrigues', 'Martins', 'Carvalho', 'Gomes', 'Ribeiro', 'Rocha', 'Barbosa', 'Teixeira', 'Mendes', 'Cardoso', 'Araújo', 'Moreira', 'Batista', 'Freitas', 'Borges', 'Machado', 'Campos', 'Nunes', 'Pires', 'Vieira', 'Queiroz', 'Fonseca', 'Siqueira', 'Caiado', 'Jayme', 'Brandão', 'Guimarães', 'Magalhães', 'Lobo', 'Arantes', 'Bueno', 'Leão', 'Assis', 'Lacerda', 'Morais', 'Dourado', 'Toledo', 'Xavier', 'Coelho', 'Ferraz', 'Amaral', 'Rabelo', 'Paranhos', 'Valadão']
const EMAIL_DOMAINS = [['gmail.com', 10], ['hotmail.com', 3], ['outlook.com', 2], ['icloud.com', 2], ['yahoo.com.br', 1], ['uol.com.br', 1]]

const COMPANIES = [
  { name: 'Clínica Odontológica Sorriso Pleno Ltda', trade: 'Sorriso Pleno', slug: 'sorrisopleno', kind: 'clinic' },
  { name: 'Restaurante Sabor do Cerrado Ltda', trade: 'Sabor do Cerrado', slug: 'sabordocerrado', kind: 'restaurant' },
  { name: 'Agropecuária Boa Vista do Paranaíba S/A', trade: 'Fazenda Boa Vista', slug: 'boavistaagro', kind: 'farm_hq' },
  { name: 'Incorporadora Alto Padrão Empreendimentos Ltda', trade: 'Alto Padrão', slug: 'altopadraoinc', kind: 'developer' },
  { name: 'Pousada Serra dos Pireneus Ltda', trade: 'Pousada Serra dos Pireneus', slug: 'pousadapireneus', kind: 'hotel' },
  { name: 'Mendes & Arantes Advogados Associados', trade: 'Mendes & Arantes', slug: 'mendesarantes', kind: 'office' },
  { name: 'Farmácia Vida Plena Ltda', trade: 'Vida Plena', slug: 'farmaciavidaplena', kind: 'store' },
  { name: 'Colégio Novo Horizonte Ltda', trade: 'Colégio Novo Horizonte', slug: 'colegionovohorizonte', kind: 'school' },
  { name: 'Academia Corpo em Movimento Ltda', trade: 'Corpo em Movimento', slug: 'corpoemmovimento', kind: 'gym' },
  { name: 'Café Grão Goiano ME', trade: 'Grão Goiano', slug: 'graogoiano', kind: 'restaurant' },
  { name: 'Rota Sul Veículos Ltda', trade: 'Rota Sul Veículos', slug: 'rotasulveiculos', kind: 'showroom' },
  { name: 'Laboratório Bioanálises Goiás Ltda', trade: 'Bioanálises', slug: 'bioanalisesgo', kind: 'clinic' },
  { name: 'Imobiliária Cerrado Prime Ltda', trade: 'Cerrado Prime', slug: 'cerradoprime', kind: 'office' },
  { name: 'Distribuidora Araguaia Alimentos Ltda', trade: 'Araguaia Alimentos', slug: 'araguaiaalimentos', kind: 'warehouse' },
  { name: 'Construtora Vale Verde Ltda', trade: 'Vale Verde', slug: 'construtoravaleverde', kind: 'developer' },
  { name: 'Pet Center Amigo Fiel ME', trade: 'Amigo Fiel', slug: 'amigofielpet', kind: 'store' },
]

/* ── Geografia (Goias + DF) ──────────────────────────────────────────────── */

const CITIES = {
  'Goiânia': { state: 'GO', ddd: '62', cep: '74', lat: -16.6869, lng: -49.2648, spread: 0.05, w: 52,
    districts: ['Setor Bueno', 'Setor Marista', 'Setor Oeste', 'Jardim Goiás', 'Setor Sul', 'Alto da Glória', 'Jardim América', 'Setor Nova Suíça', 'Park Lozandes', 'Setor Pedro Ludovico', 'Setor Aeroporto', 'Vila Rosa', 'Setor Coimbra', 'Parque Amazônia'] },
  'Aparecida de Goiânia': { state: 'GO', ddd: '62', cep: '74', lat: -16.8198, lng: -49.2469, spread: 0.03, w: 8,
    districts: ['Cidade Vera Cruz', 'Jardim Luz', 'Setor Garavelo', 'Papillon Park', 'Buriti Sereno'] },
  'Anápolis': { state: 'GO', ddd: '62', cep: '75', lat: -16.3267, lng: -48.953, spread: 0.03, w: 6,
    districts: ['Jundiaí', 'Centro', 'Bairro Jundiaí', 'Setor Sul', 'Cidade Universitária'] },
  'Senador Canedo': { state: 'GO', ddd: '62', cep: '75', lat: -16.7084, lng: -49.0914, spread: 0.02, w: 3, districts: ['Jardim das Oliveiras', 'Vila Galvão', 'Centro'] },
  'Trindade': { state: 'GO', ddd: '62', cep: '75', lat: -16.6517, lng: -49.4927, spread: 0.02, w: 3, districts: ['Setor Maysa', 'Centro', 'Jardim Imperial'] },
  'Rio Verde': { state: 'GO', ddd: '64', cep: '75', lat: -17.7923, lng: -50.9192, spread: 0.03, w: 6, districts: ['Jardim Goiás', 'Setor Morada do Sol', 'Centro', 'Parque Bandeirante', 'Residencial Gameleira'] },
  'Jataí': { state: 'GO', ddd: '64', cep: '75', lat: -17.8814, lng: -51.7144, spread: 0.02, w: 3, districts: ['Setor Samuel Graham', 'Centro', 'Vila Fátima'] },
  'Caldas Novas': { state: 'GO', ddd: '64', cep: '75', lat: -17.7441, lng: -48.6252, spread: 0.02, w: 3, districts: ['Setor Turista II', 'Lago Corumbá', 'Centro'] },
  'Itumbiara': { state: 'GO', ddd: '64', cep: '75', lat: -18.4093, lng: -49.2158, spread: 0.02, w: 2, districts: ['Setor Planalto', 'Centro', 'Bairro Ipiranga'] },
  'Catalão': { state: 'GO', ddd: '64', cep: '75', lat: -18.1656, lng: -47.9447, spread: 0.02, w: 2, districts: ['Setor Universitário', 'Centro', 'Bairro Ipanema'] },
  'Pirenópolis': { state: 'GO', ddd: '62', cep: '72', lat: -15.8517, lng: -48.9592, spread: 0.02, w: 2, districts: ['Centro Histórico', 'Bonfim', 'Alto do Carmo'] },
  'Bela Vista de Goiás': { state: 'GO', ddd: '62', cep: '75', lat: -16.9728, lng: -48.9533, spread: 0.02, w: 2, districts: ['Centro', 'Setor Sul'] },
  'Hidrolândia': { state: 'GO', ddd: '62', cep: '75', lat: -16.9626, lng: -49.2282, spread: 0.02, w: 2, districts: ['Centro', 'Zona Rural'] },
  'Brasília': { state: 'DF', ddd: '61', cep: '71', lat: -15.8, lng: -47.86, spread: 0.06, w: 3, districts: ['Lago Sul', 'Asa Sul', 'Sudoeste', 'Águas Claras', 'Lago Norte'] },
}
const CITY_PAIRS = Object.entries(CITIES).map(([name, c]) => [name, c.w])
const GOIANIA_STREETS = () => pick([`Rua T-${int(2, 66)}`, `Rua C-${int(100, 260)}`, `Avenida T-${int(1, 15)}`, `Rua ${int(1, 150)}`, `Rua 1.${int(100, 150)}`, 'Avenida Portugal', 'Avenida 85', 'Avenida Ricardo Paranhos', 'Rua 9', 'Avenida Jamel Cecílio', 'Avenida Mutirão', 'Avenida Fued Sebba'])
const OTHER_STREETS = ['Rua das Palmeiras', 'Avenida Brasil', 'Rua Goiás', 'Rua Sete de Setembro', 'Avenida Independência', 'Rua Bahia', 'Rua Minas Gerais', 'Avenida Presidente Vargas', 'Rua Rui Barbosa', 'Rua dos Ipês', 'Avenida Goiás', 'Rua Tiradentes']
const CONDOS = ['Alphaville Flamboyant', 'Jardins Milano', 'Jardins Mônaco', 'Aldeia do Vale', 'Portal do Sol Green', 'Jardins Paris', 'Alphaville Araguaia', 'Granville', 'Jardins Atenas', 'Goiânia Golfe Clube', 'Jardins Verona', 'Jardins Florença']
const CONDO_STREETS = ['Alameda das Acácias', 'Alameda dos Ipês', 'Alameda Jacarandá', 'Alameda das Palmeiras', 'Alameda Flamboyant', 'Alameda Buriti', 'Alameda Pequi', 'Alameda Sucupira']

function cep(city) {
  return `${CITIES[city].cep}${int(100, 999)}-${String(int(0, 99) * 10).padStart(3, '0')}`
}
function coords(city, spread) {
  const c = CITIES[city]
  const s = spread ?? c.spread
  return {
    lat: Number((c.lat + (rand() - 0.5) * 2 * s).toFixed(6)),
    lng: Number((c.lng + (rand() - 0.5) * 2 * s).toFixed(6)),
  }
}
function streetFor(city) {
  return city === 'Goiânia' ? GOIANIA_STREETS() : pick(OTHER_STREETS)
}
function homeAddress(city) {
  const c = CITIES[city]
  const apt = chance(0.45)
  return {
    address_zipcode: cep(city),
    address_street: streetFor(city),
    address_number: String(int(10, 2400)),
    address_complement: apt ? `Apto ${int(1, 24)}0${int(1, 4)}` : null,
    address_district: pick(c.districts),
    address_city: city,
    address_state: c.state,
  }
}

/* ── Equipe ──────────────────────────────────────────────────────────────── */

let team = {}
const byName = (n) => {
  const c = team.all.find((x) => x.name === n)
  if (!c) fail(`colaborador "${n}" nao existe no escritorio de teste. Rode os seeds 01..10.`)
  return c
}

/* ── Guarda ──────────────────────────────────────────────────────────────── */

async function guard() {
  const ref = (URL.match(/https:\/\/([a-z0-9]+)\.supabase\.co/) ?? [])[1]
  if (ref === PROD_REF) fail('o .env aponta para a PRODUCAO. Rode `npm run env:dev` antes.')
  if (ref !== DEV_REF) fail(`o .env aponta para ${ref ?? URL}, que nao e o projeto de dev (${DEV_REF}).`)

  const known = `(${TEST_TENANT_SLUGS.join(',')})`
  const { data: foreign, error } = await db.from('tenants').select('id, slug').not('slug', 'in', known)
  if (error) fail(`nao consegui verificar os tenants: ${error.message}`)
  for (const t of foreign) {
    for (const table of ['clients', 'negotiations', 'contracts', 'projects']) {
      const { count, error: cErr } = await db
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', t.id)
      if (cErr) fail(`nao consegui contar ${table} de ${t.slug}: ${cErr.message}`)
      if (count > 0) {
        fail(
          `o escritorio "${t.slug}" nao e de teste e tem ${count} linha(s) em ${table}.\n` +
            '  Dado de cliente fora dos escritorios de teste: este seed nao roda aqui.',
        )
      }
    }
    console.log(`  aviso: escritorio "${t.slug}" fora da lista de teste, sem dado de cliente — ignorado`)
  }

  const { data: tenant } = await db.from('tenants').select('id').eq('slug', TEST_TENANT_SLUG).maybeSingle()
  if (!tenant) fail(`escritorio de teste "${TEST_TENANT_SLUG}" nao existe. Rode: npm run seed`)
  return tenant.id
}

/* ── Gravacao ────────────────────────────────────────────────────────────── */

let TENANT = null

/*
  Insercao em lote AGRUPADA PELO CONJUNTO DE CHAVES. O PostgREST monta uma lista
  unica de colunas com a uniao das chaves das linhas, e a linha que nao traz uma
  delas recebe NULO explicito (e nao o default) — o problema descrito nos seeds
  03 e 04. Agrupar por assinatura de chaves deixa cada linha usar o default do
  banco onde ela omite.
*/
async function insertMany(table, rows) {
  const groups = new Map()
  for (const raw of rows) {
    const row = {}
    for (const [k, v] of Object.entries(raw)) if (v !== undefined) row[k] = v
    row.tenant_id = TENANT
    const sig = Object.keys(row).sort().join(',')
    if (!groups.has(sig)) groups.set(sig, [])
    groups.get(sig).push(row)
  }
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i += 300) {
      const chunk = group.slice(i, i + 300)
      const { error } = await db.from(table).insert(chunk)
      if (error) fail(`inserir em ${table}: ${error.message}\n  ${error.details ?? ''}\n  linha: ${JSON.stringify(chunk[0]).slice(0, 400)}`)
    }
  }
}

const DELETE_ORDER = [
  'activities',
  'budget_checklist_items',
  'budget_checklists',
  'map_property_land_types',
  'map_property_purposes',
  'map_properties',
  'accounts_receivable',
  'accounts_payable',
  'project_issues',
  'project_site_visits',
  'project_diary_entries',
  'task_checklist_items',
  'tasks',
  'project_rooms',
  'project_purposes',
  'project_land_types',
  'projects',
  'contracts',
  'client_intakes',
  'negotiation_owner_history',
  'negotiation_stage_history',
  'negotiation_services',
  'negotiations',
  'client_people',
  'clients',
  'supplier_brands',
  'suppliers',
]

async function removeBatch() {
  // Aviso do sino gerado pela atribuicao de tarefa: FK com ON DELETE SET NULL,
  // entao apagar a tarefa deixaria o aviso orfao na caixa de alguem.
  {
    const { error } = await db
      .from('notifications')
      .delete()
      .eq('tenant_id', TENANT)
      .gte('task_id', ID_MIN)
      .lte('task_id', ID_MAX)
    if (error) fail(`limpar avisos: ${error.message}`)
  }
  // Ocorrencias de conta recorrente antes das maes (FK sem cascade).
  {
    const { error } = await db
      .from('accounts_payable')
      .delete()
      .eq('tenant_id', TENANT)
      .gte('id', ID_MIN)
      .lte('id', ID_MAX)
      .not('recurrence_parent_id', 'is', null)
    if (error) fail(`limpar ocorrencias recorrentes: ${error.message}`)
  }
  let total = 0
  for (const table of DELETE_ORDER) {
    const { count, error } = await db
      .from(table)
      .delete({ count: 'exact' })
      .eq('tenant_id', TENANT)
      .gte('id', ID_MIN)
      .lte('id', ID_MAX)
    if (error) fail(`limpar ${table}: ${error.message}`)
    total += count ?? 0
  }
  return total
}

/* ══════════════════════════════════════════════════════════════════════════
   GERACAO
   ══════════════════════════════════════════════════════════════════════════ */

/* Tipos de trabalho. `path` = interiores (sem projeto legal) ou arquitetura. */
const KINDS = {
  condo_house: { label: 'Residência', type: () => weighted([['architecture_interiors', 5], ['full', 3], ['architecture', 2]]), services: ['architecture', 'interiors'], value: [140000, 600000], path: 'arch', site: 'condo', purpose: 'Moradia', land: 'Loteamento fechado', area: [360, 1200], built: [220, 650] },
  house: { label: 'Residência', type: () => 'architecture', services: ['architecture'], value: [90000, 320000], path: 'arch', site: 'lot', purpose: 'Moradia', land: 'Loteamento aberto', area: [300, 800], built: [160, 420] },
  apt_reform: { label: 'Reforma de apartamento', type: () => 'architecture_interiors', services: ['interiors'], value: [30000, 140000], path: 'int', site: 'home', purpose: 'Moradia', land: null, area: null, built: [70, 260] },
  apt_interiors: { label: 'Interiores', type: () => 'architecture_interiors', services: ['interiors'], value: [35000, 180000], path: 'int', site: 'home', purpose: 'Moradia', land: null, area: null, built: [80, 320] },
  country: { label: 'Casa de campo', type: () => weighted([['architecture', 3], ['architecture_interiors', 1]]), services: ['architecture'], value: [120000, 420000], path: 'arch', site: 'rural', purpose: 'Lazer', land: 'Área rural', area: [5000, 40000], built: [180, 520] },
  townhouses: { label: 'Sobrados geminados', type: () => 'architecture_engineering', services: ['architecture', 'structural', 'electrical', 'plumbing'], value: [110000, 380000], path: 'arch', site: 'lot', purpose: 'Investimento', land: 'Loteamento aberto', area: [400, 1400], built: [260, 720] },
  clinic: { label: 'Reforma da clínica', type: () => 'architecture_interiors', services: ['architecture', 'interiors'], value: [60000, 220000], path: 'int', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: null, built: [120, 420] },
  restaurant: { label: 'Projeto do restaurante', type: () => 'architecture_interiors', services: ['architecture', 'interiors', 'electrical'], value: [70000, 260000], path: 'int', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: null, built: [140, 480] },
  farm_hq: { label: 'Sede da fazenda', type: () => 'architecture_engineering', services: ['architecture', 'structural', 'electrical'], value: [220000, 600000], path: 'arch', site: 'rural', purpose: 'Comercial', land: 'Área rural', area: [10000, 60000], built: [400, 1400] },
  developer: { label: 'Residencial', type: () => 'full', services: ['architecture', 'interiors', 'structural', 'electrical', 'plumbing'], value: [280000, 600000], path: 'arch', site: 'lot', purpose: 'Investimento', land: 'Terreno', area: [1200, 5000], built: [900, 3200] },
  hotel: { label: 'Ampliação da pousada', type: () => 'full', services: ['architecture', 'interiors', 'structural'], value: [200000, 520000], path: 'arch', site: 'commercial', purpose: 'Hoteleiro', land: 'Comercial', area: [2000, 8000], built: [500, 1600] },
  office: { label: 'Interiores do escritório', type: () => 'architecture_interiors', services: ['interiors'], value: [45000, 160000], path: 'int', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: null, built: [90, 380] },
  store: { label: 'Projeto da loja', type: () => 'architecture_interiors', services: ['architecture', 'interiors'], value: [40000, 150000], path: 'int', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: null, built: [80, 300] },
  school: { label: 'Ampliação do colégio', type: () => 'architecture_engineering', services: ['architecture', 'structural', 'electrical', 'plumbing'], value: [240000, 600000], path: 'arch', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: [2500, 9000], built: [800, 2600] },
  gym: { label: 'Projeto da academia', type: () => 'architecture_interiors', services: ['architecture', 'interiors', 'electrical'], value: [60000, 200000], path: 'int', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: null, built: [300, 900] },
  showroom: { label: 'Showroom', type: () => 'architecture_engineering', services: ['architecture', 'structural', 'electrical'], value: [150000, 450000], path: 'arch', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: [1500, 6000], built: [600, 1800] },
  warehouse: { label: 'Galpão e escritórios', type: () => 'architecture_engineering', services: ['architecture', 'structural', 'electrical', 'plumbing'], value: [180000, 520000], path: 'arch', site: 'commercial', purpose: 'Comercial', land: 'Comercial', area: [3000, 12000], built: [1200, 4000] },
}
const PF_KINDS = [['condo_house', 30], ['house', 14], ['apt_reform', 20], ['apt_interiors', 13], ['country', 8], ['townhouses', 5]]

function valueIn([lo, hi]) {
  const u = Math.pow(rand(), 1.35)
  const v = Math.exp(Math.log(lo) + u * (Math.log(hi) - Math.log(lo)))
  return Math.round(v / 500) * 500
}

/* Endereco da obra conforme o tipo de trabalho. */
function siteFor(kind, client) {
  const k = KINDS[kind]
  if (k.site === 'home') {
    return {
      street: client.address_street, number: client.address_number, complement: client.address_complement ?? `Apto ${int(2, 22)}0${int(1, 4)}`,
      district: client.address_district, city: client.address_city, state: client.address_state, zipcode: client.address_zipcode,
      condo: null, block: null, lot: null,
    }
  }
  if (k.site === 'condo') {
    const city = chance(0.8) ? 'Goiânia' : pick(['Aparecida de Goiânia', 'Senador Canedo', 'Rio Verde', 'Anápolis'])
    const condo = city === 'Goiânia' ? pick(CONDOS) : pick(['Buriti Park', 'Jardins do Lago', 'Portal das Águas'])
    const block = String(int(1, 32))
    const lot = String(int(1, 40))
    return { street: pick(CONDO_STREETS), number: `Quadra ${block}, Lote ${lot}`, complement: null, district: condo, city, state: 'GO', zipcode: cep(city), condo, block, lot }
  }
  if (k.site === 'rural') {
    const city = pick(['Pirenópolis', 'Caldas Novas', 'Hidrolândia', 'Bela Vista de Goiás', 'Rio Verde', 'Jataí'])
    return { street: `Rodovia GO-${pick(['020', '040', '060', '070', '139', '213', '330'])}`, number: `Km ${int(4, 60)}`, complement: 'Zona Rural', district: 'Zona Rural', city, state: 'GO', zipcode: cep(city), condo: null, block: null, lot: null }
  }
  const city = client.address_state === 'DF' ? 'Goiânia' : client.address_city
  const open = k.site === 'lot' && chance(0.5)
  return {
    street: streetFor(city), number: String(int(10, 3000)), complement: k.site === 'commercial' ? pick([null, `Sala ${int(1, 20)}`, 'Loja 2', 'Térreo']) : null,
    district: pick(CITIES[city].districts), city, state: CITIES[city].state, zipcode: cep(city),
    condo: open ? `Loteamento ${pick(['Jardim Primavera', 'Parque das Flores', 'Residencial Vale do Sol', 'Setor Cristina'])}` : null,
    block: open ? String(int(1, 40)) : null, lot: open ? String(int(1, 30)) : null,
  }
}

/* ── Etapas do Fluxo ─────────────────────────────────────────────────────── */

const ARCH_PATH = ['not_started', 'levantamento', 'briefing', 'preliminary_study', 'layout', 'renderings', 'legal_permit', 'hoa_approval', 'construction_docs', 'engineering_docs', 'under_construction']
const INT_PATH = ['not_started', 'levantamento', 'briefing', 'layout', 'renderings', 'construction_docs', 'under_construction']
const PHASE_DAYS = { not_started: 4, levantamento: 6, briefing: 7, preliminary_study: 13, layout: 11, renderings: 15, legal_permit: 18, hoa_approval: 12, construction_docs: 26, engineering_docs: 22, under_construction: 999 }
const PHASE_TASK = {
  not_started: ['Contrato assinado — agendar briefing', 'administrative', 4],
  levantamento: ['Levantamento do imóvel e fotos', 'technical', 8],
  briefing: ['Reunião de briefing com o cliente', 'meeting', 6],
  preliminary_study: ['Estudo preliminar — implantação e volumetria', 'technical', 32],
  layout: ['Estudo de layout dos ambientes', 'technical', 24],
  renderings: ['Perspectivas e apresentação 3D', 'technical', 36],
  legal_permit: ['Projeto legal para a prefeitura', 'technical', 40],
  hoa_approval: ['Aprovação na comissão do condomínio', 'administrative', 10],
  construction_docs: ['Projeto executivo', 'technical', 80],
  engineering_docs: ['Compatibilização dos projetos complementares', 'review', 50],
  under_construction: ['Acompanhamento de obra', 'technical', 30],
}
const PROJECT_STATUS_BY_PHASE = (phase) =>
  phase === 'not_started' ? 'under_contract' : ['legal_permit', 'hoa_approval'].includes(phase) ? 'in_approval' : 'in_development'
const ROOMS = ['Sala de estar', 'Cozinha', 'Suíte master', 'Varanda gourmet', 'Lavabo', 'Home office', 'Suíte 2', 'Área de serviço', 'Closet', 'Piscina e deck']
const COMMERCIAL_ROOMS = ['Recepção', 'Sala de atendimento', 'Copa', 'Sanitários', 'Área técnica', 'Fachada']

/* ══════════════════════════════════════════════════════════════════════════ */

async function main() {
  console.log(`\nSeed de volume — ${URL}\n  hoje (ancora): ${TODAY}\n`)
  TENANT = await guard()

  const removed = await removeBatch()
  if (removed) console.log(`  Lote anterior removido (${removed} linhas)`)
  if (process.argv.includes('--remove')) {
    console.log('  --remove: nada recriado.\n')
    return
  }

  /* ── Leitura do que ja existe ────────────────────────────────────────── */
  const { data: collaborators } = await db
    .from('collaborators')
    .select('id, name, role, status, coordinator_id')
    .eq('tenant_id', TENANT)
  team.all = collaborators
  const helena = byName('Helena Vasconcelos')
  const rafael = byName('Rafael Bittencourt')
  const juliana = byName('Juliana Prado')
  const marcos = byName('Marcos Tavares')
  const larissa = byName('Larissa Fontes')
  const COMMERCIAL = [[helena, 40], [marcos, 25], [byName('Karina Bastos'), 20], [byName('Elisa Monteiro'), 15]]
  const COORDS = ['Rafael Bittencourt', 'Larissa Fontes', 'Karina Bastos', 'Nelson Aguiar', 'Bruno Caldeira', 'Elisa Monteiro', 'Henrique Sales'].map(byName)
  const ARCHS = ['Camila Nogueira', 'Lucas Vilela', 'Olivia Sampaio', 'Camila Rezende', 'Fabio Queiroz', 'Isabela Cordeiro', 'Anna Beatriz Rezende', 'Gustavo Menezes'].map(byName)
  const INTERNS = ['Pedro Henrique Lima', 'Joao Peixoto', 'Mariana Trindade', 'Pedro Macedo', 'Amanda Ribeiro', 'Diego Fontoura', 'Gabriela Nunes'].map(byName)
  // Quem esta fora hoje so trabalhou ate a data de saida.
  const AWAY_FROM = { 'Anna Beatriz Rezende': '2026-11-23', 'Gustavo Menezes': '2026-10-19' }
  const availableAt = (c, day) => !AWAY_FROM[c.name] || day < AWAY_FROM[c.name]
  const OPS = [...COORDS, ...ARCHS.filter((a) => !AWAY_FROM[a.name])]

  const { data: serviceTypes } = await db.from('service_types').select('id, key').eq('tenant_id', TENANT)
  const serviceId = new Map(serviceTypes.map((s) => [s.key, s.id]))

  const { data: columns } = await db
    .from('kanban_columns')
    .select('id, key, label, shows_project_rooms')
    .eq('tenant_id', TENANT)
  const colByKey = new Map(columns.map((c) => [c.key, c]))
  for (const k of [...ARCH_PATH]) if (!colByKey.has(k)) fail(`etapa "${k}" nao existe no quadro do Fluxo`)
  const phaseLabel = (k) => colByKey.get(k)?.label ?? k

  const { data: objectives } = await db
    .from('kanban_column_objectives')
    .select('column_id, title, is_required, display_order, section:kanban_column_objective_sections(name)')
    .eq('tenant_id', TENANT)
    .order('display_order')
  const objectivesByPhase = new Map()
  for (const o of objectives) {
    const col = columns.find((c) => c.id === o.column_id)
    if (!col) continue
    if (!objectivesByPhase.has(col.key)) objectivesByPhase.set(col.key, [])
    objectivesByPhase.get(col.key).push({ title: o.title, is_required: o.is_required, section: o.section?.name ?? null })
  }

  const { data: tags } = await db.from('operational_tags').select('key, label').eq('tenant_id', TENANT)
  const tagLabel = (k) => tags.find((t) => t.key === k)?.label ?? k

  const { data: existingClients } = await db
    .from('clients')
    .select('phone_digits, tax_id_digits, email')
    .eq('tenant_id', TENANT)
  const usedPhones = new Set(existingClients.map((c) => c.phone_digits).filter(Boolean))
  const usedDocs = new Set(existingClients.map((c) => c.tax_id_digits).filter(Boolean))
  const usedEmails = new Set(existingClients.map((c) => (c.email ?? '').toLowerCase()).filter(Boolean))

  const { data: existingContracts } = await db.from('contracts').select('contract_number').eq('tenant_id', TENANT)
  const usedNumbers = new Set(existingContracts.map((c) => c.contract_number))

  const { data: existingSuppliers } = await db
    .from('suppliers')
    .select('id, name, category, commission_percent, status')
    .eq('tenant_id', TENANT)

  const { data: openActivities } = await db
    .from('activities')
    .select('collaborator_id, execution_order')
    .eq('tenant_id', TENANT)
    .not('execution_order', 'is', null)
  const maxOrder = new Map()
  for (const a of openActivities) maxOrder.set(a.collaborator_id, Math.max(maxOrder.get(a.collaborator_id) ?? 0, a.execution_order))

  /* ── 1. Fornecedores ─────────────────────────────────────────────────── */
  const SUPPLIER_DEFS = [
    ['Porcellanati Revestimentos', 'ceramics_porcelain', ['Portinari', 'Eliane', 'Biancogres']],
    ['Cerâmica Atlas Goiânia', 'ceramics_porcelain', ['Atlas', 'Ceusa']],
    ['Deca Store Marista', 'fixtures_sanitaryware', ['Deca', 'Hydra']],
    ['Docol Center Anápolis', 'fixtures_sanitaryware', ['Docol', 'Roca']],
    ['Mármores Pireneus', 'natural_stone', ['Travertino Navona', 'Quartzito Taj Mahal']],
    ['La Lampe Iluminação', 'indoor_lighting', ['La Lampe', 'Stella']],
    ['Lumini Externa GO', 'outdoor_lighting', ['Lumini', 'Interlight']],
    ['Esquadrias Alumifort', 'frames_openings', ['Alcoa Linha Gold', 'Hydro']],
    ['Vidrotec Temperados', 'glass_mirrors', ['Guardian', 'Cebrace']],
    ['Casa Inteligente Automação', 'home_automation', ['Control4', 'Lutron']],
    ['Sol do Cerrado Energia', 'solar_energy', ['Canadian Solar', 'Fronius']],
    ['Tintas Suvinil Centro-Oeste', 'paint_texture', ['Suvinil', 'Coral']],
    ['Verde Vivo Paisagismo', 'landscaping', ['Verde Vivo']],
    ['Marcenaria Arte em Madeira', 'cabinetry', ['Arauco', 'Duratex']],
    ['Marcenaria Bom Jesus', 'cabinetry', ['Guararapes']],
    ['Madeireira Ipê Goiás', 'wood', ['Cumaru', 'Ipê']],
    ['Fundacional Engenharia', 'structure_foundation', ['Gerdau']],
    ['Elétrica e Hidráulica Paranaíba', 'electrical_plumbing', ['Tigre', 'Prysmian', 'Schneider']],
    ['Climatiza GO Ar-Condicionado', 'hvac', ['Daikin', 'Fujitsu']],
    ['ThyssenLift Elevadores Goiás', 'elevators', ['TK Elevator']],
    ['Piscinas Água Viva', 'pool_equipment', ['Sodramar', 'Nautilus']],
    ['Ateliê do Mobiliário', 'other', ['Sergio Rodrigues', 'Etel']],
  ]
  const suppliers = []
  const brands = []
  for (const [name, category, brandNames] of SUPPLIER_DEFS) {
    const id = vid('suppliers')
    const city = weighted([['Goiânia', 7], ['Aparecida de Goiânia', 2], ['Anápolis', 1]])
    const model = weighted([['sales_commission', 4], ['price_discount', 2], ['commission_and_discount', 2], ['spec_exclusivity', 1], ['none', 1]])
    const hasComm = ['sales_commission', 'commission_and_discount'].includes(model)
    const created = addDays(PRE_START, int(-200, 80))
    const contact = `${pick([...FEMALE, ...MALE])} ${pick(SURNAMES)}`
    suppliers.push({
      id, name, category,
      contact_whatsapp: `(62) 9${int(8100, 9999)}-${int(1000, 9999)}`,
      partnership_tier: weighted([['strategic', 2], ['preferred', 4], ['registered', 5], ['under_evaluation', 2]]),
      contact_name: contact,
      contact_email: `${plain(contact.split(' ')[0])}@${plain(name).replace(/[^a-z]/g, '').slice(0, 18)}.com.br`,
      phone: `(62) 3${int(200, 999)}-${int(1000, 9999)}`,
      website: chance(0.6) ? `https://www.${plain(name).replace(/[^a-z]/g, '').slice(0, 18)}.com.br` : null,
      address: `${streetFor(city)}, ${int(10, 2500)}`,
      city, state: 'GO',
      has_showroom: chance(0.5),
      serves_outside_fortaleza: chance(0.4),
      partnership_model: model,
      commission_percent: hasComm ? pick([3, 4, 5, 6, 7, 8, 10]) : null,
      commission_payment_term: hasComm ? pick(['on_delivery', 'net_30_after_delivery', 'net_60_after_delivery', 'after_client_payment']) : null,
      standard_discount_percent: ['price_discount', 'commission_and_discount'].includes(model) ? pick([5, 8, 10, 12, 15]) : null,
      average_delivery_time: pick(['7 dias', '15 dias', '20 a 30 dias', '30 dias', '45 dias', 'sob encomenda']),
      status: weighted([['active', 8], ['negotiating', 2], ['inactive', 1]]),
      notes: chance(0.3) ? pick(['Atende bem obra fora de Goiânia.', 'Prazo costuma atrasar em dezembro.', 'Showroom com sala de reunião para levar cliente.', 'Pedir sempre orçamento com frete incluso.']) : null,
      created_at: ts(created), updated_at: ts(created),
    })
    for (const b of brandNames) brands.push({ id: vid('supplier_brands'), supplier_id: id, name: b, created_at: ts(created), updated_at: ts(created) })
  }
  await insertMany('suppliers', suppliers)
  await insertMany('supplier_brands', brands)
  const allSuppliers = [...existingSuppliers, ...suppliers]
  console.log(`  ${suppliers.length} fornecedores, ${brands.length} marcas`)

  /* ── 2. Clientes ─────────────────────────────────────────────────────── */
  const N_PRE = 9
  const N_WINDOW = 96
  const clientDays = [
    ...Array.from({ length: N_PRE }, () => growingDay(PRE_START, addDays(START, -1), 0.5)),
    ...Array.from({ length: N_WINDOW }, () => growingDay(START, TODAY)),
  ].sort()
  const usedNames = new Set()
  const companyPool = shuffle(COMPANIES)
  const clients = []
  for (const day of clientDays) {
    const isCompany = companyPool.length > 0 && chance(0.15)
    let row
    let kind
    let firstName
    if (isCompany) {
      const co = companyPool.pop()
      kind = co.kind
      const city = weighted([['Goiânia', 6], ['Anápolis', 1], ['Rio Verde', 1], ['Aparecida de Goiânia', 1], ['Pirenópolis', co.kind === 'hotel' ? 6 : 0]])
      const addr = homeAddress(city)
      addr.address_complement = pick([null, `Sala ${int(101, 1210)}`, 'Térreo'])
      let doc
      do doc = cnpj()
      while (usedDocs.has(digits(doc)))
      usedDocs.add(digits(doc))
      let phone
      do phone = `(${CITIES[city].ddd}) 3${int(200, 999)}-${int(1000, 9999)}`
      while (usedPhones.has(digits(phone)))
      usedPhones.add(digits(phone))
      const email = `${pick(['contato', 'financeiro', 'administrativo', 'diretoria'])}@${co.slug}.com.br`
      usedEmails.add(email)
      firstName = co.trade
      row = {
        name: co.name, phone, email, client_type: 'company', tax_id: doc,
        company_legal_name: co.name, company_trade_name: co.trade,
        company_state_registration: chance(0.6) ? `10.${int(100, 999)}.${int(100, 999)}-${int(0, 9)}` : null,
        ...addr,
      }
    } else {
      kind = weighted(PF_KINDS)
      const female = chance(0.55)
      let name
      do {
        firstName = pick(female ? FEMALE : MALE)
        const s1 = pick(SURNAMES)
        let s2 = pick(SURNAMES)
        while (s2 === s1) s2 = pick(SURNAMES)
        name = chance(0.7) ? `${firstName} ${s1} ${s2}` : `${firstName} ${s2}`
      } while (usedNames.has(name))
      usedNames.add(name)
      const city = weighted(CITY_PAIRS)
      const addr = homeAddress(city)
      let doc = null
      if (chance(0.88)) {
        do doc = cpf()
        while (usedDocs.has(digits(doc)))
        usedDocs.add(digits(doc))
        if (chance(0.15)) doc = digits(doc)
      }
      let phone
      do phone = `(${CITIES[city].ddd}) 9${int(8100, 9999)}-${int(1000, 9999)}`
      while (usedPhones.has(digits(phone)))
      usedPhones.add(digits(phone))
      let email = null
      if (chance(0.85)) {
        const parts = plain(name).split(' ')
        const base = pick([`${parts[0]}.${parts[parts.length - 1]}`, `${parts[0]}${parts[parts.length - 1]}`, `${parts[0]}.${parts[1]}`, `${parts[0]}${int(70, 99)}`])
        let tries = 0
        do email = `${base}${tries++ > 0 ? int(1, 99) : ''}@${weighted(EMAIL_DOMAINS)}`
        while (usedEmails.has(email))
        usedEmails.add(email)
      }
      row = {
        name, phone, email, client_type: 'individual', tax_id: doc,
        birth_date: chance(0.65) ? `${int(1958, 1994)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}` : null,
        ...addr,
      }
    }
    const lead = weighted([['instagram', 34], ['referral', 32], ['website', 20], ['other', 14]])
    clients.push({
      id: vid('clients'),
      ...row,
      lead_source: lead,
      created_at: ts(day),
      updated_at: ts(day),
      _day: day,
      _kind: kind,
      _first: firstName,
    })
  }
  // Indicacoes: metade aponta para um cliente anterior do proprio lote.
  for (let i = 0; i < clients.length; i++) {
    const c = clients[i]
    if (c.lead_source !== 'referral') continue
    if (i > 5 && chance(0.5)) {
      const ref = clients[int(0, i - 1)]
      c.referrer_client_id = ref.id
      c.referrer_name = ref.name
    } else {
      c.referrer_name = `${pick([...FEMALE, ...MALE])} ${pick(SURNAMES)}${chance(0.3) ? ' (arquiteto parceiro)' : ''}`
    }
  }
  // Endereco da obra e observacao.
  for (const c of clients) {
    c._site = siteFor(c._kind, c)
    if (KINDS[c._kind].site !== 'home' && chance(0.75)) {
      Object.assign(c, {
        site_zipcode: c._site.zipcode, site_street: c._site.street, site_number: c._site.number,
        site_district: c._site.district, site_complement: c._site.complement, site_city: c._site.city, site_state: c._site.state,
      })
    }
    if (chance(0.35)) {
      c.notes = pick([
        'Prefere contato por WhatsApp no fim da tarde.',
        'Casal decide junto; marcar reuniões com os dois.',
        'Já tem terreno quitado, quer começar a obra no próximo ano.',
        'Pediu referência de obras entregues do escritório.',
        'Cliente exigente com prazo. Mandar cronograma por escrito.',
        'Viu o projeto do vizinho no condomínio e quis o mesmo padrão.',
        'Orçamento definido, não quer passar do teto combinado.',
        'Mora fora, reuniões por vídeo na maior parte do tempo.',
        'Precisa de aprovação do banco para o financiamento da obra.',
      ])
    }
  }
  const clientRows = clients.map(({ _day, _kind, _first, _site, ...r }) => r)
  // Indicado precisa existir antes: insere em ordem de criacao, em duas levas.
  const firstWave = clientRows.filter((c) => !c.referrer_client_id)
  const secondWave = clientRows.filter((c) => c.referrer_client_id)
  await insertMany('clients', firstWave)
  await insertMany('clients', secondWave)

  // Titulares e contatos extras.
  const people = []
  for (const c of clients) {
    if (!chance(c.client_type === 'company' ? 0.6 : 0.28)) continue
    const rel = c.client_type === 'company' ? pick(['representative', 'partner']) : weighted([['spouse', 6], ['co_owner', 2], ['child', 1], ['other', 1]])
    const surname = c.name.split(' ').slice(-1)[0]
    const pname = `${pick(rel === 'spouse' ? (FEMALE.includes(c._first) ? MALE : FEMALE) : [...FEMALE, ...MALE])} ${c.client_type === 'company' ? pick(SURNAMES) : surname}`
    people.push({
      id: vid('client_people'),
      client_id: c.id,
      name: pname,
      relationship: rel,
      tax_id: chance(0.7) ? cpf() : null,
      email: chance(0.6) ? `${plain(pname).replace(' ', '.')}@${weighted(EMAIL_DOMAINS)}` : null,
      phone: chance(0.8) ? `(62) 9${int(8100, 9999)}-${int(1000, 9999)}` : null,
      is_contract_signer: rel !== 'child' && chance(0.6),
      display_order: 0,
      notes: rel === 'representative' ? 'Responde pelas aprovações do projeto.' : null,
      created_at: c.created_at, updated_at: c.created_at,
    })
  }
  await insertMany('client_people', people)
  console.log(`  ${clients.length} clientes (${clients.filter((c) => c.client_type === 'company').length} PJ), ${people.length} titulares/contatos`)

  /* ── 3. Negociacoes ──────────────────────────────────────────────────── */
  const STAGES = ['lead_received', 'qualified', 'proposal_sent', 'negotiating', 'closing']
  const STEP = [[1, 6], [3, 10], [4, 12], [3, 10]]
  const PROB = { lead_received: 10, qualified: 25, proposal_sent: 45, negotiating: 65, closing: 85 }
  const negotiations = []
  const history = []
  const ownerHistory = []
  const services = []
  const intakes = []
  const withNeg = clients.filter((c, i) => i < N_PRE || chance(0.76))
  for (const c of withNeg) {
    const k = KINDS[c._kind]
    const owner = weighted(COMMERCIAL)
    const entry = minDate(addDays(c._day, weighted([[0, 5], [1, 3], [2, 2], [4, 1]])), TODAY)
    const age = diffDays(entry, TODAY)
    let fate
    if (entry < START) fate = chance(0.85) ? 'won' : 'lost'
    else if (age > 45) fate = weighted([['won', 55], ['lost', 37], ['active', 8]])
    else fate = weighted([['won', 46], ['lost', 28], ['active', 26]])
    const target = fate === 'won' ? 4 : fate === 'lost' ? int(0, 4) : weighted([[0, 2], [1, 3], [2, 4], [3, 3], [4, 2]])
    let value = valueIn(k.value)
    let expected = null
    const events = []
    let d = entry
    let hour = int(8, 11)
    events.push({ day: d, stage: 0, status: 'active', value, expected })
    for (let s = 1; s <= target; s++) {
      d = toWorkday(addDays(d, int(...STEP[s - 1]) - (entry < START ? 1 : 0)))
      if (s === 1) expected = addDays(d, int(18, 60))
      if (s === 2 && chance(0.4)) value = Math.min(600000, Math.round((value * (0.9 + rand() * 0.25)) / 500) * 500)
      events.push({ day: d, stage: s, status: 'active', value, expected })
      if (s === 3 && chance(0.3)) {
        d = addDays(d, int(1, 4))
        value = Math.round((value * (0.9 + rand() * 0.06)) / 500) * 500
        if (chance(0.5)) expected = addDays(expected, int(7, 25))
        events.push({ day: d, stage: s, status: 'active', value, expected })
      }
    }
    if (fate === 'won') {
      d = toWorkday(addDays(d, int(2, 9) - (entry < START ? 1 : 0)))
      events.push({ day: d, stage: 4, status: 'won', value, expected })
    } else if (fate === 'lost') {
      d = addDays(d, int(3, 18))
      events.push({ day: d, stage: target, status: 'lost', value, expected })
    }
    const kept = events.filter((e) => e.day <= TODAY)
    // Metade das ativas esquecidas ganha um follow-up recente (previsao revista).
    {
      const tail = kept[kept.length - 1]
      if (tail.status === 'active' && tail.stage >= 1 && diffDays(tail.day, TODAY) > 25 && chance(0.55)) {
        const day = toWorkday(addDays(TODAY, -int(3, 22)))
        if (day <= TODAY && day > tail.day) kept.push({ ...tail, day, expected: addDays(day, int(10, 45)) })
      }
    }
    const last = kept[kept.length - 1]
    const status = last.status
    const stage = STAGES[last.stage]
    // Horarios crescentes e distintos dentro da negociacao.
    let prevTs = ''
    for (const e of kept) {
      let t = ts(e.day, hour, int(0, 59))
      if (prevTs && new Date(t) <= new Date(prevTs)) t = new Date(new Date(prevTs).getTime() + int(7, 90) * 60000).toISOString()
      e.ts = t
      prevTs = t
      hour = int(8, 17)
    }
    const id = vid('negotiations')
    const name = `${k.label}${c._site.condo && k.site === 'condo' ? ` ${c._site.condo}` : k.site === 'home' ? ` ${c._site.district}` : k.site === 'rural' ? ` ${c._site.city}` : ''} — ${c.client_type === 'company' ? c._first : `${c._first} ${c.name.split(' ').slice(-1)[0]}`}`
    const lossReason = status === 'lost' ? weighted([['price', 4], ['chose_competitor', 3], ['postponed', 3], ['no_response', 3], ['timeline', 1], ['other', 1]]) : null
    const LOSS_NOTES = {
      price: 'Achou o valor acima do orçamento previsto para o projeto.',
      chose_competitor: 'Fechou com outro escritório que já conhecia.',
      postponed: 'Adiou a obra para o ano que vem.',
      no_response: 'Parou de responder depois da proposta.',
      timeline: 'Precisava do projeto aprovado em prazo que não conseguimos atender.',
      other: 'Desistiu da compra do terreno.',
    }
    negotiations.push({
      id,
      name: name.slice(0, 90),
      client_id: c.id,
      commercial_owner_id: owner.id,
      estimated_value: last.value,
      close_probability: status === 'won' ? 100 : status === 'lost' ? 0 : PROB[stage],
      status,
      funnel_stage: stage,
      origin: c.lead_source === 'other' ? weighted([['other', 1], ['event', 1]]) : c.lead_source,
      referrer_name: c.referrer_name ?? null,
      funnel_entry_date: entry,
      expected_close_date: last.expected,
      closed_at: status === 'active' ? null : last.day,
      loss_reason: lossReason,
      loss_notes: lossReason && chance(0.8) ? LOSS_NOTES[lossReason] : null,
      created_at: kept[0].ts,
      updated_at: last.ts,
      _client: c,
      _owner: owner,
      _kind: c._kind,
      _events: kept,
      _closedDay: status === 'won' ? last.day : null,
    })
    let prev = null
    for (const e of kept) {
      history.push({
        id: vid('negotiation_stage_history'),
        negotiation_id: id,
        funnel_stage: STAGES[e.stage],
        status: e.status,
        estimated_value: e.value,
        expected_close_date: e.expected,
        previous_funnel_stage: prev ? STAGES[prev.stage] : null,
        previous_status: prev ? prev.status : null,
        changed_by_id: owner.id,
        changed_at: e.ts,
        is_backfill: false,
      })
      prev = e
    }
    for (const s of k.services) {
      if (s !== 'architecture' && s !== 'interiors' && chance(0.3)) continue
      services.push({ id: vid('negotiation_services'), negotiation_id: id, service_type_id: serviceId.get(s), created_at: kept[0].ts })
    }
    if (kept.length >= 3 && chance(0.1)) {
      const prevOwner = weighted(COMMERCIAL.filter(([o]) => o.id !== owner.id))
      // O cartao foi aberto por outra pessoa e passou para o dono atual.
      history.filter((h) => h.negotiation_id === id).slice(0, 2).forEach((h) => (h.changed_by_id = prevOwner.id))
      ownerHistory.push({
        id: vid('negotiation_owner_history'),
        negotiation_id: id,
        previous_owner_id: prevOwner.id,
        new_owner_id: owner.id,
        changed_by_id: helena.id,
        changed_at: ts(kept[1].day, 19, int(0, 59)),
      })
    }
    // Briefing (formulario do cliente) em parte das qualificadas.
    if (kept.length >= 2 && chance(0.5)) {
      const q = kept[1]
      const createdAt = ts(q.day, int(8, 12), int(0, 59))
      const expiresAt = new Date(new Date(createdAt).getTime() + 24 * 3600_000).toISOString()
      const submitted = chance(0.82)
      const submittedAt = submitted ? new Date(new Date(createdAt).getTime() + int(1, 20) * 3600_000).toISOString() : null
      intakes.push({
        id: vid('client_intakes'),
        negotiation_id: id,
        client_id: c.id,
        status: submitted ? 'submitted' : 'expired',
        created_at: createdAt,
        updated_at: submittedAt ?? expiresAt,
        expires_at: expiresAt,
        submitted_at: submittedAt,
        last_validation_status: submitted ? 'submitted' : 'expired',
        last_access_at: submittedAt,
        ...(submitted
          ? {
              full_name: c.name, phone: c.phone, email: c.email, city: c.address_city, state: c.address_state, country: 'Brasil',
              client_type: c.client_type, tax_id: c.tax_id ?? cpf(), birth_date: c.birth_date ?? null,
              address_zipcode: c.address_zipcode, address_street: c.address_street, address_number: c.address_number,
              address_district: c.address_district, address_complement: c.address_complement, address_city: c.address_city, address_state: c.address_state,
              site_zipcode: c._site.zipcode, site_street: c._site.street, site_number: c._site.number, site_district: c._site.district,
              site_complement: c._site.complement, site_city: c._site.city, site_state: c._site.state,
              filled_by_relationship: c.client_type === 'company' ? 'representative' : chance(0.8) ? 'client' : 'spouse',
              filled_by_name: c.client_type === 'company' ? `${pick([...FEMALE, ...MALE])} ${pick(SURNAMES)}` : null,
            }
          : {}),
      })
    }
  }
  // Dois briefings ainda abertos, enviados hoje: o link vale 24h a partir de agora.
  for (const n of negotiations.filter((x) => x.status === 'active' && ['lead_received', 'qualified'].includes(x.funnel_stage)).slice(-2)) {
    const createdAt = new Date(Date.now() - int(1, 5) * 3600_000).toISOString()
    intakes.push({
      id: vid('client_intakes'), negotiation_id: n.id, client_id: n.client_id, status: 'active',
      created_at: createdAt, updated_at: createdAt,
      expires_at: new Date(new Date(createdAt).getTime() + 24 * 3600_000).toISOString(),
    })
  }

  const negRows = negotiations.map(({ _client, _owner, _kind, _events, _closedDay, ...r }) => r)
  await insertMany('negotiations', negRows)
  // O gatilho gravou uma linha "agora" por negociacao; a historia real substitui.
  {
    const { error } = await db
      .from('negotiation_stage_history')
      .delete()
      .eq('tenant_id', TENANT)
      .gte('negotiation_id', ID_MIN)
      .lte('negotiation_id', ID_MAX)
    if (error) fail(`limpar historico do gatilho: ${error.message}`)
  }
  await insertMany('negotiation_stage_history', history)
  await insertMany('negotiation_services', services)
  await insertMany('negotiation_owner_history', ownerHistory)
  await insertMany('client_intakes', intakes)
  const cnt = (f) => negotiations.filter(f).length
  console.log(
    `  ${negotiations.length} negociações: ${cnt((n) => n.status === 'won')} ganhas, ${cnt((n) => n.status === 'lost')} perdidas, ` +
      `${cnt((n) => n.status === 'active')} ativas (${history.length} eventos de etapa, ${intakes.length} briefings)`,
  )

  /* ── 4. Contratos e parcelas ─────────────────────────────────────────── */
  const won = negotiations.filter((n) => n.status === 'won').sort((a, b) => (a._closedDay < b._closedDay ? -1 : 1))
  let seq = 21
  const nextNumber = () => {
    let n
    do n = `FC-2026-${String(seq++).padStart(3, '0')}`
    while (usedNumbers.has(n))
    return n
  }
  const contracts = []
  const receivables = []
  const payProfile = new Map()
  const terminatedIdx = won.findIndex((n) => n._closedDay >= '2026-10-01' && n._closedDay <= '2026-10-20')
  const completedIdx = won.findIndex((n, i) => i !== terminatedIdx && n._closedDay <= '2026-10-05' && n.estimated_value <= 90000)
  for (let i = 0; i < won.length; i++) {
    const n = won[i]
    const c = n._client
    const k = KINDS[n._kind]
    let signature = minDate(toWorkday(addDays(n._closedDay, int(0, 6))), TODAY)
    if (signature < START) signature = START
    const unsigned = diffDays(n._closedDay, TODAY) <= 4 && chance(0.6)
    let status = unsigned ? 'negotiating' : diffDays(signature, TODAY) <= 10 ? 'approved' : 'in_progress'
    if (i === terminatedIdx) status = 'terminated'
    if (i === completedIdx) status = 'completed'
    const total = Math.round(n.estimated_value * (chance(0.5) ? 1 : 0.95 + rand() * 0.05) / 100) * 100
    const billing = status === 'completed' ? 'upfront' : weighted([['monthly_installments', 60], ['by_phase', 30], ['upfront', total <= 120000 ? 12 : 0], ['percent_of_construction', 4]])
    const count = billing === 'upfront' ? (chance(0.5) ? 1 : 2) : billing === 'by_phase' ? int(5, 8) : int(6, 12)
    const freq = count === 1 ? 'single' : weighted([['monthly', 9], ['biweekly', 1]])
    const firstDue = toWorkday(addDays(signature, int(0, 10)))
    const startDate = toWorkday(addDays(signature, int(0, 7)))
    const type = k.type()
    const isArch = k.path === 'arch'
    const contract = {
      id: vid('contracts'),
      contract_number: nextNumber(),
      contract_type: type,
      total_value: total,
      client_id: c.id,
      negotiation_id: n.id,
      project_name: n.name.split(' — ')[0] + ' — ' + n.name.split(' — ')[1],
      billing_type: billing,
      status,
      signature_date: unsigned ? null : signature,
      start_date: unsigned ? null : startDate,
      notes: chance(0.3) ? pick(['Entrada paga no ato da assinatura.', 'Cliente pediu boleto para todas as parcelas.', 'Aditivo de interiores previsto para a etapa de executivo.', 'Prazo de aprovação no condomínio fora do cronograma do escritório.']) : null,
      installment_count: unsigned ? null : count,
      first_due_date: unsigned ? null : firstDue,
      installment_frequency: unsigned ? null : freq,
      installments_generated: !unsigned,
      layout_study_days: int(12, 25),
      renderings_days: int(15, 30),
      legal_permit_days: isArch ? int(30, 60) : null,
      construction_docs_days: int(35, 60),
      engineering_docs_days: type === 'architecture_engineering' || type === 'full' ? int(25, 45) : null,
      client_legal_name: c.name,
      client_tax_id: c.tax_id ?? null,
      client_birth_date: c.birth_date ?? null,
      client_email: c.email ?? null,
      client_address_zipcode: c.address_zipcode, client_address_street: c.address_street, client_address_number: c.address_number,
      client_address_complement: c.address_complement, client_address_city: c.address_city, client_address_state: c.address_state,
      site_zipcode: c._site.zipcode, site_street: c._site.street, site_number: c._site.number, site_complement: c._site.complement,
      site_city: c._site.city, site_state: c._site.state,
      origin: n.origin,
      referrer_name: n.referrer_name,
      created_at: ts(unsigned ? n._closedDay : signature, int(9, 17)),
      updated_at: ts(unsigned ? n._closedDay : signature, 18),
      _neg: n,
      _start: startDate,
      _kind: n._kind,
    }
    contracts.push(contract)
    if (unsigned) continue

    // Perfil de pagamento do cliente: a maioria paga em dia.
    const profile = weighted([['good', 68], ['late', 22], ['bad', 10]])
    payProfile.set(c.id, profile)
    const base = Math.floor((total / count) * 100) / 100
    const firstValue = Math.round((total - base * (count - 1)) * 100) / 100
    // Quem deixou uma parcela vencer nao paga a seguinte antes dela.
    let stopped = false
    for (let p = 1; p <= count; p++) {
      const due = toWorkday(
        freq === 'biweekly' ? addDays(firstDue, (p - 1) * 14) : freq === 'single' ? firstDue : addMonths(firstDue, p - 1),
      )
      let rStatus = 'forecast'
      let payDay = null
      if (status === 'completed') {
        rStatus = 'paid'
        payDay = maxDate(minDate(addDays(due, int(-2, 1)), TODAY), signature)
      } else if (status === 'terminated' && p > 2) {
        rStatus = 'renegotiated'
      } else if (due <= TODAY && stopped) {
        rStatus = 'forecast'
      } else if (due <= TODAY) {
        const r = rand()
        const onTime = profile === 'good' ? 0.9 : profile === 'late' ? 0.45 : 0.3
        const lateP = profile === 'good' ? 0.07 : profile === 'late' ? 0.45 : 0.25
        if (r < onTime) {
          rStatus = 'paid'
          payDay = maxDate(addDays(due, int(-3, 0)), signature)
        } else if (r < onTime + lateP) {
          const late = addDays(due, int(3, 28))
          if (late <= TODAY) {
            rStatus = 'paid'
            payDay = late
          }
        } else if (p === count && chance(0.2)) rStatus = 'renegotiated'
        if (rStatus === 'forecast') stopped = true
      } else if (diffDays(TODAY, due) <= 8 && chance(0.25)) {
        // Adiantou a parcela que vence nos proximos dias.
        rStatus = 'paid'
        payDay = maxDate(addDays(TODAY, -int(0, 3)), signature)
      }
      receivables.push({
        id: vid('accounts_receivable'),
        description: count === 1 ? `Parcela única - ${contract.contract_number}` : `Parcela ${p}/${count} - ${contract.contract_number}`,
        value: p === 1 ? firstValue : base,
        due_date: due,
        client_id: c.id,
        contract_id: contract.id,
        installment_number: p,
        installment_total: count,
        issue_date: signature,
        status: rStatus,
        payment_date: payDay,
        payment_method: rStatus === 'paid' || chance(0.5) ? weighted([['pix', 50], ['boleto', 30], ['ted', 14], ['card', 6]]) : null,
        created_at: contract.created_at,
        updated_at: payDay ? ts(payDay, int(9, 18)) : contract.created_at,
        _contract: contract,
      })
    }
  }
  // Recebiveis avulsos: consultorias e visitas tecnicas de quem nao fechou contrato.
  const noContract = clients.filter((c) => !contracts.some((ct) => ct.client_id === c.id))
  const consultDays = [...Array.from({ length: 4 }, () => addDays(START, int(0, 15))), ...Array.from({ length: 9 }, () => growingDay(START, addDays(TODAY, 40)))]
  const consultClients = shuffle(noContract)
  for (const day of consultDays) {
    const c = consultClients.pop()
    const due = toWorkday(day)
    const paid = due <= TODAY && chance(0.85)
    receivables.push({
      id: vid('accounts_receivable'),
      description: pick(['Consultoria de viabilidade do terreno', 'Visita técnica e parecer', 'Consultoria de interiores — 2 encontros', 'Estudo de massa para compra de terreno', 'Mentoria de reforma']) + ` — ${c.name.split(' ')[0]}`,
      value: pick([1800, 2500, 3200, 3800, 4500, 6000, 8500]),
      due_date: due,
      client_id: c.id,
      issue_date: addDays(due, -int(3, 12)),
      status: paid ? 'paid' : 'forecast',
      payment_date: paid ? minDate(addDays(due, int(0, 4)), TODAY) : null,
      payment_method: paid ? pick(['pix', 'pix', 'ted']) : null,
      created_at: ts(addDays(due, -int(3, 12))),
      updated_at: ts(paid ? minDate(addDays(due, int(0, 4)), TODAY) : addDays(due, -3)),
    })
  }

  /* ── 5. Projetos ─────────────────────────────────────────────────────── */
  const projects = []
  const purposes = []
  const landTypes = []
  const rooms = []
  const tasks = []
  const checklist = []
  const diary = []
  const visits = []
  const issues = []
  const suspendedIdx = contracts.findIndex((ct) => ct.status === 'in_progress' && ct.signature_date < '2026-10-20' && ct._kind !== 'apt_reform')
  let splitLeft = 2
  for (let ci = 0; ci < contracts.length; ci++) {
    const ct = contracts[ci]
    const n = ct._neg
    const c = n._client
    const k = KINDS[ct._kind]
    const split = splitLeft > 0 && ['full', 'architecture_interiors'].includes(ct.contract_type) && k.path === 'arch' && ct.status === 'in_progress' && chance(0.5)
    if (split) splitLeft--
    const parts = split ? [['Arquitetura', 'arch'], ['Interiores', 'int']] : [[null, k.path]]
    for (const [suffix, pathKind] of parts) {
      const pid = vid('projects')
      let path = pathKind === 'arch' ? [...ARCH_PATH] : [...INT_PATH]
      if (pathKind === 'arch' && k.site !== 'condo') path = path.filter((p) => p !== 'hoa_approval')
      if (pathKind === 'arch' && !['architecture_engineering', 'full'].includes(ct.contract_type)) path = path.filter((p) => p !== 'engineering_docs')
      const opResp = pick(OPS.filter((o) => availableAt(o, ct._start ?? TODAY)))
      const team2 = [opResp, pick(ARCHS.filter((a) => a.id !== opResp.id)), pick(INTERNS)]
      const site = c._site
      const geo = site.city ? coords(site.city, k.site === 'rural' ? 0.08 : undefined) : null
      const speed = 0.75 + rand() * 0.7
      // Caminhada pelas etapas a partir do inicio.
      const steps = []
      let phase = 'not_started'
      let cursor = ct._start ?? TODAY
      const finishedProject = ct.status === 'completed'
      if (ct.status === 'negotiating') {
        steps.push({ phase: 'not_started', start: ct.created_at.slice(0, 10), planned: 7, end: null })
      } else if (finishedProject) {
        // Consultoria pequena: tres etapas curtas e entregue.
        path = ['not_started', 'briefing', 'layout', 'renderings']
        for (const p of path) {
          const dur = Math.max(2, Math.round(PHASE_DAYS[p] * 0.6))
          steps.push({ phase: p, start: cursor, planned: dur, end: addDays(cursor, dur) })
          cursor = addDays(cursor, dur)
        }
        phase = 'finished'
      } else {
        for (const p of path) {
          const planned = PHASE_DAYS[p]
          const actual = Math.max(2, Math.round(planned * speed * (0.8 + rand() * 0.4)))
          if (p === 'under_construction' || addDays(cursor, actual) > TODAY) {
            steps.push({ phase: p, start: cursor, planned, end: null })
            phase = p
            break
          }
          steps.push({ phase: p, start: cursor, planned, end: addDays(cursor, actual) })
          cursor = addDays(cursor, actual)
        }
      }
      if (ct.status === 'negotiating') phase = 'not_started'
      const suspended = ci === suspendedIdx && !suffix
      const pStatus = ct.status === 'negotiating' ? 'prospecting' : finishedProject ? 'completed' : suspended || ct.status === 'terminated' ? 'suspended' : PROJECT_STATUS_BY_PHASE(phase)
      const lastTouch = steps[steps.length - 1].start
      const pname = suffix ? `${ct.project_name} (${suffix})` : ct.project_name
      const project = {
        id: pid,
        name: pname,
        project_type: ct.contract_type,
        client_id: c.id,
        contract_id: ct.id,
        location: site.condo ?? site.district ?? null,
        city: site.city,
        state: site.state,
        site_address_text: [site.street, site.number, site.district, `${site.city} – ${site.state}`].filter(Boolean).join(', '),
        commercial_responsible_id: n._owner.id,
        operational_responsible_id: opResp.id,
        start_date: ct._start,
        status: pStatus,
        current_phase: phase,
        layout_study_days: ct.layout_study_days,
        renderings_days: ct.renderings_days,
        legal_permit_days: ct.legal_permit_days,
        construction_docs_days: ct.construction_docs_days,
        engineering_docs_days: ct.engineering_docs_days,
        total_value: suffix ? Math.round(ct.total_value * (suffix === 'Arquitetura' ? 0.65 : 0.35)) : ct.total_value,
        visible_in_list: true,
        notes: suspended ? 'Cliente pediu para pausar: aguardando liberação do financiamento.' : ct.status === 'terminated' ? 'Contrato rescindido a pedido do cliente.' : null,
        land_area_m2: k.area ? int(...k.area) : null,
        project_area_m2: int(...k.built),
        subdivision_name: site.condo,
        subdivision_block: site.block,
        subdivision_lot: site.lot,
        site_lat: geo?.lat ?? null,
        site_lng: geo?.lng ?? null,
        site_geocode_status: geo ? 'ok' : 'pending',
        site_geocode_updated_at: geo ? ct.created_at : null,
        created_at: ct.created_at,
        updated_at: ts(minDate(addDays(lastTouch, int(0, 3)), TODAY)),
        _contract: ct,
        _client: c,
        _team: team2,
        _phase: phase,
        _steps: steps,
        _kind: ct._kind,
        _geo: geo,
        _site: site,
      }
      projects.push(project)
      purposes.push({ id: vid('project_purposes'), project_id: pid, purpose: k.purpose, created_at: ct.created_at })
      if (k.land) landTypes.push({ id: vid('project_land_types'), project_id: pid, land_type: k.land, created_at: ct.created_at })

      // Ambientes, para as etapas que os mostram.
      const roomNames = (k.site === 'commercial' ? shuffle(COMMERCIAL_ROOMS) : shuffle(ROOMS)).slice(0, int(4, 6))
      const projectRooms = roomNames.map((name, i) => ({ id: vid('project_rooms'), project_id: pid, name, display_order: i + 1, created_at: ct.created_at, updated_at: ct.created_at }))
      rooms.push(...projectRooms)

      // Tarefas: uma concluida por etapa vencida, uma ativa na etapa atual.
      let prevTask = null
      let prevPhase = null
      for (const step of steps) {
        const [title, ttype, hours] = PHASE_TASK[step.phase]
        const tid = vid('tasks')
        const done = step.end !== null
        const resp = step.phase === 'briefing' || step.phase === 'hoa_approval' ? opResp : pick(team2.filter((x) => availableAt(x, step.start)))
        const due = addDays(step.start, Math.round(step.planned * (pathKind === 'int' ? 0.9 : 1)))
        const daysIn = diffDays(step.start, TODAY)
        let tStatus = done ? 'completed' : daysIn >= 2 ? 'in_progress' : 'not_started'
        if (!done && (suspended || ct.status === 'terminated')) tStatus = 'in_progress'
        const tag = !done && !finishedProject
          ? ct.status === 'negotiating' ? 'awaiting_client'
            : step.phase === 'hoa_approval' ? (chance(0.6) ? 'awaiting_client' : null)
            : weighted([[null, 66], ['awaiting_client', 18], ['in_review', 16]])
          : null
        const touched = done
          ? ts(step.end, int(9, 18))
          : ts(maxDate(step.start, addDays(TODAY, -weighted([[0, 2], [int(1, 3), 4], [int(4, 10), 3], [int(11, 25), 1]]))), int(8, 18))
        const task = {
          id: tid,
          title: step.phase === 'not_started' && ct.status === 'negotiating' ? 'Aguardando assinatura do contrato' : title,
          project_id: pid,
          phase: step.phase,
          responsible_id: resp.id,
          priority: weighted([['medium', 5], ['high', 3], ['low', 1]]),
          status: tStatus,
          start_date: step.start,
          due_date: ct.status === 'negotiating' ? null : maxDate(due, step.start),
          completion_date: done ? step.end : null,
          estimated_hours: hours,
          spent_hours: done ? Math.round(hours * (0.8 + rand() * 0.5)) : tStatus === 'in_progress' ? Math.round(hours * Math.min(0.9, (daysIn / step.planned) * 0.7)) : 0,
          description: step.phase === 'construction_docs' ? 'Pranchas de detalhamento, paginações e memorial. Conferir com o complementar antes de emitir.' : null,
          task_type: ttype,
          operational_tag: tag,
          created_at: ts(step.start, int(8, 11)),
          updated_at: touched,
          _done: done,
          _step: step,
        }
        tasks.push(task)

        // Objetivos (checklist) da etapa.
        const template = objectivesByPhase.get(step.phase) ?? []
        const roomItems = colByKey.get(step.phase)?.shows_project_rooms ? projectRooms : []
        const mode = done ? (chance(0.5) ? 'all' : 'none') : finishedProject ? 'none' : weighted([['blocked', 30], ['all', 25], ['none', 45]])
        if (mode !== 'none' && template.length + roomItems.length > 0) {
          const items = [
            ...template.map((o) => ({ title: o.title, section: o.section, is_required: o.is_required, room_id: null })),
            ...roomItems.map((r) => ({ title: r.name, section: 'Ambientes', is_required: true, room_id: r.id })),
          ]
          const doneCount = mode === 'all' ? items.length : Math.min(items.length - 1, int(0, Math.max(0, items.length - 1)))
          items.forEach((it, idx) => {
            const isDone = idx < doneCount
            const when = isDone ? (done ? step.end : minDate(task.updated_at.slice(0, 10), addDays(step.start, int(0, Math.max(0, daysIn))))) : null
            checklist.push({
              id: vid('task_checklist_items'),
              task_id: tid,
              title: it.title,
              phase: step.phase,
              section: it.section,
              room_id: it.room_id,
              is_required: it.is_required,
              is_completed: isDone,
              completed_at: isDone ? ts(when, int(9, 18)) : null,
              display_order: idx + 1,
              created_at: task.created_at,
              updated_at: isDone ? ts(when, int(9, 18)) : task.created_at,
            })
          })
        }

        // Diario: mudanca de etapa e tag.
        if (prevPhase) {
          diary.push({
            id: vid('project_diary_entries'),
            project_id: pid,
            entry_type: 'system',
            title: `Projeto movido de ${phaseLabel(prevPhase)} → ${phaseLabel(step.phase)}`,
            description: `Tarefa "${task.title}" movida. Etapa anterior: ${phaseLabel(prevPhase)}. Nova etapa: ${phaseLabel(step.phase)}.`,
            occurrence_date: step.start,
            occurrence_time: `${String(int(8, 18)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00`,
            status: 'completed',
            visibility: 'internal',
            is_automatic: true,
            event_key: `fase:${pid}:${tid}:${prevPhase}->${step.phase}`,
            system_event: 'phase_change',
            from_phase: prevPhase,
            to_phase: step.phase,
            created_at: ts(step.start, 18, int(0, 59)),
            updated_at: ts(step.start, 18, int(0, 59)),
          })
        }
        if (tag) {
          const day = minDate(TODAY, addDays(step.start, int(0, Math.max(0, daysIn))))
          diary.push({
            id: vid('project_diary_entries'),
            project_id: pid,
            entry_type: 'system',
            title: `Marcado como ${tagLabel(tag)}`,
            description: `Tarefa "${task.title}" marcada com a tag "${tagLabel(tag)}".`,
            occurrence_date: day,
            occurrence_time: `${String(int(8, 18)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}:00`,
            status: 'completed',
            visibility: 'internal',
            is_automatic: true,
            event_key: `tag-on:${pid}:${tid}:${tag}`,
            system_event: 'tag_on',
            operational_tag: tag,
            created_at: ts(day, 19, int(0, 59)),
            updated_at: ts(day, 19, int(0, 59)),
          })
        }
        prevTask = task
        prevPhase = step.phase
      }
      // Reuniao de apresentacao em parte dos projetos ativos.
      const cur = steps[steps.length - 1]
      if (!finishedProject && ct.status === 'in_progress' && !suspended && ['layout', 'renderings', 'construction_docs', 'preliminary_study'].includes(cur.phase) && chance(0.4)) {
        const s = maxDate(cur.start, addDays(TODAY, -int(0, 6)))
        tasks.push({
          id: vid('tasks'), title: 'Apresentação ao cliente', project_id: pid, phase: cur.phase, responsible_id: opResp.id,
          priority: 'high', status: 'not_started', start_date: s, due_date: addDays(s, int(2, 9)), estimated_hours: 3, spent_hours: 0,
          task_type: 'meeting', created_at: ts(s, 9), updated_at: ts(s, 9), _done: false,
        })
      }
      if (finishedProject) {
        diary.push({
          id: vid('project_diary_entries'), project_id: pid, entry_type: 'delivery', title: 'Entrega final do projeto',
          description: 'Pranchas e apresentação final enviadas ao cliente. Projeto encerrado.',
          occurrence_date: steps[steps.length - 1].end, status: 'completed', visibility: 'client', is_automatic: false,
          responsible_id: opResp.id, created_by_id: opResp.id,
          created_at: ts(steps[steps.length - 1].end, 17), updated_at: ts(steps[steps.length - 1].end, 17),
        })
      }

      // Diario manual.
      const MANUAL = [
        ['meeting', 'Reunião de alinhamento com o cliente', 'Repassado o programa de necessidades. Cliente quer priorizar a área social integrada.'],
        ['decision', 'Cliente aprovou o estudo de layout', 'Aprovado com ajuste na posição da ilha da cozinha.'],
        ['client_request', 'Cliente pediu mais uma suíte', 'Avaliar impacto na área construída e no valor do contrato.'],
        ['approval', 'Perspectivas aprovadas', 'Aprovação por WhatsApp, com pedido de troca do revestimento da fachada.'],
        ['project_change', 'Troca do forro da sala para gesso tabicado', 'Ajustar paginação e pontos de iluminação.'],
        ['correction', 'Correção de cotas na planta de layout', 'Medida da parede da cozinha divergia do levantamento.'],
        ['note', 'Topografia recebida', 'Arquivo do topógrafo anexado na pasta do projeto. Desnível de 1,8 m no fundo do lote.'],
        ['meeting', 'Reunião com engenheiro estrutural', 'Definido vão máximo da varanda sem pilar intermediário.'],
        ['delivery', 'Envio das pranchas para aprovação', 'Pranchas enviadas por e-mail ao cliente e ao condomínio.'],
        ['client_request', 'Cliente pediu orçamento de marcenaria', 'Encaminhar para dois marceneiros parceiros.'],
      ]
      const lifeStart = ct._start ?? ct.created_at.slice(0, 10)
      const life = Math.max(0, diffDays(lifeStart, minDate(TODAY, finishedProject ? steps[steps.length - 1].end : TODAY)))
      const nManual = ct.status === 'negotiating' ? 0 : Math.min(5, 1 + Math.floor(life / 18) + int(0, 1))
      for (const [etype, title, desc] of shuffle(MANUAL).slice(0, nManual)) {
        const day = toWorkday(addDays(lifeStart, int(0, life)))
        if (day > TODAY) continue
        const who = pick(team2)
        diary.push({
          id: vid('project_diary_entries'), project_id: pid, entry_type: etype, title, description: desc,
          occurrence_date: day,
          occurrence_time: etype === 'meeting' ? `${String(int(9, 17)).padStart(2, '0')}:00:00` : null,
          status: etype === 'client_request' && diffDays(day, TODAY) < 20 ? 'in_progress' : 'completed',
          visibility: ['approval', 'decision', 'delivery'].includes(etype) ? 'client' : 'internal',
          is_automatic: false,
          responsible_id: who.id, created_by_id: who.id,
          created_at: ts(day, int(9, 18)), updated_at: ts(day, int(9, 18)),
        })
      }

      // Visitas de obra e pendencias nos projetos mais adiantados.
      if (['construction_docs', 'engineering_docs', 'under_construction'].includes(phase) && !suspended) {
        const nVisits = phase === 'under_construction' ? int(2, 3) : int(1, 2)
        for (let v = 0; v < nVisits; v++) {
          const day = toWorkday(addDays(TODAY, -int(2, 40)))
          const hasIssue = chance(phase === 'under_construction' ? 0.6 : 0.35)
          const visitId = vid('project_site_visits')
          visits.push({
            id: visitId, project_id: pid, visit_date: day,
            visit_type: pick(['follow_up', 'inspection', 'measurement', 'verification']),
            visit_time: `${String(int(8, 16)).padStart(2, '0')}:30:00`,
            responsible_id: opResp.id,
            summary: pick(['Obra no prazo, alvenaria do térreo concluída.', 'Conferência de medidas para a marcenaria.', 'Verificação dos pontos elétricos antes do reboco.', 'Visita com o cliente para escolha de revestimentos.']),
            status: hasIssue ? 'with_issues' : 'no_issues',
            created_by_id: opResp.id,
            created_at: ts(day, 17), updated_at: ts(day, 17),
          })
          if (hasIssue) {
            const resolved = chance(0.4)
            issues.push({
              id: vid('project_issues'), project_id: pid,
              description: pick(['Ponto de água da cozinha fora da posição do projeto', 'Vão da janela da suíte 5 cm menor que o especificado', 'Caimento do piso da varanda invertido', 'Eletroduto passando onde vai o nicho do banheiro']),
              category: pick(['plumbing', 'frames', 'finishing', 'electrical']),
              identified_date: day, visit_id: visitId, responsible_id: opResp.id,
              due_date: addDays(day, int(5, 15)),
              status: resolved ? 'resolved' : weighted([['open', 2], ['in_progress', 1]]),
              resolved_at: resolved ? ts(minDate(TODAY, addDays(day, int(2, 10))), 16) : null,
              resolved_by_id: resolved ? opResp.id : null,
              created_at: ts(day, 18), updated_at: ts(day, 18),
            })
          }
        }
      }
    }
  }
  // Parcelas apontam para o projeto do contrato (o primeiro, quando ha dois).
  for (const r of receivables) {
    if (!r._contract) continue
    const p = projects.find((x) => x.contract_id === r._contract.id)
    if (p) r.project_id = p.id
  }

  await insertMany('contracts', contracts.map(({ _neg, _start, _kind, ...r }) => r))
  await insertMany('projects', projects.map(({ _contract, _client, _team, _phase, _steps, _kind, _geo, _site, ...r }) => r))
  await insertMany('accounts_receivable', receivables.map(({ _contract, ...r }) => r))
  console.log(`  ${contracts.length} contratos, ${receivables.length} recebíveis`)
  await insertMany('project_purposes', purposes)
  await insertMany('project_land_types', landTypes)
  await insertMany('project_rooms', rooms)
  await insertMany('tasks', tasks.map(({ _done, _step, ...r }) => r))
  await insertMany('task_checklist_items', checklist)
  // Avisos do sino criados pela atribuicao em massa: o seed nao "atribuiu" nada
  // a ninguem hoje; manter centenas de avisos de "agora" no sino seria ruido.
  {
    const { error } = await db.from('notifications').delete().eq('tenant_id', TENANT).gte('task_id', ID_MIN).lte('task_id', ID_MAX)
    if (error) fail(`limpar avisos: ${error.message}`)
  }
  // Historico da tarefa: os gatilhos carimbam "agora"; vale a data da tarefa.
  for (const t of tasks) {
    const { error } = await db.from('task_events').update({ created_at: t.created_at }).eq('tenant_id', TENANT).eq('task_id', t.id)
    if (error) fail(`datar historico da tarefa: ${error.message}`)
  }
  await insertMany('project_diary_entries', diary)
  await insertMany('project_site_visits', visits)
  await insertMany('project_issues', issues)
  for (const i of issues) {
    const { error } = await db.from('project_issue_events').update({ occurred_at: i.created_at, created_at: i.created_at }).eq('tenant_id', TENANT).eq('issue_id', i.id)
    if (error) fail(`datar eventos de pendencia: ${error.message}`)
  }
  console.log(
    `  ${projects.length} projetos, ${tasks.length} tarefas, ${checklist.length} objetivos, ${rooms.length} ambientes, ` +
      `${diary.length} entradas de diário, ${visits.length} visitas, ${issues.length} pendências`,
  )

  /* ── 6. Atividades da equipe ─────────────────────────────────────────── */
  const ACT = {
    coordinator: ['Revisar pranchas do executivo', 'Reunião de acompanhamento com a equipe', 'Conferir cronograma de entregas', 'Compatibilizar estrutural e arquitetura', 'Validar memorial descritivo', 'Apresentar estudo ao cliente', 'Visita técnica à obra'],
    architect: ['Detalhar esquadrias', 'Modelagem 3D da fachada', 'Atualizar planta de layout', 'Paginação de piso', 'Detalhamento de marcenaria', 'Projeto de iluminação', 'Ajustar cortes e fachadas', 'Preparar pranchas do projeto legal', 'Emitir RRT', 'Quantitativo de revestimentos', 'Detalhar banheiros'],
    intern: ['Levantamento fotográfico', 'Redesenhar levantamento em CAD', 'Montar prancha de apresentação', 'Pesquisa de referências', 'Organizar arquivos do projeto', 'Renderizar vistas internas', 'Atualizar lista de acabamentos'],
    finance: ['Conciliar extrato bancário', 'Emitir boletos das parcelas', 'Cobrar parcelas em atraso', 'Fechar folha de pagamento', 'Enviar documentos à contabilidade'],
    admin_staff: ['Preparar contrato para assinatura', 'Agendar reunião de briefing', 'Protocolar projeto na prefeitura', 'Atualizar cadastro de clientes', 'Solicitar certidões do imóvel'],
    director: ['Reunião comercial com cliente', 'Revisar proposta comercial', 'Aprovar orçamento de terceirizados', 'Reunião de diretoria'],
  }
  const GENERIC = ['Organizar biblioteca de blocos', 'Atualizar templates de prancha', 'Treinamento interno de Revit', 'Revisar padrão de detalhamento']
  const ACT_PEOPLE = [...COORDS, ...ARCHS, ...INTERNS, juliana, marcos, helena]
  const activities = []
  const weeks = Math.ceil(diffDays(START, TODAY) / 7) + 2
  for (let w = 0; w < weeks; w++) {
    const monday = addDays('2026-09-14', w * 7)
    const progress = Math.min(1, w / (weeks - 2))
    for (const person of ACT_PEOPLE) {
      const role = person.role
      const base = role === 'director' ? 0.6 : ['finance', 'admin_staff'].includes(role) ? 1.2 : 1.1 + progress * 1.3
      let nAct = Math.floor(base) + (chance(base - Math.floor(base)) ? 1 : 0)
      if (monday > TODAY) nAct = chance(0.5) ? 1 : 0
      for (let a = 0; a < nAct; a++) {
        const start = addDays(monday, int(0, 4))
        if (!availableAt(person, start)) continue
        if (start > addDays(TODAY, 14)) continue
        const end = addDays(start, weighted([[0, 2], [1, 3], [2, 3], [3, 2], [4, 1], [6, 1]]))
        const live = projects.filter((p) => p.start_date && p.start_date <= start && p.status !== 'completed' && p.status !== 'prospecting')
        const proj = ['finance', 'director'].includes(role) && chance(0.6) ? null : live.length ? pick(live) : null
        const base2 = pick(ACT[role] ?? ACT.architect)
        const desc = proj ? `${base2} — ${proj.name.split(' — ')[0]}` : live.length || ['finance', 'admin_staff', 'director'].includes(role) ? base2 : pick(GENERIC)
        let status = 'not_started'
        let startedAt = null
        let completedAt = null
        if (end < TODAY) {
          // Atraso de verdade e recente: o que venceu ha mais de 3 semanas ja foi fechado.
          const r = diffDays(end, TODAY) > 21 ? rand() * 0.86 : rand()
          if (r < 0.87) {
            status = 'completed'
            const doneDay = r < 0.74 ? addDays(start, int(0, diffDays(start, end))) : minDate(TODAY, addDays(end, int(1, 6)))
            startedAt = ts(start, int(8, 10))
            completedAt = ts(doneDay, int(11, 18))
          } else if (r < 0.92) {
            status = 'in_progress'
            startedAt = ts(start, int(8, 11))
          }
        } else if (start <= TODAY) {
          status = weighted([['in_progress', 6], ['not_started', 3], ['completed', 1]])
          if (status !== 'not_started') startedAt = ts(start, int(8, 10))
          if (status === 'completed') completedAt = ts(minDate(TODAY, addDays(start, int(0, 1))), int(14, 18))
        }
        if (completedAt && startedAt > completedAt) startedAt = completedAt
        const coord = person.coordinator_id ? team.all.find((x) => x.id === person.coordinator_id) : person.role === 'coordinator' ? helena : rafael
        activities.push({
          id: vid('activities'),
          description: desc,
          collaborator_id: person.id,
          start_date: start,
          end_date: end,
          coordinator_id: coord?.id ?? rafael.id,
          project_id: proj?.id ?? null,
          client_id: proj?.client_id ?? null,
          status,
          priority: weighted([['medium', 6], ['high', 3], ['low', 2], ['urgent', 1]]),
          started_at: startedAt,
          completed_at: completedAt,
          started_by: startedAt ? person.id : null,
          completed_by: completedAt ? person.id : null,
          notes: chance(0.12) ? pick(['Cliente cobrou por WhatsApp.', 'Depende do retorno do estrutural.', 'Conferir com o coordenador antes de enviar.', 'Prioridade da semana.']) : null,
          created_at: ts(addDays(start, -int(0, 4)), int(8, 10)),
          updated_at: completedAt ?? startedAt ?? ts(addDays(start, -int(0, 3)), int(8, 10)),
        })
      }
    }
  }
  // Fila de "Minhas Atividades": abertas em ordem de prazo, depois das que ja existem.
  const byPerson = new Map()
  for (const a of activities.filter((x) => x.status !== 'completed').sort((x, y) => (x.end_date < y.end_date ? -1 : 1))) {
    const next = (byPerson.get(a.collaborator_id) ?? maxOrder.get(a.collaborator_id) ?? 0) + 1
    byPerson.set(a.collaborator_id, next)
    a.execution_order = next
  }
  await insertMany('activities', activities)
  console.log(`  ${activities.length} atividades (${activities.filter((a) => a.status === 'completed').length} concluídas)`)

  /* ── 7. Contas a pagar ───────────────────────────────────────────────── */
  const payables = []
  const RECURRING = [
    ['Imobiliária Lobo & Arantes', 'Aluguel da sala comercial', 'office', 8900, 5, 'boleto'],
    ['Condomínio Edifício Office Park', 'Condomínio da sala', 'office', 1180, 10, 'boleto'],
    ['Equipe FC', 'Folha de pagamento', 'payroll', 71500, 5, 'ted'],
    ['Receita Federal', 'DAS — Simples Nacional', 'taxes', 9800, 20, 'direct_debit'],
    ['Contabilidade Prisma', 'Honorários contábeis', 'office', 1450, 25, 'pix'],
    ['Google', 'Google Workspace (12 contas)', 'software', 504, 8, 'card'],
    ['Trimble', 'SketchUp Studio (4 licenças)', 'software', 1290, 12, 'card'],
    ['Chaos', 'Enscape (3 licenças)', 'software', 960, 12, 'card'],
    ['Vivo Empresas', 'Internet fibra 1 Gb', 'office', 389, 15, 'direct_debit'],
    ['Equatorial Goiás', 'Energia elétrica da sala', 'office', 1150, 18, 'boleto'],
    ['Meta Platforms', 'Anúncios Instagram', 'marketing', 2500, 3, 'card'],
  ]
  for (const [supplier, desc, cat, value, day, method] of RECURRING) {
    const startDue = `2026-09-${String(day).padStart(2, '0')}`
    const parentId = vid('accounts_payable')
    const occurrences = 12
    for (let m = 0; m < occurrences; m++) {
      const due = toWorkday(addMonths(startDue, m))
      // Valor de consumo varia um pouco de mes a mes.
      const v = ['Energia elétrica da sala', 'DAS — Simples Nacional', 'Anúncios Instagram'].includes(desc)
        ? Math.round(value * (0.82 + rand() * 0.4) * 100) / 100
        : value
      let st = 'forecast'
      let payDay = null
      if (due <= TODAY) {
        const r = cat === 'payroll' || cat === 'taxes' ? 0 : rand()
        if (r < 0.9) {
          st = 'paid'
          payDay = method === 'direct_debit' || method === 'card' ? due : addDays(due, -int(0, 2))
        } else if (r < 0.96) {
          const late = addDays(due, int(2, 9))
          if (late <= TODAY) {
            st = 'paid'
            payDay = late
          }
        }
      }
      payables.push({
        id: m === 0 ? parentId : vid('accounts_payable'),
        supplier_name: supplier,
        description: desc,
        category: cat,
        value: v,
        due_date: due,
        status: st,
        payment_date: payDay,
        payment_method: method,
        competence_month: monthFirst(due),
        is_recurring: m === 0,
        recurrence_frequency: m === 0 ? 'monthly' : null,
        recurrence_start_date: m === 0 ? due : null,
        recurrence_count: m === 0 ? occurrences : null,
        recurrence_status: m === 0 ? 'active' : null,
        recurrence_parent_id: m === 0 ? null : parentId,
        created_at: ts('2026-09-01', 10),
        updated_at: payDay ? ts(payDay, 11) : ts('2026-09-01', 10),
      })
    }
  }
  // Avulsas: terceirizados por projeto, taxas, viagens, equipamento.
  const ONE_OFF = [
    ['Studio Render 3D', 'Perspectivas externas', 'contractors', [2800, 6800], true],
    ['Calc Estruturas Engenharia', 'Projeto estrutural', 'contractors', [6000, 22000], true],
    ['Topo GO Topografia', 'Levantamento planialtimétrico', 'contractors', [1200, 3800], true],
    ['Sondagem Centro-Oeste', 'Sondagem SPT do terreno', 'contractors', [1800, 4200], true],
    ['Instala Projetos Elétricos', 'Projeto elétrico e de dados', 'contractors', [3500, 9000], true],
    ['Prefeitura de Goiânia', 'Taxa de análise de projeto', 'taxes', [600, 2400], true],
    ['CAU/GO', 'RRT de projeto', 'taxes', [120, 120], true],
    ['Maquetaria Cerrado', 'Maquete física de apresentação', 'materials', [2200, 5200], true],
    ['Posto Shell Marista', 'Combustível — visitas de obra', 'travel', [380, 900], false],
    ['Azul Linhas Aéreas', 'Passagem para reunião em Rio Verde', 'travel', [900, 1800], false],
    ['Kalunga', 'Material de escritório', 'office', [280, 950], false],
    ['Dell', 'Notebook para estação de render', 'equipment', [9800, 14500], false],
    ['HP Store', 'Manutenção da plotter', 'equipment', [650, 1600], false],
    ['Fotógrafo Lucas Amaral', 'Fotos de obra entregue para portfólio', 'marketing', [1800, 3500], false],
    ['Gráfica Pontual', 'Impressão de pranchas A1', 'office', [180, 640], false],
  ]
  const nOneOff = 48
  for (let i = 0; i < nOneOff; i++) {
    const [supplier, desc, cat, range, perProject] = pick(ONE_OFF)
    const due = toWorkday(growingDay(START, addDays(TODAY, 45), 0.8))
    const live = projects.filter((p) => p.start_date && p.start_date <= due)
    const proj = perProject && live.length ? pick(live) : null
    let st = 'forecast'
    let payDay = null
    if (due <= TODAY) {
      const r = rand()
      if (r < 0.8) {
        st = 'paid'
        payDay = addDays(due, -int(0, 3))
      } else if (r < 0.88) {
        const late = addDays(due, int(3, 15))
        if (late <= TODAY) {
          st = 'paid'
          payDay = late
        }
      } else if (r < 0.92) st = 'renegotiated'
    }
    payables.push({
      id: vid('accounts_payable'),
      supplier_name: supplier,
      description: proj ? `${desc} — ${proj.name.split(' — ')[0]}` : desc,
      category: cat,
      value: range[0] === range[1] ? range[0] : Math.round((range[0] + rand() * (range[1] - range[0])) / 10) * 10,
      due_date: due,
      project_id: proj?.id ?? null,
      status: st,
      payment_date: payDay,
      payment_method: st === 'paid' || chance(0.5) ? weighted([['pix', 5], ['boleto', 3], ['card', 2], ['ted', 1]]) : null,
      competence_month: monthFirst(due),
      is_recurring: false,
      created_at: ts(addDays(due, -int(5, 20)), int(9, 17)),
      updated_at: payDay ? ts(payDay, 11) : ts(addDays(due, -int(1, 5)), 10),
    })
  }
  await insertMany('accounts_payable', payables.filter((p) => !p.recurrence_parent_id))
  await insertMany('accounts_payable', payables.filter((p) => p.recurrence_parent_id))
  console.log(`  ${payables.length} contas a pagar`)

  /* ── 8. Orcamento por cliente ────────────────────────────────────────── */
  const BUDGET_ITEMS = [
    ['Porcelanato das áreas sociais', 'ceramics_porcelain', [18000, 65000]],
    ['Metais e louças dos banheiros', 'fixtures_sanitaryware', [9000, 32000]],
    ['Bancadas em quartzito', 'natural_stone', [12000, 48000]],
    ['Iluminação técnica interna', 'indoor_lighting', [9000, 38000]],
    ['Iluminação de fachada e jardim', 'outdoor_lighting', [5000, 18000]],
    ['Esquadrias de alumínio', 'frames_openings', [45000, 180000]],
    ['Vidros e espelhos', 'glass_mirrors', [4000, 16000]],
    ['Automação de iluminação e som', 'home_automation', [15000, 60000]],
    ['Sistema fotovoltaico', 'solar_energy', [28000, 95000]],
    ['Pintura e texturas', 'paint_texture', [8000, 26000]],
    ['Paisagismo', 'landscaping', [12000, 52000]],
    ['Marcenaria completa', 'cabinetry', [60000, 220000]],
    ['Deck de madeira da piscina', 'wood', [9000, 30000]],
    ['Climatização (VRF)', 'hvac', [35000, 110000]],
    ['Equipamentos da piscina', 'pool_equipment', [8000, 24000]],
  ]
  const budgetPhaseOf = (phase) =>
    ['renderings', 'legal_permit', 'hoa_approval'].includes(phase) ? 'renderings' : phase === 'construction_docs' ? 'construction_docs' : phase === 'engineering_docs' ? 'engineering_docs' : 'post_approval'
  const budgetProjects = projects.filter((p) => ['renderings', 'legal_permit', 'hoa_approval', 'construction_docs', 'engineering_docs', 'under_construction'].includes(p._phase) && p.status !== 'suspended')
  const budgets = []
  const budgetItems = []
  for (const p of budgetProjects) {
    if (!chance(0.85)) continue
    const bid = vid('budget_checklists')
    const reachStep = p._steps.find((s) => ['renderings', 'construction_docs', 'legal_permit'].includes(s.phase)) ?? p._steps[p._steps.length - 1]
    const startDay = reachStep.start
    const bStatus = weighted([['in_progress', 5], ['awaiting_client', 2], ['open', 2]])
    budgets.push({
      id: bid, client_id: p.client_id, project_id: p.id, status: bStatus, responsible_id: p.operational_responsible_id,
      project_phase: budgetPhaseOf(p._phase), start_date: startDay, curation_percent: pick([null, 5, 8, 10]),
      notes: chance(0.3) ? 'Cliente quer ver ao menos duas opções por item.' : null,
      created_at: ts(startDay, 10), updated_at: ts(minDate(TODAY, addDays(startDay, int(3, 20))), 15),
    })
    const its = shuffle(BUDGET_ITEMS).slice(0, int(5, 9))
    its.forEach(([name, cat, range]) => {
      const est = Math.round((range[0] + rand() * (range[1] - range[0])) / 100) * 100
      const st = weighted([['pending', 3], ['quoting', 3], ['quoted', 2], ['presented_to_client', 2], ['approved', 3], ['cancelled', 1]])
      const sup = allSuppliers.filter((s) => s.category === cat && s.status !== 'inactive')
      const chosen = ['approved', 'presented_to_client', 'quoted'].includes(st) && sup.length ? pick(sup) : null
      const approved = st === 'approved'
      const apDay = approved ? minDate(TODAY, addDays(startDay, int(5, 40))) : null
      budgetItems.push({
        id: vid('budget_checklist_items'), checklist_id: bid, name, category: cat,
        responsible_id: pick(p._team).id,
        due_date: addDays(startDay, int(10, 60)),
        status: st,
        priority: weighted([['medium', 4], ['high', 3], ['low', 2]]),
        estimated_value: est,
        approved_value: approved ? Math.round((est * (0.85 + rand() * 0.12)) / 100) * 100 : null,
        chosen_supplier_id: chosen?.id ?? null,
        commission_percent: approved && chosen?.commission_percent ? chosen.commission_percent : null,
        commission_received: approved && chosen?.commission_percent ? chance(0.4) : false,
        client_approved: approved,
        approval_date: apDay,
        is_required: chance(0.7),
        created_at: ts(startDay, 11), updated_at: ts(apDay ?? startDay, 15),
      })
    })
  }
  await insertMany('budget_checklists', budgets)
  await insertMany('budget_checklist_items', budgetItems)
  console.log(`  ${budgets.length} orçamentos por cliente, ${budgetItems.length} itens`)

  /* ── 9. Mapa de propriedades ─────────────────────────────────────────── */
  const pins = []
  const pinLand = []
  const pinPurpose = []
  for (const p of projects.filter((x) => x._geo)) {
    const k = KINDS[p._kind]
    const id = vid('map_properties')
    pins.push({
      id, lat: p._geo.lat, lng: p._geo.lng, project_id: p.id, client_id: p.client_id,
      address: `${p.site_address_text.replace(` – ${p.state}`, ` – ${p.state === 'DF' ? 'Distrito Federal' : 'Goiás'}, Brasil`)}`,
      city: p.city, state: p.state,
      land_area_m2: p.land_area_m2, project_area_m2: p.project_area_m2,
      subdivision_name: p.subdivision_name, subdivision_block: p.subdivision_block, subdivision_lot: p.subdivision_lot,
      created_at: p.created_at, updated_at: p.created_at,
    })
    if (k.land) pinLand.push({ id: vid('map_property_land_types'), map_property_id: id, land_type: k.land, created_at: p.created_at })
    pinPurpose.push({ id: vid('map_property_purposes'), map_property_id: id, purpose: k.purpose, created_at: p.created_at })
  }
  // Pinos sem projeto: terrenos em estudo, obras de prospeccao.
  const LOOSE = [
    ['Terreno em estudo — Jardins Verona', 'Goiânia', 'Loteamento fechado', 'Investimento', 'not_started'],
    ['Lote comercial — Avenida T-63', 'Goiânia', 'Comercial', 'Comercial', 'not_started'],
    ['Chácara para retiro — GO-020', 'Bela Vista de Goiás', 'Chácara', 'Lazer', 'paused'],
    ['Área para loteamento — Trindade', 'Trindade', 'Terreno', 'Investimento', 'in_development'],
    ['Casa reformada 2025 — Setor Sul', 'Goiânia', 'Loteamento aberto', 'Moradia', 'completed'],
    ['Fazenda Santa Luzia — sede', 'Rio Verde', 'Área rural', 'Moradia', 'paused'],
  ]
  for (const [label, city, land, purpose, vs] of LOOSE) {
    const geo = coords(city)
    const id = vid('map_properties')
    const c = pick(clients)
    const created = growingDay(START, TODAY)
    pins.push({
      id, lat: geo.lat, lng: geo.lng, project_label: label, client_id: c.id,
      address: `${streetFor(city)}, ${int(10, 900)}, ${pick(CITIES[city].districts)}, ${city} – Goiás, Brasil`,
      city, state: 'GO', land_area_m2: int(400, 20000), visual_status: vs,
      created_at: ts(created), updated_at: ts(created),
    })
    pinLand.push({ id: vid('map_property_land_types'), map_property_id: id, land_type: land, created_at: ts(created) })
    pinPurpose.push({ id: vid('map_property_purposes'), map_property_id: id, purpose, created_at: ts(created) })
  }
  await insertMany('map_properties', pins)
  await insertMany('map_property_land_types', pinLand)
  await insertMany('map_property_purposes', pinPurpose)
  console.log(`  ${pins.length} pinos no mapa`)

  /* ── Resumo por mes ──────────────────────────────────────────────────── */
  const months = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
  const byMonth = (rows, f) => months.map((m) => rows.filter((r) => (f(r) ?? '').startsWith(m)).length)
  const sumMonth = (rows, f, v) => months.map((m) => Math.round(rows.filter((r) => (f(r) ?? '').startsWith(m)).reduce((s, r) => s + Number(v(r)), 0)))
  console.log('\n  Por mês           ago   set   out   nov   dez')
  const line = (label, arr) => console.log(`  ${label.padEnd(16)}${arr.map((x) => String(x).padStart(6)).join('')}`)
  line('clientes', byMonth(clients, (c) => c._day))
  line('negociações', byMonth(negotiations, (n) => n.funnel_entry_date))
  line('ganhas', byMonth(negotiations.filter((n) => n.status === 'won'), (n) => n.closed_at))
  line('perdidas', byMonth(negotiations.filter((n) => n.status === 'lost'), (n) => n.closed_at))
  line('contratos', byMonth(contracts, (c) => c.signature_date))
  line('atividades', byMonth(activities, (a) => a.start_date))
  console.log('\n  Recebido (R$)    ' + sumMonth(receivables.filter((r) => r.status === 'paid'), (r) => r.payment_date, (r) => r.value).map((x) => x.toLocaleString('pt-BR')).join(' | '))
  console.log('  Pago (R$)        ' + sumMonth(payables.filter((r) => r.status === 'paid'), (r) => r.payment_date, (r) => r.value).map((x) => x.toLocaleString('pt-BR')).join(' | '))
  const phases = {}
  for (const p of projects) phases[p._phase] = (phases[p._phase] ?? 0) + 1
  console.log('\n  Projetos por fase: ' + Object.entries(phases).map(([k, v]) => `${k}=${v}`).join(', '))
  console.log('')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
