import type { LucideIcon } from 'lucide-react'
import { DollarSign, Percent, Target, TrendingDown, TrendingUp } from 'lucide-react'
import { motion } from 'motion/react'
import { ClickableStat } from '@/components/shared/detail-window'
import { TipLabel, type DicaId } from '@/components/shared/info-tip'
import { formatCurrencyBRL } from '@/lib/format'
import type { Period } from '@/lib/period'
import { inRange } from '@/lib/recorte-period'
import { serializeNegRecorte, STALLED_DEFAULT, type NegRecorteKind } from '../recortes'
import type { NegotiationRow } from '../types'

/*
  Porta de projeto-original/src/components/negociacoes/PipelineHeader.jsx.

  Os cinco cartões, a ordem, os ícones, a grade (2 / md:3 / lg:5), o
  espaçamento e as contas são os do original. O que muda é a origem dos campos
  (`status_negociacao` → `status`, `valor_estimado` → `estimated_value`,
  `data_fechamento` → `closed_at`) e as cores de estado, que ganham variante
  escura — no tema escuro, `bg-blue-50` era faixa quase branca.

  O `framer-motion` do original é o `motion` que este projeto já usa; o atraso
  escalonado de 0.05s por cartão é o mesmo.

  O QUE CADA CARTÃO CONTA (revisão de somas, decisão do usuário — diverge do
  original, que contava o funil inteiro):

  - `negotiations` é o recorte da tela SEM o chip de status: busca, Filtros e
    período, este pela data de cada status (entrada no funil para a ativa,
    fechamento para a ganha e a perdida — `inNegotiationPeriod`). Cada cartão
    escolhe o próprio status dentro dele, então a aba aberta não muda nada.
  - "Ganho (30 dias)" tem a janela no nome: conta sobre `recentPool` (o mesmo
    recorte sem o período) e com a regra do recorte `ganhas.d30` — fechamento
    entre hoje-29 e hoje, por DIA, comparando a coluna `date` como texto. Antes
    era `new Date(closed_at) >= agora - 30d`: a data virava meia-noite UTC, o
    corte tinha hora, e o número saía diferente da lista que o clique abre.
  - O clique leva o período e o responsável quando o recorte os entende
    (ganhas/fechadas por fechamento; `.resp.`). Busca, Origem e Faixa o recorte
    não tem — com eles, a lista do clique é a do status, sem esse filtro.
*/

type Stat = {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  /* Par claro do original + variante escura. Cor de estado continua cor de
     estado; o `dark:` é adição, não troca. */
  color: string
  bgColor: string
  borderColor: string
  /* O recorte que o número conta (pipeline/recortes.ts): o clique abre a lista
     de que o número é feito, com a mesma regra. */
  recorte: string
  label: string
  /* A dica "i" do rótulo (prototypes/dicas.html). */
  dica: DicaId
}

export default function PipelineHeader({
  negotiations,
  recentPool,
  period,
  ownerId,
  today,
}: {
  negotiations: NegotiationRow[]
  recentPool: NegotiationRow[]
  period: Period
  ownerId: string
  today: string
}) {
  const active = negotiations.filter((n) => n.status === 'active')
  const totalInNegotiation = sumValue(active)

  const recentlyWon = recentPool.filter(
    (n) => n.status === 'won' && Boolean(n.closed_at) && inRange(n.closed_at, { k: 'd30' }, today),
  )
  const recentlyWonValue = sumValue(recentlyWon)

  const wonCount = negotiations.filter((n) => n.status === 'won').length
  const lostCount = negotiations.filter((n) => n.status === 'lost').length
  const closedCount = wonCount + lostCount
  const conversionRate = closedCount > 0 ? ((wonCount / closedCount) * 100).toFixed(1) : 0

  const totalWonValue = sumValue(negotiations.filter((n) => n.status === 'won'))
  const averageTicket = wonCount > 0 ? totalWonValue / wonCount : 0

  const recorte = (kind: NegRecorteKind, cut: Period = { k: 'all' }) =>
    serializeNegRecorte({ kind, period: cut, stage: null, stalledDays: STALLED_DEFAULT, ownerId: ownerId || null })

  const stats: Stat[] = [
    {
      title: 'Negociações Ativas',
      dica: 'pl-ativas',
      value: active.length,
      icon: TrendingUp,
      color: 'text-blue-600 dark:text-blue-400',
      bgColor: 'bg-blue-50 dark:bg-blue-950/40',
      borderColor: 'border-blue-100 dark:border-blue-900',
      recorte: recorte('ativas'),
      label: `Negociações ativas: ${active.length}. Ver as negociações`,
    },
    {
      title: 'Valor em Negociação',
      dica: 'pl-valor',
      value: formatCurrencyBRL(totalInNegotiation, { withCents: false }),
      icon: DollarSign,
      color: 'text-emerald-600 dark:text-emerald-400',
      bgColor: 'bg-emerald-50 dark:bg-emerald-950/40',
      borderColor: 'border-emerald-100 dark:border-emerald-900',
      recorte: recorte('ativas'),
      label: `Valor em negociação ${formatCurrencyBRL(totalInNegotiation, { withCents: false })}. Ver as negociações ativas`,
    },
    {
      title: 'Ganho (30 dias)',
      dica: 'pl-ganho30',
      value: formatCurrencyBRL(recentlyWonValue, { withCents: false }),
      subtitle: `${recentlyWon.length} negócios`,
      icon: Target,
      color: 'text-violet-600 dark:text-violet-400',
      bgColor: 'bg-violet-50 dark:bg-violet-950/40',
      borderColor: 'border-violet-100 dark:border-violet-900',
      recorte: recorte('ganhas', { k: 'd30' }),
      label: `Ganho nos últimos 30 dias ${formatCurrencyBRL(recentlyWonValue, { withCents: false })}. Ver as negociações ganhas`,
    },
    {
      title: 'Taxa de Conversão',
      dica: 'pl-conversao',
      value: `${conversionRate}%`,
      subtitle: `${wonCount} ganhos`,
      icon: Percent,
      color: 'text-amber-600 dark:text-amber-400',
      bgColor: 'bg-amber-50 dark:bg-amber-950/40',
      borderColor: 'border-amber-100 dark:border-amber-900',
      recorte: recorte('fechadas', period),
      label: `Taxa de conversão ${conversionRate}%. Ver as negociações fechadas`,
    },
    {
      title: 'Ticket médio das ganhas',
      dica: 'pl-ticket',
      value: formatCurrencyBRL(averageTicket, { withCents: false }),
      icon: TrendingDown,
      color: 'text-rose-600 dark:text-rose-400',
      bgColor: 'bg-rose-50 dark:bg-rose-950/40',
      borderColor: 'border-rose-100 dark:border-rose-900',
      recorte: recorte('ganhas', period),
      label: `Ticket médio das ganhas ${formatCurrencyBRL(averageTicket, { withCents: false })}. Ver as negociações ganhas`,
    },
  ]

  return (
    <div className="mb-6">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((stat, index) => (
          <motion.div
            key={stat.title}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            {/* O cartão inteiro é o botão do número (ClickableStat, `button.kpi`
                do protótipo): chevron no canto, fundo no hover, Enter abre. */}
            <ClickableStat
              to={{ kind: 'recorte', id: stat.recorte }}
              label={stat.label}
              className={`block rounded-xl border ${stat.borderColor} bg-card text-card-foreground shadow-sm stat-hover:shadow-md transition-shadow`}
            >
              <span className="block p-4">
                <span className="flex items-start justify-between mb-2">
                  <span className={`${stat.bgColor} p-2 rounded-lg`}>
                    <stat.icon className={`w-4 h-4 ${stat.color}`} />
                  </span>
                </span>
                <span className="block text-xs text-soft mb-1">
                  <TipLabel dica={stat.dica} size="sm">
                    {stat.title}
                  </TipLabel>
                </span>
                <span className="block text-xl font-bold text-foreground mb-0.5">{stat.value}</span>
                {stat.subtitle && (
                  <span className="block text-xs text-muted-foreground">{stat.subtitle}</span>
                )}
              </span>
            </ClickableStat>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function sumValue(rows: NegotiationRow[]): number {
  return rows.reduce((total, row) => total + (row.estimated_value ?? 0), 0)
}
