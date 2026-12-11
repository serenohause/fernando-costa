/*
  O FILTRO DAS LISTAS DENTRO DA JANELA DE DETALHE
  — src/components/shared/detail-window/list-filter-core.ts

  COMO RODAR
    npm run test:janelas-filtro

  POR QUE ESTE ARQUIVO EXISTE
    A faixa de filtro (prototypes/janelas-filtro.html) filtra em memória a lista
    que a janela já tem. Quatro regras quebram em silêncio, sem erro na tela:
    - o limiar é sobre o TOTAL (> 5), não sobre o que sobrou — senão a faixa
      some no meio da digitação;
    - a busca é sem acento e sem caixa ("joao" acha "João");
    - a contagem de cada chip respeita a busca e NÃO o próprio chip ("Todas 2"
      depois de clicar "Em atraso" seria mentira);
    - "Ver na tela de …" leva a busca (e o chip, quando a tela o entende) sem
      perder os parâmetros que o recorte já levava.
*/

import {
  MIN_FILTER_ITEMS,
  applyListFilter,
  chipCounts,
  defaultFilterState,
  describeListFilter,
  filterEnabled,
  filteredCountText,
  hrefWithListFilter,
  isDefaultFilter,
  matchesSearch,
  sumOf,
} from '../src/components/shared/detail-window/list-filter-core.ts'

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

const PARCELAS = [
  { client: 'Construtora Pedra Alta', description: 'Parcela 3/8', value: 4500, st: 'paid' },
  { client: 'João Okamoto', description: 'Parcela 1/4', value: 12000, st: 'overdue' },
  { client: 'Pedra Alta Ltda', description: 'Sinal', value: 17500, st: 'pending' },
  { client: 'Mariana Rezende', description: 'Parcela 2/6', value: 3000, st: 'paid' },
  { client: 'Grupo Sabor da Vila', description: 'Parcela 5/5', value: 8000, st: 'pending' },
  { client: 'Patrícia Sena', description: 'Parcela 1/2', value: 9000, st: 'overdue' },
]

const CONFIG = {
  text: (r) => [r.client, r.description],
  money: (r) => r.value,
  chips: [
    { key: 'all', label: 'Todas', test: () => true },
    { key: 'atraso', label: 'Em atraso', tone: 'rose', test: (r) => r.st === 'overdue' },
    { key: 'previsto', label: 'Previstas', tone: 'blue', test: (r) => r.st === 'pending' },
    { key: 'recebido', label: 'Pagas', tone: 'emerald', test: (r) => r.st === 'paid' },
  ],
}

const nomes = (rows) => rows.map((r) => r.client)

console.log('\nLimiar\n')
caso('L1  limiar é 5', 5, MIN_FILTER_ITEMS)
caso('L2  5 itens: sem faixa; 6: com faixa', [false, true], [filterEnabled(5), filterEnabled(6)])
caso('L3  lista vazia: sem faixa', false, filterEnabled(0))

console.log('\nBusca\n')
caso('B1  sem acento e sem caixa', true, matchesSearch(['João Okamoto'], 'JOAO'))
caso('B2  acento no termo também', true, matchesSearch(['Patricia Sena'], 'patrícia'))
caso('B3  em qualquer um dos textos', true, matchesSearch(['Cobertura', null, 'Helena Vasconcelos'], 'helena'))
caso('B4  espaços nas pontas e repetidos', true, matchesSearch(['Pedra Alta Ltda'], '  pedra   alta '))
caso('B5  vazio bate com tudo', true, matchesSearch(['x'], '   '))
caso('B6  texto nulo não quebra', false, matchesSearch([null, undefined, ''], 'a'))
caso(
  'B7  filtra a lista',
  ['Construtora Pedra Alta', 'Pedra Alta Ltda'],
  nomes(applyListFilter(PARCELAS, { q: 'pedra', chip: 'all' }, CONFIG)),
)

console.log('\nChips\n')
caso('C1  padrão: primeiro chip, busca vazia', { q: '', chip: 'all' }, defaultFilterState(CONFIG))
caso('C2  lista sem chips: chip nulo', { q: '', chip: null }, defaultFilterState({ text: CONFIG.text }))
caso(
  'C3  busca + chip',
  ['Pedra Alta Ltda'],
  nomes(applyListFilter(PARCELAS, { q: 'pedra', chip: 'previsto' }, CONFIG)),
)
caso(
  'C4  contagem respeita a busca e não o próprio chip',
  { all: 2, atraso: 0, previsto: 1, recebido: 1 },
  chipCounts(PARCELAS, { q: 'pedra', chip: 'previsto' }, CONFIG),
)
caso(
  'C5  sem busca, contagem é a da lista inteira',
  { all: 6, atraso: 2, previsto: 2, recebido: 2 },
  chipCounts(PARCELAS, { q: '', chip: 'atraso' }, CONFIG),
)

console.log('\nPadrão, contagem e soma\n')
caso('P1  padrão', true, isDefaultFilter({ q: '  ', chip: 'all' }, CONFIG))
caso('P2  com busca não é padrão', false, isDefaultFilter({ q: 'x', chip: 'all' }, CONFIG))
caso('P3  com chip não é padrão', false, isDefaultFilter({ q: '', chip: 'atraso' }, CONFIG))
caso('P4  sem chips, só a busca conta', true, isDefaultFilter({ q: '', chip: null }, { text: CONFIG.text }))
const shown = applyListFilter(PARCELAS, { q: 'pedra', chip: 'all' }, CONFIG)
caso('P5  soma do que sobrou', 22000, sumOf(shown, CONFIG.money))
caso('P6  soma ignora valor nulo', 5, sumOf([{ v: 5 }, { v: null }, {}], (r) => r.v))
caso('P7  "2 de 6 · R$ 22.000"', '2 de 6 · R$ 22.000', filteredCountText(2, 6, 'R$ 22.000'))
caso('P8  sem dinheiro: "3 de 14"', '3 de 14', filteredCountText(3, 14, null))

console.log('\nVazio\n')
caso(
  'V1  busca e status',
  'a busca “cobertura” e o status Em atraso',
  describeListFilter({ q: ' cobertura ', chip: 'atraso' }, CONFIG),
)
caso('V2  só a busca', 'a busca “okamoto”', describeListFilter({ q: 'okamoto', chip: 'all' }, CONFIG))
caso('V3  só o status', 'o status Pagas', describeListFilter({ q: '', chip: 'recebido' }, CONFIG))

console.log('\n"Ver na tela de …"\n')
caso(
  'T1  leva a busca e mantém o que havia',
  '/AccountsReceivable?status=recebido&mes=2026-11&q=pedra+alta',
  hrefWithListFilter('/AccountsReceivable?status=recebido&mes=2026-11', { q: ' pedra  alta ' }),
)
caso('T2  sem query antes', '/Contracts?q=0664', hrefWithListFilter('/Contracts', { q: '0664' }))
caso('T3  busca vazia: endereço igual', '/Negociacoes?status=ativas', hrefWithListFilter('/Negociacoes?status=ativas', { q: '  ' }))
caso(
  'T4  chip vira status (substitui o do recorte)',
  '/Atividades?status=em-andamento&todos=1&q=cobertura',
  hrefWithListFilter('/Atividades?status=atrasadas&todos=1', { q: 'cobertura', status: 'em-andamento' }),
)
caso('T5  nada: caminho puro', '/Projects', hrefWithListFilter('/Projects', {}))
caso(
  'T6  busca substitui a busca do recorte',
  '/AccountsPayable?q=aluguel',
  hrefWithListFilter('/AccountsPayable?q=energia', { q: 'aluguel' }),
)

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
