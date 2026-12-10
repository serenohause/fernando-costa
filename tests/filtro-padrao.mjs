/*
  O PADRÃO ÚNICO DE FILTRO (prototypes/filtros.html): recorte de período, URL,
  busca sem acento e a frase do vazio.

  COMO RODAR
    npm run test:filtro

  POR QUE ESTE ARQUIVO EXISTE
    O período erra em silêncio: um dia a mais no fim de "Próximos 7 dias", o
    mês anterior de janeiro caindo em dezembro do mesmo ano, um `mes=2026-13`
    na URL quebrando a tela, "Hoje" virando ontem à noite em Goiânia. Nenhum
    desses erros derruba nada — só mostra a lista errada.

    `hoje` é sempre passado por fora, como string; o único ponto que lê o
    relógio é `todayLocal`, testado com um Date local às 23h30 (em UTC já é o
    dia seguinte em fuso negativo).
*/

import {
  addDays,
  instantRangeOf,
  customSummary,
  maskBr,
  parseBr,
  periodFromParams,
  periodLabel,
  periodLong,
  periodReportLabel,
  periodToParams,
  pickDay,
  presetKeyOf,
  presetList,
  presetMeta,
  presetToPeriod,
  rangeOf,
  stepMonth,
  todayLocal,
  toCustom,
} from '../src/lib/period.ts'
import { accentInsensitivePattern, foldText } from '../src/lib/search-pattern.ts'
import { describeActiveFilters, periodBit, searchBit } from '../src/lib/filter-text.ts'

let ok = 0
let falhas = 0
const caso = (nome, esperado, obtido) => {
  const e = JSON.stringify(esperado)
  const o = JSON.stringify(obtido)
  if (e === o) {
    console.log(`PASS  ${nome}`)
    ok++
  } else {
    console.log(`FAIL  ${nome}\n        esperado=${e}\n        obtido=  ${o}`)
    falhas++
  }
}

const HOJE = '2026-12-10'
const FULL = { future: true, all: true }
const SEM_FUTURO = { future: false, all: true }

console.log('\nPresets: ordem e blocos\n')
caso(
  'P1  tela de prazo: Hoje, futuro, passado, mês, resto',
  ['hoje', 'n7', 'n30', 'ontem', 'd7', 'd15', 'd30', 'este-mes', 'mes-anterior', 'all', 'custom'],
  presetList(FULL).map((p) => p.key),
)
caso('P2  linhas antes de Ontem, Este mês e Todo o período', ['ontem', 'este-mes', 'all'],
  presetList(FULL).filter((p) => p.separatorBefore).map((p) => p.key))
caso('P3  Contratos: sem os Próximos, linha só antes de Todo o período',
  [['hoje', 'ontem', 'd7', 'd15', 'd30', 'este-mes', 'mes-anterior', 'all', 'custom'], ['all']],
  [presetList(SEM_FUTURO).map((p) => p.key), presetList(SEM_FUTURO).filter((p) => p.separatorBefore).map((p) => p.key)])
caso('P4  sem Todo o período, a linha vai para antes do Personalizado', ['ontem', 'este-mes', 'custom'],
  presetList({ future: true, all: false }).filter((p) => p.separatorBefore).map((p) => p.key))

console.log('\nIntervalos\n')
const r = (k) => rangeOf(presetToPeriod(k, HOJE), HOJE)
caso('R1  Hoje', { from: HOJE, to: HOJE }, r('hoje'))
caso('R2  Próximos 7 dias: hoje + 6', { from: HOJE, to: '2026-12-16' }, r('n7'))
caso('R3  Próximos 30 dias atravessa o ano', { from: HOJE, to: '2027-01-08' }, r('n30'))
caso('R4  Ontem', { from: '2026-12-09', to: '2026-12-09' }, r('ontem'))
caso('R5  Últimos 7/15/30', ['2026-12-04', '2026-11-26', '2026-11-11'], [r('d7').from, r('d15').from, r('d30').from])
caso('R6  Este mês: 1 ao último dia', { from: '2026-12-01', to: '2026-12-31' }, r('este-mes'))
caso('R7  Mês anterior', { from: '2026-11-01', to: '2026-11-30' }, r('mes-anterior'))
caso('R8  Todo o período não limita', null, r('all'))
caso('R9  fevereiro bissexto', { from: '2028-02-01', to: '2028-02-29' }, rangeOf({ k: 'month', y: 2028, m: 2 }, HOJE))
caso('R10 janeiro: mês anterior é dezembro do ano anterior', { k: 'month', y: 2026, m: 12 },
  presetToPeriod('mes-anterior', '2027-01-15'))
caso('R11 personalizado só com início vale um dia', { from: '2026-12-04', to: '2026-12-04' },
  rangeOf({ k: 'custom', from: '2026-12-04', to: null }, HOJE))
caso('R12 personalizado vazio não limita', null, rangeOf({ k: 'custom', from: null, to: null }, HOJE))
caso('R13 virada de mês ao somar dias', ['2026-03-01', '2024-02-29'], [addDays('2026-02-28', 1), addDays('2024-03-01', -1)])

console.log('\nRótulo do botão e textos\n')
caso('L1  mês corrente é "Este mês"', 'Este mês', periodLabel({ k: 'month', y: 2026, m: 12 }, HOJE))
caso('L2  mês anterior vira o nome do mês', 'Nov 2026', periodLabel({ k: 'month', y: 2026, m: 11 }, HOJE))
caso('L3  mês andado pelas setas', 'Ago 2025', periodLabel({ k: 'month', y: 2025, m: 8 }, HOJE))
caso('L4  presets pelo nome', ['Hoje', 'Próximos 7 dias', 'Últimos 30 dias', 'Todo o período'],
  ['hoje', 'n7', 'd30', 'all'].map((k) => periodLabel(presetToPeriod(k, HOJE), HOJE)))
caso('L5  personalizado no ano: dd/mm – dd/mm', '04/12 – 10/12',
  periodLabel({ k: 'custom', from: '2026-12-04', to: '2026-12-10' }, HOJE))
caso('L6  personalizado atravessando ano: data inteira', '20/12/2026 – 05/01/2027',
  periodLabel({ k: 'custom', from: '2026-12-20', to: '2027-01-05' }, HOJE))
caso('L7  personalizado de um dia', '04/12', periodLabel({ k: 'custom', from: '2026-12-04', to: '2026-12-04' }, HOJE))
caso('L8  personalizado sem data', 'Personalizado', periodLabel({ k: 'custom', from: null, to: null }, HOJE))
caso('L9  por extenso', ['Dezembro 2026', '04/12/2026 a 10/12/2026', '10/12/2026', 'Todo o período'], [
  periodLong({ k: 'month', y: 2026, m: 12 }, HOJE),
  periodLong(presetToPeriod('d7', HOJE), HOJE),
  periodLong(presetToPeriod('hoje', HOJE), HOJE),
  periodLong({ k: 'all' }, HOJE),
])
caso('L10 PDF: mês como sempre foi', ['Dezembro/2026', '04/12/2026 a 10/12/2026'],
  [periodReportLabel({ k: 'month', y: 2026, m: 12 }, HOJE), periodReportLabel(presetToPeriod('d7', HOJE), HOJE)])
caso('L11 limite ao lado do preset', ['10/12', 'até 16/12', 'até 08/01', '09/12', 'desde 04/12', 'desde 26/11', 'desde 11/11', 'Dez', 'Nov', '', ''],
  presetList(FULL).map((p) => presetMeta(p.key, HOJE)))

console.log('\nPreset marcado, setas e calendário\n')
caso('M1  mês corrente marca Este mês; anterior marca Mês anterior; outro não marca nada', ['este-mes', 'mes-anterior', null],
  [{ k: 'month', y: 2026, m: 12 }, { k: 'month', y: 2026, m: 11 }, { k: 'month', y: 2026, m: 10 }].map((p) => presetKeyOf(p, HOJE)))
caso('M2  seta para trás em janeiro vai a dezembro', { k: 'month', y: 2025, m: 12 }, stepMonth({ k: 'month', y: 2026, m: 1 }, -1))
caso('M3  seta para a frente em dezembro vai a janeiro', { k: 'month', y: 2027, m: 1 }, stepMonth({ k: 'month', y: 2026, m: 12 }, 1))
const c0 = { k: 'custom', from: null, to: null }
const c1 = pickDay(c0, '2026-12-10')
const c2 = pickDay(c1, '2026-12-04')
caso('M4  dois cliques, o segundo antes: inverte', { k: 'custom', from: '2026-12-04', to: '2026-12-10' }, c2)
caso('M5  terceiro clique recomeça', { k: 'custom', from: '2026-12-20', to: null }, pickDay(c2, '2026-12-20'))
caso('M6  resumo', ['Escolha o primeiro dia', 'Escolha o último dia', '7 dias', '1 dia'], [
  customSummary(c0), customSummary(c1), customSummary(c2), customSummary({ k: 'custom', from: HOJE, to: HOJE }),
])
caso('M7  Personalizado parte do recorte atual', { k: 'custom', from: '2026-12-01', to: '2026-12-31' },
  toCustom({ k: 'month', y: 2026, m: 12 }, HOJE))
caso('M8  digitação: máscara e data impossível', ['04/12/2026', '2026-12-04', null, null],
  [maskBr('04122026'), parseBr('04/12/2026'), parseBr('31/11/2026'), parseBr('4/12/2026')])

console.log('\nURL\n')
const get = (qs) => {
  const sp = new URLSearchParams(qs)
  return (k) => sp.get(k)
}
const PADRAO_MES = { k: 'month', y: 2026, m: 12 }
const ler = (qs, fallback = PADRAO_MES, opts = FULL) => periodFromParams(get(qs), fallback, HOJE, opts)
caso('U1  presets na URL', [{ periodo: 'proximos-7d' }, { periodo: 'este-mes' }, { periodo: 'todo' }, { mes: '2026-08' }, { de: '2026-12-04', ate: '2026-12-10' }], [
  periodToParams(presetToPeriod('n7', HOJE), HOJE),
  periodToParams(PADRAO_MES, HOJE),
  periodToParams({ k: 'all' }, HOJE),
  periodToParams({ k: 'month', y: 2026, m: 8 }, HOJE),
  periodToParams({ k: 'custom', from: '2026-12-04', to: '2026-12-10' }, HOJE),
])
caso('U2  ida e volta', [presetToPeriod('d15', HOJE), { k: 'month', y: 2026, m: 8 }, { k: 'custom', from: '2026-12-04', to: '2026-12-10' }], [
  ler('periodo=15d'), ler('mes=2026-08'), ler('de=2026-12-04&ate=2026-12-10'),
])
caso('U3  sem nada na URL: o padrão da tela', PADRAO_MES, ler(''))
caso('U4  lixo cai no padrão', [PADRAO_MES, PADRAO_MES, PADRAO_MES, PADRAO_MES], [
  ler('periodo=amanha'), ler('mes=2026-13'), ler('de=2026-02-30'), ler('mes=dez'),
])
caso('U5  preset que a tela não tem cai no padrão (Próximos em Contratos)', { k: 'all' },
  ler('periodo=proximos-30d', { k: 'all' }, SEM_FUTURO))
caso('U6  De depois de Até é invertido', { k: 'custom', from: '2026-12-04', to: '2026-12-10' }, ler('de=2026-12-10&ate=2026-12-04'))
caso('U7  "este-mes" é relativo: aberto em janeiro mostra janeiro', { k: 'month', y: 2027, m: 1 },
  periodFromParams(get('periodo=este-mes'), { k: 'all' }, '2027-01-20', FULL))

console.log('\nHoje no fuso local\n')
caso('H1  23h30 local é hoje, não amanhã', '2026-12-10', todayLocal(new Date(2026, 11, 10, 23, 30)))
caso('H2  00h05 local é hoje, não ontem', '2026-12-10', todayLocal(new Date(2026, 11, 10, 0, 5)))

console.log('\nBusca sem acento\n')
const casa = (termo, texto) => new RegExp(accentInsensitivePattern(termo), 'i').test(texto)
caso('B1  "joao" acha João, JOÃO e joao', [true, true, true], ['João', 'JOÃO', 'joao'].map((t) => casa('joao', t)))
caso('B2  "João" acha joao', true, casa('João', 'Casa do joao'))
caso('B3  cedilha e til', [true, true], [casa('acougue', 'Açougue Central'), casa('conceicao', 'Cobertura Vila Nova Conceição')])
caso('B4  parêntese e ponto não quebram a expressão', true, casa('(sp)', 'Galpão (SP)'))
caso('B5  aspas, vírgula e barra viram curinga', true, casa('a"b,c\\d', 'a1b2c3d'))
caso('B6  colchete solto vira curinga', '.', accentInsensitivePattern('['))
caso('B7  espaços nas pontas somem, os do meio colapsam', 'f[aáàâãäAÁÀÂÃÄ]r[iíìîïIÍÌÎÏ][aáàâãäAÁÀÂÃÄ] l', accentInsentiveTrim())
function accentInsentiveTrim() {
  return accentInsensitivePattern('  faria   l ').replace(/\s/g, ' ')
}
caso('B8  dobra', 'acao', foldText('AÇÃO'))

console.log('\nFrase do vazio\n')
caso('V1  um pedaço', 'a busca “Piracicaba”', describeActiveFilters([searchBit('Piracicaba'), periodBit({ k: 'all' }, HOJE)]))
caso('V2  vários, com "e" no último', 'a busca “x”, o período Dezembro 2026 e o status Em atraso',
  describeActiveFilters([searchBit(' x '), periodBit(PADRAO_MES, HOJE), 'o status Em atraso']))
caso('V3  nada ativo', 'os filtros escolhidos', describeActiveFilters([searchBit(''), null]))

console.log('\nRecorte em coluna de instante (created_at)\n')
{
  /* Os limites são meia-noite LOCAL, qualquer que seja o fuso de quem roda. */
  const local = (isoUtc) => {
    const d = new Date(isoUtc)
    return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]
  }
  const r = instantRangeOf({ from: '2026-12-01', to: '2026-12-31' })
  caso('I1  início = 00:00 local do primeiro dia', [2026, 12, 1, 0, 0], local(r.gte))
  caso('I2  fim exclusivo = 00:00 local do dia seguinte ao último', [2027, 1, 1, 0, 0], local(r.lt))
  const dia = instantRangeOf({ from: '2026-12-10', to: '2026-12-10' })
  caso('I3  um dia só cobre 24h', 24 * 3600 * 1000, Date.parse(dia.lt) - Date.parse(dia.gte))
}

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
