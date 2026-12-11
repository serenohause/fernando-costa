/*
  A PILHA DA JANELA DE DETALHE E O ESTADO DELA NA URL
  — src/components/shared/detail-window/refs.ts

  COMO RODAR
    npm run test:janelas

  POR QUE ESTE ARQUIVO EXISTE
    A janela (prototypes/janelas.html) guarda a pilha em `?ficha=tipo:id,…`.
    Três regras quebram em silêncio, sem erro na tela:
    - abrir uma entidade que JÁ está na pilha volta até ela, em vez de empilhar
      (Projeto › Contrato › Projeto não existe);
    - link colado pela metade abre o que dá, sem derrubar a pilha inteira;
    - o "voltar" do histórico só pode ser usado para níveis que nós
      empilhamos — senão o navegador sai da tela.
*/

import {
  directionOf,
  historyStepsFor,
  levelsDropped,
  openRef,
  parseFicha,
  parseRef,
  pushRef,
  serializeFicha,
  truncateTo,
  MAX_DEPTH,
} from '../src/components/shared/detail-window/refs.ts'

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

const R = (kind, id) => ({ kind, id })
const keys = (stack) => serializeFicha(stack)

console.log('\nURL: parse e serialize\n')
caso('U1  um nível', [R('parcela', 'abc')], parseFicha('parcela:abc'))
caso(
  'U2  vários níveis, na ordem',
  'recorte:recebido.2026-12,parcela:r1,contrato:k1',
  keys(parseFicha('recorte:recebido.2026-12,parcela:r1,contrato:k1')),
)
caso('U3  ida e volta', 'projeto:p1,tarefa:t1', serializeFicha(parseFicha(serializeFicha([R('projeto', 'p1'), R('tarefa', 't1')]))))
caso('U4  vazio e nulo', [[], []], [parseFicha(''), parseFicha(null)])
caso('U5  tipo desconhecido é descartado, o resto fica', 'parcela:r1', keys(parseFicha('xyz:1,parcela:r1')))
caso('U6  sem id / sem tipo descartados', [], parseFicha('parcela:,:abc,parcela'))
caso('U7  só o primeiro dois-pontos separa (id pode ter dois-pontos)', R('recorte', 'a:b'), parseRef('recorte:a:b'))
caso('U8  espaço em volta do nível é tolerado', 'cliente:c1', keys(parseFicha(' cliente:c1 ')))
caso('U9  nível repetido corta no primeiro', 'projeto:p1', keys(parseFicha('projeto:p1,contrato:k1,projeto:p1')))
caso('U10 conta-pagar é tipo válido', R('conta-pagar', 'x'), parseRef('conta-pagar:x'))
caso('U11 teto de profundidade', MAX_DEPTH, parseFicha(Array.from({ length: 30 }, (_, i) => `cliente:c${i}`).join(',')).length)
caso(
  'U13 os tipos das listas são válidos',
  ['negociacao:n1', 'atividade:a1', 'colaborador:c1', 'fornecedor:f1'],
  ['negociacao:n1', 'atividade:a1', 'colaborador:c1', 'fornecedor:f1'].map((raw) => keys([parseRef(raw)])),
)
caso(
  'U14 recortes de negociação e de atividade passam pela URL',
  'recorte:negociacoes.ganhas.d30,negociacao:n1,recorte:atividades.atrasadas.de.c1,atividade:a1',
  keys(parseFicha('recorte:negociacoes.ganhas.d30,negociacao:n1,recorte:atividades.atrasadas.de.c1,atividade:a1')),
)
caso('U15 diário de obra (id com sufixo) é outro nível', 2, parseFicha('diario:p1,diario:p1:obra').length)
caso('U16 tipo parecido não passa', [], parseFicha('negociacoes:n1,atividades:a1,colaboradores:c1'))
caso('U12 a URL decodificada pelo URLSearchParams volta igual', 'recorte:recebido.2026-12,parcela:r1', keys(parseFicha(new URLSearchParams('ficha=recorte%3Arecebido.2026-12%2Cparcela%3Ar1').get('ficha'))))

console.log('\nRegras da pilha\n')
const base = [R('recorte', 'recebido.2026-12'), R('parcela', 'r1')]
caso('P1  empilhar entidade nova', 'recorte:recebido.2026-12,parcela:r1,contrato:k1', keys(pushRef(base, R('contrato', 'k1'))))
caso('P2  entidade já na pilha: corta até ela', 'recorte:recebido.2026-12', keys(pushRef(base, R('recorte', 'recebido.2026-12'))))
caso('P3  a própria do topo: não muda', 'recorte:recebido.2026-12,parcela:r1', keys(pushRef(base, R('parcela', 'r1'))))
caso(
  'P4  Projeto › Contrato › Projeto não existe',
  'projeto:p1',
  keys(pushRef(pushRef([R('projeto', 'p1')], R('contrato', 'k1')), R('projeto', 'p1'))),
)
caso('P5  mesmo id, tipo diferente: são entidades diferentes', 3, pushRef(base, R('contrato', 'r1')).length)
caso('P6  abrir de fora: pilha de um nível', 'cliente:c1', keys(openRef(R('cliente', 'c1'))))
caso('P7  migalha: voltar até o nível 0', 'recorte:recebido.2026-12', keys(truncateTo(base, 0)))
caso('P8  índice negativo fecha', [], truncateTo(base, -1))
caso('P9  índice além do topo não cresce', 2, truncateTo(base, 9).length)
caso('P10 pilha original não é alterada', 2, (pushRef(base, R('contrato', 'k1')), base.length))

console.log('\nDireção e histórico\n')
const three = pushRef(base, R('contrato', 'k1'))
caso('D1  empilhar é fwd', 'fwd', directionOf(base, three))
caso('D2  prefixo é back', 'back', directionOf(three, base))
caso('D3  abrir/fechar é fresh', ['fresh', 'fresh'], [directionOf([], base), directionOf(base, [])])
caso('D4  trocar o topo é fresh', 'fresh', directionOf(base, [base[0], R('parcela', 'r2')]))
caso('D5  níveis que saem', [1, 2, 0], [levelsDropped(three, base), levelsDropped(three, [three[0]]), levelsDropped(base, three)])
caso('H1  tudo empilhado por nós: usa o histórico', 2, historyStepsFor(3, 2))
caso('H2  link colado (nada empilhado): replace', 0, historyStepsFor(0, 1))
caso('H3  empilhou 1 e quer descer 2: replace', 0, historyStepsFor(1, 2))
caso('H4  nada a descer', 0, historyStepsFor(2, 0))

console.log(`\n${ok}/${ok + falhas} casos passaram.`)
if (falhas > 0) process.exit(1)
