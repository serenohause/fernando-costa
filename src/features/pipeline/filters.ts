import type { NegotiationRow } from './types'

/*
  Regras do funil que não tocam no Supabase, fora do componente.

  A busca e os filtros da tela saíram daqui com o padrão de filtro
  (prototypes/filtros.html): rodam no banco, em `useNegotiationMatches`.
*/

/*
  "Previsão de fechamento vencida" — a régua do crachá vermelho do quadro
  (NegociacaoKanban.jsx:105-110), da coluna "Previsão" da tabela
  (Negociacoes.jsx:240) e do cartão "Negociações em Risco" do Painel Comercial
  (DashboardComercial.jsx:94-97). Fica em UM lugar antes de o módulo 10 criar a
  terceira cópia.

  SÓ A PREVISÃO, sem o status: as três telas combinam esta pergunta com recortes
  diferentes (o quadro exige `status === 'active'`, a tabela não exige nada, o
  painel filtra as ativas antes de chamar), e embutir um deles aqui mudaria em
  silêncio o que as outras duas mostram.

  A comparação é a LITERAL do original, com o mesmo desvio de fuso já registrado
  em projects/list.ts (`isTaskOverdue`): `expected_close_date` é coluna `date`, e
  `new Date` a lê como meia-noite UTC. Fica assim porque as duas telas do
  pipeline já estão no ar com este comportamento — ver o relatório do módulo 10.
*/
export function isExpectedCloseOverdue(
  row: Pick<NegotiationRow, 'expected_close_date'>,
  now: Date = new Date(),
): boolean {
  return Boolean(row.expected_close_date && new Date(row.expected_close_date) < now)
}

/*
  AS FAIXAS DE VALOR DO FILTRO, as de components/PipelineFilters.jsx do original
  — rótulos letra por letra. Aquele componente nunca foi montado, então a regra
  de cada faixa nunca existiu em tela: a leitura aqui é a do rótulo, sem
  sobreposição (o limite de cima é inclusivo, e o de baixo da seguinte,
  exclusivo). Voltou a valer com o padrão de filtro, por decisão do usuário.

  Negociação SEM valor sai de qualquer faixa, inclusive "Até R$ 50mil": valor em
  branco não é R$ 0, é valor que ninguém estimou ainda. No banco isso vem de
  graça — `null > 0` não é verdadeiro.
*/
export const VALUE_RANGES = {
  ate50k: { label: 'Até R$ 50mil', gt: null, lte: 50_000 },
  '50a100k': { label: 'R$ 50 - 100mil', gt: 50_000, lte: 100_000 },
  '100a200k': { label: 'R$ 100 - 200mil', gt: 100_000, lte: 200_000 },
  acima200k: { label: 'Acima de R$ 200mil', gt: 200_000, lte: null },
} as const satisfies Record<string, { label: string; gt: number | null; lte: number | null }>

export type ValueRangeKey = keyof typeof VALUE_RANGES
