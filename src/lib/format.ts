import { format, parseISO } from 'date-fns'
import { MASK, isPrivate } from './privacy.ts'

/*
  DIVERGÊNCIA CONSCIENTE, registrada no relatório do módulo 2.

  O original formata data de nascimento com
  `new Date(client.birth_date).toLocaleDateString('pt-BR')`
  (ClientDetail.jsx:141). `birth_date` é coluna `date`, e chega como
  "1985-04-12": `new Date` interpreta string só-data como MEIA-NOITE EM UTC, e
  `toLocaleDateString` a converte para o fuso do navegador. Em qualquer fuso
  negativo — Goiânia inclusive — a tela mostra o DIA ANTERIOR ao gravado.

  `parseISO` do date-fns lê string só-data como meia-noite LOCAL, então a data
  exibida é a gravada. O formato de saída é o mesmo (dd/MM/yyyy), o layout é o
  mesmo; o que muda é o valor deixar de estar um dia atrás.

  Não é ajuste de layout, é dado errado na tela — por isso foi corrigido em vez
  de reproduzido, e sinalizado ao usuário.
*/
export function formatDateBR(value: string | null | undefined): string {
  if (!value) return ''
  try {
    return format(parseISO(value), 'dd/MM/yyyy')
  } catch {
    return value
  }
}

/*
  `formatCurrency` do original, que aparece copiado em quatro arquivos do
  pipeline (Negociacoes.jsx, NegociacaoKanban.jsx, PipelineHeader.jsx,
  NegociacaoDashboard.jsx) em duas versões: com centavos nas tabelas e sem
  centavos nos cartões de total. As duas ficam, porque as duas estão na tela do
  original — o que não fica é a quinta cópia da mesma função.

  Nasceu em src/features/pipeline/format.ts, no módulo 3. Subiu para cá quando o
  módulo 4 precisou dela: Contracts.jsx formata valor de contrato com
  `toLocaleString('pt-BR', { minimumFractionDigits: 2 })`, que é a mesma saída
  desta função. Formatador de moeda não pertence a um domínio — pertence à
  camada que todos os domínios compartilham, ao lado de formatDateBR.

  `value || 0` do original vira `?? 0`: valor estimado nulo e valor zero são a
  mesma saída aqui ("R$ 0,00"), mas `||` também engoliria um zero legítimo em
  qualquer outro uso.
*/
export function formatCurrencyBRLReal(
  value: number | null | undefined,
  { withCents = true }: { withCents?: boolean } = {},
): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    ...(withCents ? {} : { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  }).format(value ?? 0)
}

/*
  MODO PRIVACIDADE (prototypes/privacidade.html): o formatador de TELA devolve
  "R$ ••••" com o modo ligado — 4 bullets fixos, comprimento variável revelaria
  a ordem de grandeza. A regra fica aqui, num lugar só, e não em cada tela.

  O `...Real` é para o que NÃO é tela: PDF e exportação (saem com dado real,
  decisão 7), formulário (só abre depois do "Mostrar só neste formulário",
  decisão 4) e texto que vai para o banco.
*/
export function formatCurrencyBRL(
  value: number | null | undefined,
  options: { withCents?: boolean } = {},
): string {
  return isPrivate() ? MASK.money : formatCurrencyBRLReal(value, options)
}

/*
  `normalizeText` de projeto-original/src/components/utils/stringUtils.js —
  a busca por texto das duas telas do financeiro.

  Mora aqui, e não em cada tela, porque as duas peneiram a mesma coisa: acento
  fora, caixa baixa, ponta aparada. Duas cópias divergindo significaria a busca
  de Recebíveis achar um nome que a de Pagamentos não acha, sem nada na tela
  explicando a diferença.

  Nasceu duplicada de propósito — as duas telas foram portadas ao mesmo tempo, e
  arquivo compartilhado escrito por dois lados de uma vez é conflito garantido.
*/
export function normalizeText(value: string | null | undefined): string {
  if (!value) return ''

  return value
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/*
  O DINHEIRO DA JANELA DE DETALHE (prototypes/janelas.html): "R$ 4.500",
  "R$ 36.000" — sem centavos, como os cartões de total. A diferença em relação
  ao protótipo é UMA, e é de dado: valor com centavos (uma parcela de
  R$ 1.333,33) mostra os centavos, porque arredondar dinheiro numa ficha de
  cobrança faz o número da ficha discordar do da lista.
*/
export function formatCurrencyWholeReal(value: number | null | undefined): string {
  const v = value ?? 0
  return formatCurrencyBRLReal(v, { withCents: Math.round(v * 100) % 100 !== 0 })
}

export function formatCurrencyWhole(value: number | null | undefined): string {
  return isPrivate() ? MASK.money : formatCurrencyWholeReal(value)
}

/* "05/12" e "sex" — a coluna de data das linhas da janela. Sem fuso: a coluna
   é `date` e a string chega AAAA-MM-DD. */
export function formatDayMonth(value: string | null | undefined): string {
  if (!value) return ''
  return `${value.slice(8, 10)}/${value.slice(5, 7)}`
}

const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function weekdayShortBR(value: string | null | undefined): string {
  if (!value) return ''
  const day = new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))))
  return WEEKDAY_SHORT[day.getUTCDay()]
}

/* "mar. 2024" — mês abreviado e ano, no fuso local (a linha de contagem do
   detalhe do cliente: "Cliente desde mar. 2024"). */
const MONTH_SHORT = new Intl.DateTimeFormat('pt-BR', { month: 'short' })

export function formatMonthYearShort(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${MONTH_SHORT.format(date)} ${date.getFullYear()}`
}
