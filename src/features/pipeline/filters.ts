import type { DateRange } from '../../lib/period.ts'
import { localDay } from '../../lib/recorte-period.ts'
import type { NegotiationRow } from './types'

/*
  Regras do funil que não tocam no Supabase, fora do componente.

  A busca e os filtros da tela saíram daqui com o padrão de filtro
  (prototypes/filtros.html): rodam no banco, em `useNegotiationMatches`. O
  PERÍODO fica aqui, porque a data que ele recorta depende do status da linha
  (`negotiationPeriodDay`).
*/

/*
  A DATA QUE O PERÍODO DO PIPELINE RECORTA, por status.

  - Ativa: a ENTRADA NO FUNIL (`funnel_entry_date`; na linha importada sem ela,
    o dia local de `created_at`, a regra da 0141).
  - Ganha e Perdida: o FECHAMENTO (`closed_at`). "Ganhas em novembro" é o que
    fechou em novembro, e não o que entrou no funil em novembro — é a mesma
    régua dos recortes (`recortes.ts`) e do Painel Comercial. Decisão do
    usuário na revisão de somas: antes a aba Ganhas de "Mês anterior" mostrava
    1 negociação (R$ 127.500) onde 14 (R$ 2.953.000) tinham fechado no mês.

  `closed_at` é coluna `date`: compara como texto, sem `new Date` (meia-noite
  UTC viraria o dia anterior em Goiânia).
*/
export function negotiationPeriodDay(
  row: Pick<NegotiationRow, 'status' | 'funnel_entry_date' | 'created_at' | 'closed_at'>,
): string | null {
  if (row.status === 'won' || row.status === 'lost') return row.closed_at?.slice(0, 10) ?? null
  return row.funnel_entry_date?.slice(0, 10) || localDay(row.created_at)
}

export function inNegotiationPeriod(
  row: Pick<NegotiationRow, 'status' | 'funnel_entry_date' | 'created_at' | 'closed_at'>,
  range: DateRange | null,
): boolean {
  if (!range) return true
  const day = negotiationPeriodDay(row)
  return Boolean(day && day >= range.from && day <= range.to)
}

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

/*
  GANHAR PEDE VALOR quando a negociação gera contrato (revisão de somas,
  decisão do usuário). Sem valor, o contrato nascia com R$ 0 e o Gerar
  Parcelas o tratava como "Bonificação". Nulo é "ninguém estimou"; R$ 0
  digitado é escolha de quem digitou, e passa. O banco recusa também
  (`mark_negotiation_won`) — aqui é para a pessoa saber antes, no campo.
*/
export function needsValueToWin(
  row: Pick<NegotiationRow, 'generates_contract' | 'estimated_value'>,
): boolean {
  return row.generates_contract && row.estimated_value == null
}
