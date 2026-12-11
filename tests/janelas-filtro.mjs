/*
  O FILTRO DE UMA LISTA JÁ CARREGADA (v2) — src/lib/list-filter.ts

  COMO RODAR
    npm run test:janelas-filtro

  POR QUE ESTE ARQUIVO EXISTE
    A barra de filtro (prototypes/janelas-filtro-v2.html, PROPOSTA A) filtra em
    memória a lista que a janela já tem. As regras que quebram em silêncio, sem
    erro na tela:
    - o limiar é sobre o TOTAL (> 5), não sobre o que sobrou;
    - a busca é sem acento e sem caixa ("joao" acha "João");
    - multi-seleção: OU dentro da dimensão, E entre dimensões;
    - a contagem de cada opção respeita a busca e as OUTRAS dimensões, não a
      própria ("Etapa: Fechamento 0" depois de marcar Proposta seria mentira);
    - opção que não existe na lista inteira não aparece; dimensão com menos de
      duas opções não vira menu;
    - ordenar não esconde linha, e a nota da linha só existe quando a ordem é
      por algo que a linha não mostra;
    - "Limpar filtros" da linha limpa só os menus; o do vazio, menus e busca;
    - "Ver na tela de …" leva a busca e o que a tela entende, só com UM valor
      marcado, sem sobrescrever o que o recorte já levava;
    - VISÃO (`view: true`, a "Situação" das parcelas do cliente): escolha única
      com padrão, que recorta a lista, restringe as ordens e não é filtro (não
      conta, não vira chip, não sai com "Limpar filtros").
*/

import {
  MIN_FILTER_ITEMS,
  activeCount,
  applyListFilter,
  chipsOf,
  clearDims,
  clearMenus,
  defaultFilterState,
  describeListFilter,
  facetsOf,
  filterEnabled,
  hrefWithFilter,
  isCleanFilter,
  matchesSearch,
  scopeOf,
  setView,
  sortOf,
  sortsOf,
  viewsOf,
  optionsOf,
  readLineOf,
  resetFilter,
  singleMapped,
  sortNote,
  splitFacets,
  sumOf,
  toggleSwitch,
  toggleValue,
} from '../src/lib/list-filter.ts'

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

/* As negociações do protótipo (janelas-filtro-v2.html, NEGOCIACOES). */
const STAGE = [
  { value: 'lead_received', label: 'Lead recebido' },
  { value: 'qualified', label: 'Qualificado' },
  { value: 'proposal_sent', label: 'Proposta enviada' },
  { value: 'negotiating', label: 'Em negociação' },
  { value: 'closing', label: 'Fechamento' },
  { value: 'lost_cause', label: 'Nunca usada' },
]
const TEAM = { hv: 'Helena Vasconcelos', lf: 'Larissa Fontes' }
const NEG = [
  ['Residência Jardim Europa', 'Gustavo Lemos', 'lead_received', 'hv', null, 'instagram', 3, null, ['architecture']],
  ['Apartamento Moema', 'Carolina Duarte', 'lead_received', 'lf', 85000, 'website', 9, '2027-03-01', ['architecture', 'interiors']],
  ['Lead do Instagram — Vila Madalena', null, 'lead_received', 'lf', null, 'instagram', 1, null, ['interiors']],
  ['Casa de praia Juquehy', 'Família Albuquerque', 'qualified', 'hv', 140000, 'referral', 12, '2027-02-10', ['architecture']],
  ['Consultório Itaim', 'Patrícia Sena', 'qualified', 'lf', 48000, 'referral', 6, '2027-01-20', ['interiors']],
  ['Loft Barra Funda', 'Eduardo Vilhena', 'qualified', 'hv', 54000, 'event', 34, '2026-12-05', ['architecture']],
  ['Galpão Jundiaí', 'Construtora Pedra Alta', 'proposal_sent', 'hv', 96000, 'referral', 18, '2027-01-15', ['architecture']],
  ['Restaurante Pinheiros', 'Grupo Sabor da Vila', 'proposal_sent', 'lf', 72000, 'instagram', 4, '2026-12-22', ['interiors']],
  ['Casa térrea Alphaville 4', 'Marcos e Lívia Prado', 'proposal_sent', 'hv', 118000, 'website', 41, '2026-11-30', ['architecture']],
  ['Escritório Paulista', 'Teixeira Advogados', 'negotiating', 'hv', 64000, 'referral', 2, '2026-12-18', ['interiors']],
  ['Pousada em Cunha', 'Roberto Saldanha', 'negotiating', 'lf', 210000, 'event', 7, '2027-01-08', ['architecture']],
  ['Residência Tamboré', 'Beatriz Salgado', 'closing', 'hv', 132000, 'referral', 1, '2026-12-15', ['architecture']],
].map(([name, client, stage, owner, value, origin, stalled, close, services]) => ({
  name,
  client,
  stage,
  owner,
  value,
  origin,
  stalled,
  close,
  services,
}))

const CONFIG = {
  noun: ['negociação', 'negociações'],
  text: (n) => [n.name, n.client, TEAM[n.owner]],
  money: (n) => n.value ?? 0,
  dims: [
    { key: 'etapa', label: 'Etapa', many: 'etapas', get: (n) => n.stage, options: STAGE },
    { key: 'resp', label: 'Responsável', many: 'pessoas', get: (n) => ({ value: n.owner, label: TEAM[n.owner] }) },
    { key: 'origem', label: 'Origem', many: 'origens', get: (n) => n.origin },
    { key: 'servico', label: 'Tipo de serviço', many: 'tipos', get: (n) => n.services },
  ],
  sorts: [
    { key: 'valor', label: 'Valor', dir: 'maior primeiro', cmp: (a, b) => (b.value ?? 0) - (a.value ?? 0) },
    {
      key: 'parado',
      label: 'Parado há',
      dir: 'mais tempo primeiro',
      cmp: (a, b) => b.stalled - a.stalled,
      note: (n) => `parada há ${n.stalled} ${n.stalled === 1 ? 'dia' : 'dias'}`,
    },
    { key: 'nome', label: 'Nome', dir: 'A a Z', cmp: (a, b) => a.name.localeCompare(b.name, 'pt-BR') },
  ],
}

const nomes = (rows) => rows.map((r) => r.name)
const D = defaultFilterState(CONFIG)
const com = (patch) => ({ ...D, ...patch })

console.log('\nLimiar e estado inicial\n')
caso('L1  limiar é 5', 5, MIN_FILTER_ITEMS)
caso('L2  5 itens: sem barra; 6: com barra', [false, true], [filterEnabled(5), filterEnabled(6)])
caso('L3  padrão: sem busca, nada marcado, primeira ordem', { q: '', sel: {}, tog: {}, sort: 'valor' }, D)
caso('L4  lista sem ordenar: sort nulo', null, defaultFilterState({}).sort)

console.log('\nBusca\n')
caso('B1  sem acento e sem caixa', true, matchesSearch(['João Okamoto'], 'JOAO'))
caso('B2  acento no termo também', true, matchesSearch(['Patricia Sena'], 'patrícia'))
caso('B3  em qualquer um dos textos', true, matchesSearch(['Cobertura', null, 'Helena Vasconcelos'], 'helena'))
caso('B4  texto nulo não quebra', false, matchesSearch([null, undefined, ''], 'a'))
caso('B5  busca pelo responsável', 5, applyListFilter(NEG, com({ q: 'larissa' }), CONFIG).length)

console.log('\nMulti-seleção (OU dentro, E entre)\n')
const etapa2 = com({ sel: { etapa: ['proposal_sent', 'negotiating'] } })
caso('M1  OU dentro da dimensão', 5, applyListFilter(NEG, etapa2, CONFIG).length)
const etapa2hv = com({ sel: { etapa: ['proposal_sent', 'negotiating'], resp: ['hv'] } })
caso(
  'M2  E entre dimensões, na ordem escolhida (valor)',
  ['Casa térrea Alphaville 4', 'Galpão Jundiaí', 'Escritório Paulista'],
  nomes(applyListFilter(NEG, etapa2hv, CONFIG)),
)
caso(
  'M3  dimensão de vários valores (serviços): basta um bater',
  ['Apartamento Moema', 'Lead do Instagram — Vila Madalena', 'Consultório Itaim', 'Restaurante Pinheiros', 'Escritório Paulista'],
  applyListFilter(NEG, com({ sel: { servico: ['interiors'] }, sort: 'nome' }), CONFIG)
    .map((n) => n.name)
    .sort((a, b) => NEG.findIndex((x) => x.name === a) - NEG.findIndex((x) => x.name === b)),
)
caso('M4  marcar e desmarcar', { etapa: ['qualified'] }, toggleValue(toggleValue(toggleValue(D, 'etapa', 'qualified'), 'etapa', 'closing'), 'etapa', 'closing').sel)
caso('M5  desmarcar o último tira a chave', {}, toggleValue(toggleValue(D, 'etapa', 'qualified'), 'etapa', 'qualified').sel)

console.log('\nOpções e contagens\n')
caso(
  'O1  opção que não existe na lista não aparece (ordem fixa mantida)',
  ['lead_received', 'qualified', 'proposal_sent', 'negotiating', 'closing'],
  optionsOf(NEG, CONFIG.dims[0]).map((o) => o.value),
)
caso(
  'O2  sem opções fixas: alfabética pelo rótulo',
  ['Helena Vasconcelos', 'Larissa Fontes'],
  optionsOf(NEG, CONFIG.dims[1]).map((o) => o.label),
)
const facetas = facetsOf(NEG, etapa2hv, CONFIG)
const contagem = (key) => Object.fromEntries(facetas.find((f) => f.dim.key === key).options.map((o) => [o.value, o.count]))
caso(
  'O3  contagem da etapa respeita o responsável e NÃO a própria etapa',
  { lead_received: 1, qualified: 2, proposal_sent: 2, negotiating: 1, closing: 1 },
  contagem('etapa'),
)
caso('O4  contagem do responsável respeita a etapa', { hv: 3, lf: 2 }, contagem('resp'))
caso('O5  crachá: quantos marcados por dimensão', [2, 1, 0, 0], facetas.map((f) => f.active))
caso('O6  total marcado (botão Filtros do celular)', 3, activeCount(etapa2hv, CONFIG))
const uma = facetsOf(NEG.filter((n) => n.owner === 'hv'), D, CONFIG)
caso('O7  dimensão com uma opção só não vira menu', ['etapa', 'origem', 'servico'], uma.map((f) => f.dim.key))
caso('O8  até 3 à vista, o resto em "Mais"', [['etapa', 'resp', 'origem'], ['servico']], (() => {
  const { visible, more } = splitFacets(facetsOf(NEG, D, CONFIG))
  return [visible.map((f) => f.dim.key), more.map((f) => f.dim.key)]
})())

console.log('\nInterruptor (Só com prazo vencido)\n')
const ATV = [
  { d: 'a', st: 'not_started', late: true },
  { d: 'b', st: 'in_progress', late: true },
  { d: 'c', st: 'in_progress', late: false },
  { d: 'e', st: 'not_started', late: false },
  { d: 'f', st: 'in_progress', late: false },
  { d: 'g', st: 'in_progress', late: true },
]
const ATV_CONFIG = {
  noun: ['atividade', 'atividades'],
  text: (a) => [a.d],
  dims: [
    {
      key: 'status',
      label: 'Status',
      many: 'status',
      get: (a) => a.st,
      options: [
        { value: 'not_started', label: 'Não iniciada', tone: 'neutral' },
        { value: 'in_progress', label: 'Em andamento', tone: 'blue' },
      ],
      toggle: { key: 'late', label: 'Só com prazo vencido', chip: 'Prazo vencido', test: (a) => a.late },
    },
  ],
}
const late = toggleSwitch(defaultFilterState(ATV_CONFIG), 'status')
caso('I1  interruptor filtra (E)', ['a', 'b', 'g'], applyListFilter(ATV, late, ATV_CONFIG).map((a) => a.d))
const lateAnd = toggleValue(late, 'status', 'in_progress')
caso('I2  interruptor E opção', ['b', 'g'], applyListFilter(ATV, lateAnd, ATV_CONFIG).map((a) => a.d))
const f1 = facetsOf(ATV, lateAnd, ATV_CONFIG)[0]
caso('I3  contagem do interruptor ignora o próprio interruptor', 2, f1.toggle.count)
caso('I4  contagem das opções respeita o interruptor', { not_started: 1, in_progress: 2 }, Object.fromEntries(f1.options.map((o) => [o.value, o.count])))
caso('I5  crachá conta opção + interruptor', 2, f1.active)
caso(
  'I6  interruptor que não separa nada não aparece',
  null,
  facetsOf(ATV.filter((a) => a.late), defaultFilterState(ATV_CONFIG), ATV_CONFIG)[0].toggle,
)

console.log('\nOrdenar e nota da linha\n')
const porParado = com({ sort: 'parado' })
caso('S1  ordenar não esconde linha', 12, applyListFilter(NEG, porParado, CONFIG).length)
caso('S2  mais tempo parada primeiro', 'Casa térrea Alphaville 4', applyListFilter(NEG, porParado, CONFIG)[0].name)
caso('S3  nota quando a linha não mostra', 'parada há 41 dias', sortNote(NEG[8], porParado, CONFIG))
caso('S4  sem nota quando a linha já mostra (valor)', null, sortNote(NEG[8], D, CONFIG))
caso('S5  chave desconhecida cai na primeira', 'Pousada em Cunha', applyListFilter(NEG, com({ sort: 'xyz' }), CONFIG)[0].name)

console.log('\nLinha de leitura, chips e vazio\n')
caso('R1  limpa: total e ordem', { clean: true, text: '12 negociações · por valor, maior primeiro' }, readLineOf(NEG, NEG, D, CONFIG))
const shownM2 = applyListFilter(NEG, etapa2hv, CONFIG)
caso('R2  filtrada: "3 de 12 negociações" e a soma', { clean: false, text: '3 de 12 negociações', sum: 278000 }, readLineOf(NEG, shownM2, etapa2hv, CONFIG))
caso(
  'R2b filtrada sobre uma só: o substantivo concorda com o total',
  { clean: false, text: '0 de 1 negociação', sum: 0 },
  readLineOf(NEG.slice(0, 1), [], etapa2hv, CONFIG),
)
caso(
  'R3  lista sem dinheiro nem ordem: só o total',
  { clean: true, text: '6 atividades' },
  readLineOf(ATV, ATV, defaultFilterState(ATV_CONFIG), ATV_CONFIG),
)
caso('R4  ordenar sozinho não suja a linha', true, isCleanFilter(porParado, CONFIG))
caso('R5  soma ignora nulo', 5, sumOf([{ v: 5 }, { v: null }, {}], (r) => r.v))
caso(
  'R6  chips: até dois nomes, depois a contagem',
  [
    { key: 'etapa', dim: 'etapa', kind: 'sel', label: 'Etapa', value: 'Proposta enviada, Em negociação' },
    { key: 'resp', dim: 'resp', kind: 'sel', label: 'Responsável', value: 'Helena Vasconcelos' },
  ],
  chipsOf(NEG, etapa2hv, CONFIG),
)
caso(
  'R7  três marcados viram "3 etapas"',
  '3 etapas',
  chipsOf(NEG, com({ sel: { etapa: ['qualified', 'closing', 'negotiating'] } }), CONFIG)[0].value,
)
caso('R8  chip do interruptor', [{ key: 'status~tog', dim: 'status', kind: 'tog', label: 'Prazo vencido' }], chipsOf(ATV, late, ATV_CONFIG))
caso(
  'R9  frase do vazio',
  'etapa Fechamento e responsável Larissa Fontes',
  describeListFilter(NEG, com({ sel: { etapa: ['closing'], resp: ['lf'] } }), CONFIG),
)
caso(
  'R10 frase com busca, OU e interruptor',
  'a busca “marmoraria”, status Não iniciada ou Em andamento e prazo vencido',
  describeListFilter(ATV, { ...toggleValue(toggleValue(late, 'status', 'not_started'), 'status', 'in_progress'), q: ' marmoraria ' }, ATV_CONFIG),
)

console.log('\nLimpar\n')
const sujo = { q: 'casa', sel: { etapa: ['qualified'] }, tog: { status: true }, sort: 'nome' }
caso('C1  "Limpar filtros" da linha: só os menus', { q: 'casa', sel: {}, tog: {}, sort: 'nome' }, clearMenus(sujo))
caso('C2  "Limpar filtros" do vazio: menus e busca, ordem fica', { q: '', sel: {}, tog: {}, sort: 'nome' }, resetFilter(sujo))
caso('C3  × do chip: só a seleção', { sel: {}, tog: { status: true } }, (() => {
  const s = clearDims({ ...sujo, sel: { status: ['in_progress'] } }, ['status'], 'sel')
  return { sel: s.sel, tog: s.tog }
})())
caso('C4  "Limpar status" no menu: seleção e interruptor', { sel: {}, tog: {} }, (() => {
  const s = clearDims({ ...sujo, sel: { status: ['in_progress'] } }, ['status'])
  return { sel: s.sel, tog: s.tog }
})())

console.log('\n"Ver na tela de …"\n')
caso(
  'T1  leva a busca e mantém o que havia',
  '/AccountsReceivable?status=recebido&mes=2026-11&q=pedra+alta',
  hrefWithFilter('/AccountsReceivable?status=recebido&mes=2026-11', com({ q: ' pedra  alta ' })),
)
caso('T2  busca vazia: endereço igual', '/Negociacoes?status=ativas', hrefWithFilter('/Negociacoes?status=ativas', com({ q: '  ' })))
caso('T3  busca substitui a do recorte', '/AccountsPayable?q=aluguel', hrefWithFilter('/AccountsPayable?q=energia', com({ q: 'aluguel' })))
const MAP = { params: { resp: 'responsavel', origem: 'origem' } }
caso(
  'T4  um valor marcado vai; o que a tela não entende, não',
  '/Negociacoes?status=ativas&responsavel=hv',
  hrefWithFilter('/Negociacoes?status=ativas', com({ sel: { resp: ['hv'], etapa: ['closing'] } }), MAP),
)
caso(
  'T5  dois marcados não cabem na URL da tela',
  '/Negociacoes?status=ativas',
  hrefWithFilter('/Negociacoes?status=ativas', com({ sel: { resp: ['hv', 'lf'] } }), MAP),
)
caso(
  'T6  não sobrescreve o que o recorte já levava',
  '/Negociacoes?responsavel=lf',
  hrefWithFilter('/Negociacoes?responsavel=lf', com({ sel: { resp: ['hv'] } }), MAP),
)
const STATUS = { params: { status: singleMapped('status', { not_started: 'nao-iniciadas', in_progress: 'em-andamento' }) } }
caso(
  'T7  status traduzido para o da tela',
  '/Atividades?status=em-andamento',
  hrefWithFilter('/Atividades', toggleValue(defaultFilterState(ATV_CONFIG), 'status', 'in_progress'), STATUS),
)
caso('T8  com o interruptor junto, não cabe', '/Atividades', hrefWithFilter('/Atividades', lateAnd, STATUS))
caso('T9  q desligado', '/DashboardExecutivo', hrefWithFilter('/DashboardExecutivo', com({ q: 'x' }), { q: false }))

console.log('\nVisão (escolha única: a Situação das parcelas do cliente)\n')
/* Parcelas: pagas (p), em atraso (a), a vencer (v). */
const PARC = [
  ['P1', 'p', 1000, '2026-09-10', '2026-09-10', 'pix'],
  ['P2', 'p', 2000, '2026-10-10', '2026-10-20', 'boleto'],
  ['P3', 'a', 3000, '2026-11-10', null, 'pix'],
  ['P4', 'a', 500, '2026-12-01', null, 'pix'],
  ['P5', 'v', 4000, '2027-01-10', null, 'boleto'],
  ['P6', 'v', 1500, '2027-02-10', null, 'pix'],
  ['P7', 'p', 800, '2026-08-10', '2026-11-30', 'pix'],
].map(([name, sit, value, due, paid, method]) => ({ name, sit, value, due, paid, method }))
const SIT = {
  noun: ['parcela', 'parcelas'],
  text: (p) => [p.name, p.method],
  money: (p) => p.value,
  dims: [
    {
      key: 'situacao',
      label: 'Situação',
      many: 'situações',
      view: true,
      get: (p) => (p.sit === 'p' ? 'recebidas' : p.sit === 'a' ? ['receber', 'atraso'] : ['receber', 'previsto']),
      options: [
        { value: 'receber', label: 'A receber', sorts: ['venc', 'valor'] },
        { value: 'atraso', label: 'Em atraso', sorts: ['venc', 'valor'] },
        { value: 'previsto', label: 'A vencer', sorts: ['venc', 'valor'] },
        { value: 'recebidas', label: 'Recebidas', sorts: ['pag', 'venc', 'valor'] },
      ],
    },
    { key: 'forma', label: 'Forma', many: 'formas', get: (p) => p.method },
  ],
  sorts: [
    { key: 'venc', label: 'Vencimento', dir: 'mais antigo primeiro', cmp: (a, b) => a.due.localeCompare(b.due) },
    { key: 'valor', label: 'Valor', dir: 'maior primeiro', cmp: (a, b) => b.value - a.value },
    { key: 'pag', label: 'Pagamento', dir: 'mais recente primeiro', cmp: (a, b) => (b.paid ?? '').localeCompare(a.paid ?? '') },
  ],
}
const V0 = defaultFilterState(SIT)
caso('V1  padrão: primeira opção da visão e a ordem padrão dela', { q: '', sel: {}, tog: {}, sort: 'venc', view: { situacao: 'receber' } }, V0)
caso('V2  "A receber" = em atraso + a vencer, por vencimento', ['P3', 'P4', 'P5', 'P6'], nomes(applyListFilter(PARC, V0, SIT)))
const REC = setView(V0, SIT, 'situacao', 'recebidas')
caso('V3  trocar de visão volta à ordem padrão da visão nova', 'pag', REC.sort)
caso('V4  "Recebidas" por pagamento, mais recente antes', ['P7', 'P2', 'P1'], nomes(applyListFilter(PARC, REC, SIT)))
caso('V5  ordens restritas pela visão', [['venc', 'valor'], ['pag', 'venc', 'valor']], [sortsOf(V0, SIT).map((s) => s.key), sortsOf(REC, SIT).map((s) => s.key)])
caso('V6  ordem que a visão não tem cai na padrão dela', 'venc', sortOf({ ...V0, sort: 'pag' }, SIT).key)
const VB = { ...setView(REC, SIT, 'situacao', 'receber'), sort: 'valor' }
caso('V7  ordenar dentro da visão', ['P5', 'P3', 'P6', 'P4'], nomes(applyListFilter(PARC, VB, SIT)))
const VP = toggleValue(V0, 'forma', 'pix')
caso('V8  visão não conta, não vira chip; o menu, sim', [0, 1, ['forma']], [activeCount(V0, SIT), activeCount(VP, SIT), chipsOf(PARC, VP, SIT).map((c) => c.dim)])
caso('V9  visão sozinha é lista limpa', true, isCleanFilter(V0, SIT))
caso('V10 "Limpar filtros" (linha e vazio) não mexe na visão', ['recebidas', 'recebidas'], [clearMenus(toggleValue(REC, 'forma', 'pix')).view.situacao, resetFilter({ ...REC, q: 'x' }).view.situacao])
caso('V11 escopo: só a visão, sem busca nem menus', ['P3', 'P4'], nomes(scopeOf(PARC, { ...setView(V0, SIT, 'situacao', 'atraso'), q: 'zzz' }, SIT)))
caso(
  'V12 leitura: limpa sobre o total da visão; filtrada, "N de M" da visão',
  [{ clean: true, text: '4 parcelas · por vencimento, mais antigo primeiro' }, { clean: false, text: '3 de 4 parcelas', sum: 5000 }],
  [readLineOf(PARC, applyListFilter(PARC, V0, SIT), V0, SIT), readLineOf(PARC, applyListFilter(PARC, VP, SIT), VP, SIT)],
)
caso(
  'V13 contagem da visão: todas as opções (mesmo zero), respeitando busca e menus',
  [['receber', 3, true], ['atraso', 2, false], ['previsto', 1, false], ['recebidas', 2, false]],
  viewsOf(PARC, VP, SIT)[0].options.map((o) => [o.value, o.count, o.on]),
)
caso(
  'V14 a visão não é menu de filtro; o menu conta dentro da visão',
  [['forma'], [['boleto', 1], ['pix', 3]]],
  (() => {
    const f = facetsOf(PARC, V0, SIT)
    return [f.map((x) => x.dim.key), f[0].options.map((o) => [o.value, o.count])]
  })(),
)
caso('V15 a frase do vazio não cita a visão', 'a busca “zzz” e forma pix', describeListFilter(PARC, { ...VP, q: 'zzz' }, SIT))
caso('V16 lista sem visão: estado sem o campo `view`', false, 'view' in D)

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
