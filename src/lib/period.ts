/*
  O RECORTE DE TEMPO DO PADRÃO DE FILTRO (prototypes/filtros.html).

  Lógica pura, sem React e sem Supabase: resolver o preset em {from, to}, andar
  mês a mês pelas setas, escrever o rótulo do botão e ler/gravar o recorte na
  URL. É importado pelo teste em Node (tests/filtro-periodo.mjs), e por isso não
  importa nada com alias.

  TUDO É DATA LOCAL EM TEXTO 'YYYY-MM-DD', como as colunas `date` do banco.
  Nenhum `new Date('2026-12-10')` aqui dentro: string só-data é lida como
  meia-noite em UTC, e em Goiânia o dia viraria o anterior depois das 21h — é o
  mesmo erro que src/features/dashboards/list.ts registra em `todayLocalDate`.
  "Hoje" sai do relógio LOCAL (`todayLocal`), e a conta de dias é feita em UTC
  só como aritmética de calendário, sem fuso no meio.
*/

export type PresetKey =
  | 'hoje'
  | 'n7'
  | 'n30'
  | 'ontem'
  | 'd7'
  | 'd15'
  | 'd30'
  | 'este-mes'
  | 'mes-anterior'
  | 'all'
  | 'custom'

export type Period =
  | { k: 'hoje' | 'n7' | 'n30' | 'ontem' | 'd7' | 'd15' | 'd30' | 'all' }
  | { k: 'month'; y: number; m: number }
  | { k: 'custom'; from: string | null; to: string | null }

export type DateRange = { from: string; to: string }

export const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
export const MES_LONGO = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/* A ORDEM do protótipo, aprovada: Hoje e o futuro primeiro (em tela de prazo,
   "o que vence" é a pergunta de todo dia), depois o passado, depois o mês,
   depois o resto. `future` = só aparece em tela de prazo/vencimento. */
export const PRESETS: { key: PresetKey; label: string; future?: true }[] = [
  { key: 'hoje', label: 'Hoje' },
  { key: 'n7', label: 'Próximos 7 dias', future: true },
  { key: 'n30', label: 'Próximos 30 dias', future: true },
  { key: 'ontem', label: 'Ontem' },
  { key: 'd7', label: 'Últimos 7 dias' },
  { key: 'd15', label: 'Últimos 15 dias' },
  { key: 'd30', label: 'Últimos 30 dias' },
  { key: 'este-mes', label: 'Este mês' },
  { key: 'mes-anterior', label: 'Mês anterior' },
  { key: 'all', label: 'Todo o período' },
  { key: 'custom', label: 'Personalizado' },
]

export type PresetOptions = { future: boolean; all: boolean }

/* Os presets de uma tela e onde cai a linha divisória de cada bloco. */
export function presetList({ future, all }: PresetOptions) {
  const list = PRESETS.filter((p) => (future || !p.future) && (all || p.key !== 'all'))
  const separators = new Set<PresetKey>(future ? ['ontem', 'este-mes'] : [])
  separators.add(all ? 'all' : 'custom')
  return list.map((p) => ({ ...p, separatorBefore: separators.has(p.key) }))
}

const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const parts = (s: string) => s.split('-').map(Number) as [number, number, number]

export function todayLocal(now: Date = new Date()): string {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function addDays(s: string, n: number): string {
  const [y, m, d] = parts(s)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/* 0 = domingo, como a primeira coluna do calendário. */
export const weekdayOf = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay()

export function isValidIsoDate(s: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}

export const formatBr = (s: string) => {
  const [y, m, d] = parts(s)
  return `${pad(d)}/${pad(m)}/${y}`
}
export const formatBrShort = (s: string) => {
  const [, m, d] = parts(s)
  return `${pad(d)}/${pad(m)}`
}

/* "dd/mm/aaaa" digitado → ISO, ou nulo se não for uma data que exista. */
export function parseBr(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim())
  if (!match) return null
  const [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null
  return iso(y, m, d)
}

/* A máscara do campo De/Até: só dígitos, barras nos lugares. */
export function maskBr(text: string): string {
  let v = text.replace(/\D/g, '').slice(0, 8)
  if (v.length > 4) v = `${v.slice(0, 2)}/${v.slice(2, 4)}/${v.slice(4)}`
  else if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2)}`
  return v
}

function currentMonth(today: string) {
  const [y, m] = parts(today)
  return { y, m }
}

function previousMonth(today: string) {
  const { y, m } = currentMonth(today)
  return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }
}

export function presetToPeriod(key: PresetKey, today: string): Period {
  if (key === 'este-mes') return { k: 'month', ...currentMonth(today) }
  if (key === 'mes-anterior') return { k: 'month', ...previousMonth(today) }
  if (key === 'custom') return { k: 'custom', from: null, to: null }
  return { k: key }
}

/* O intervalo fechado [from, to], ou nulo quando o recorte não limita. */
export function rangeOf(p: Period, today: string): DateRange | null {
  switch (p.k) {
    case 'all':
      return null
    case 'hoje':
      return { from: today, to: today }
    case 'n7':
      return { from: today, to: addDays(today, 6) }
    case 'n30':
      return { from: today, to: addDays(today, 29) }
    case 'ontem':
      return { from: addDays(today, -1), to: addDays(today, -1) }
    case 'd7':
      return { from: addDays(today, -6), to: today }
    case 'd15':
      return { from: addDays(today, -14), to: today }
    case 'd30':
      return { from: addDays(today, -29), to: today }
    case 'month':
      return { from: iso(p.y, p.m, 1), to: iso(p.y, p.m, daysInMonth(p.y, p.m)) }
    case 'custom':
      if (!p.from) return null
      return { from: p.from, to: p.to ?? p.from }
  }
}

/*
  O MESMO RECORTE PARA COLUNA DE INSTANTE (`created_at`, timestamptz): o dia é o
  LOCAL, então os limites são a meia-noite local de `from` (inclusive) e a do dia
  seguinte a `to` (exclusive), em ISO/UTC. `T00:00:00` sem fuso é lido como hora
  local — é o único `new Date` de string deste arquivo, e de propósito.
*/
export function instantRangeOf(range: DateRange): { gte: string; lt: string } {
  return {
    gte: new Date(`${range.from}T00:00:00`).toISOString(),
    lt: new Date(`${addDays(range.to, 1)}T00:00:00`).toISOString(),
  }
}

/* Qual preset está marcado. Um mês qualquer andado pelas setas não é preset. */
export function presetKeyOf(p: Period, today: string): PresetKey | null {
  if (p.k === 'month') {
    const cur = currentMonth(today)
    const prev = previousMonth(today)
    if (p.y === cur.y && p.m === cur.m) return 'este-mes'
    if (p.y === prev.y && p.m === prev.m) return 'mes-anterior'
    return null
  }
  return p.k
}

/*
  O RÓTULO DO BOTÃO. Só o mês corrente ganha rótulo relativo; "Mês anterior"
  vira o nome do mês ("Nov 2026"): cabe no celular e não fica ambíguo depois de
  andar pelas setas.
*/
export function periodLabel(p: Period, today: string): string {
  const key = presetKeyOf(p, today)
  if (p.k === 'month' && key !== 'este-mes') return `${MES[p.m - 1]} ${p.y}`
  if (p.k === 'custom') {
    if (!p.from) return 'Personalizado'
    const year = today.slice(0, 4)
    const sameYear = p.from.slice(0, 4) === year && (p.to ?? p.from).slice(0, 4) === year
    const f = sameYear ? formatBrShort : formatBr
    return p.to && p.to !== p.from ? `${f(p.from)} – ${f(p.to)}` : f(p.from)
  }
  return PRESETS.find((x) => x.key === key)?.label ?? ''
}

/* A versão por extenso, para leitor de tela e para a frase do estado vazio. */
export function periodLong(p: Period, today: string): string {
  if (p.k === 'month') return `${MES_LONGO[p.m - 1]} ${p.y}`
  const r = rangeOf(p, today)
  if (!r) return 'Todo o período'
  return r.from === r.to ? formatBr(r.from) : `${formatBr(r.from)} a ${formatBr(r.to)}`
}

/* O texto do período no cabeçalho do PDF: o mês como o relatório sempre
   escreveu ("Dezembro/2026"), e o resto por extenso. */
export function periodReportLabel(p: Period, today: string): string {
  if (p.k === 'month') return `${MES_LONGO[p.m - 1]}/${p.y}`
  return periodLong(p, today)
}

/* O pedaço do nome do arquivo exportado: "2026-12" para um mês, como sempre
   foi; "2026-12-04_2026-12-10" para um intervalo; "todo" sem recorte. */
export function periodFileTag(p: Period, today: string): string {
  if (p.k === 'month') return `${p.y}-${pad(p.m)}`
  const r = rangeOf(p, today)
  if (!r) return 'todo'
  return r.from === r.to ? r.from : `${r.from}_${r.to}`
}

/* O texto miúdo à direita de cada preset: o limite do recorte. */
export function presetMeta(key: PresetKey, today: string): string {
  if (key === 'custom' || key === 'all') return ''
  const p = presetToPeriod(key, today)
  if (p.k === 'month') return MES[p.m - 1]
  const r = rangeOf(p, today)
  if (!r) return ''
  if (key === 'n7' || key === 'n30') return `até ${formatBrShort(r.to)}`
  return r.from !== r.to ? `desde ${formatBrShort(r.from)}` : formatBrShort(r.from)
}

/* As setas ‹ ›: um mês para trás ou para a frente. */
export function stepMonth(p: Extract<Period, { k: 'month' }>, dir: -1 | 1): Period {
  let m = p.m + dir
  let y = p.y
  if (m < 1) {
    m = 12
    y -= 1
  }
  if (m > 12) {
    m = 1
    y += 1
  }
  return { k: 'month', y, m }
}

/* O clique num dia do calendário: o primeiro abre, o segundo fecha (e inverte
   se veio antes), o terceiro recomeça. */
export function pickDay(p: Extract<Period, { k: 'custom' }>, day: string): Period {
  if (!p.from || p.to) return { k: 'custom', from: day, to: null }
  if (day < p.from) return { k: 'custom', from: day, to: p.from }
  return { k: 'custom', from: p.from, to: day }
}

export function customSummary(p: Extract<Period, { k: 'custom' }>): string {
  if (!p.from) return 'Escolha o primeiro dia'
  if (!p.to) return 'Escolha o último dia'
  const [fy, fm, fd] = parts(p.from)
  const [ty, tm, td] = parts(p.to)
  const days = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 864e5) + 1
  return `${days} ${days === 1 ? 'dia' : 'dias'}`
}

/* Escolher "Personalizado" parte do recorte que estava valendo. */
export function toCustom(p: Period, today: string): Extract<Period, { k: 'custom' }> {
  if (p.k === 'custom') return p
  const r = rangeOf(p, today)
  return { k: 'custom', from: r?.from ?? null, to: r?.to ?? null }
}

export function samePeriod(a: Period, b: Period): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/* ── URL ─────────────────────────────────────────────────────────────────── */

/*
  As chaves da URL, as do protótipo: `periodo=<preset>`, `mes=AAAA-MM` para um
  mês andado pelas setas, `de=…&ate=…` para o personalizado. O mês corrente e o
  anterior viajam como preset ("este-mes"), porque é o que a pessoa escolheu: o
  link de "Este mês" aberto em janeiro mostra janeiro.
*/
export const PERIOD_PARAM_KEYS = ['periodo', 'mes', 'de', 'ate'] as const

const PRESET_PARAM: Record<Exclude<PresetKey, 'custom'>, string> = {
  hoje: 'hoje',
  n7: 'proximos-7d',
  n30: 'proximos-30d',
  ontem: 'ontem',
  d7: '7d',
  d15: '15d',
  d30: '30d',
  'este-mes': 'este-mes',
  'mes-anterior': 'mes-anterior',
  all: 'todo',
}

export function periodToParams(p: Period, today: string): Record<string, string> {
  const key = presetKeyOf(p, today)
  if (p.k === 'month' && !key) return { mes: `${p.y}-${pad(p.m)}` }
  if (p.k === 'custom') {
    return p.from ? { de: p.from, ate: p.to ?? p.from } : { periodo: 'personalizado' }
  }
  return { periodo: PRESET_PARAM[key as Exclude<PresetKey, 'custom'>] }
}

/*
  A volta: o que não se entende cai no padrão da tela, e o preset que a tela
  não oferece ("Próximos 7 dias" em Contratos) também.
*/
export function periodFromParams(
  get: (key: string) => string | null,
  fallback: Period,
  today: string,
  options: PresetOptions,
): Period {
  const allowed = new Set(presetList(options).map((p) => p.key))
  const de = get('de')
  const ate = get('ate')
  if (de !== null || ate !== null) {
    if (de && isValidIsoDate(de)) {
      const to = ate && isValidIsoDate(ate) ? ate : de
      return to < de ? { k: 'custom', from: to, to: de } : { k: 'custom', from: de, to }
    }
    return fallback
  }
  const mes = get('mes')
  if (mes !== null) {
    const match = /^(\d{4})-(\d{2})$/.exec(mes)
    if (!match) return fallback
    const m = Number(match[2])
    if (m < 1 || m > 12) return fallback
    return { k: 'month', y: Number(match[1]), m }
  }
  const periodo = get('periodo')
  if (periodo === null) return fallback
  if (periodo === 'personalizado') return allowed.has('custom') ? { k: 'custom', from: null, to: null } : fallback
  const key = (Object.keys(PRESET_PARAM) as (keyof typeof PRESET_PARAM)[]).find(
    (k) => PRESET_PARAM[k] === periodo,
  )
  if (!key || !allowed.has(key)) return fallback
  return presetToPeriod(key, today)
}
