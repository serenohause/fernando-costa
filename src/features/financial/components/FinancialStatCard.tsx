import { ClickableStat, type DetailRef } from '@/components/shared/detail-window'
import { TipLabel, type InfoTipProps } from '@/components/shared/info-tip'
import { Card } from '@/components/ui/card'
import { isMasked } from '@/lib/privacy'
import { cn } from '@/lib/utils'

/*
  O CARTÃO DE TOTAL de Recebíveis e de Contas a Pagar (Total / Recebido ou Pago
  / Previsto / Em atraso), com o desenho do original: `Card p-4 border-0
  shadow-xs`, rótulo `text-sm` e valor `text-xl` na cor do status.

  Com `to`, o cartão abre o RECORTE por trás do número na janela de detalhe
  (prototypes/janelas.html, `button.kpi`): vira botão, ganha o chevron no
  canto, o fundo `--elevated` no hover e a borda — aqui um anel de 1px, porque o
  cartão do original não tem borda e uma borda nova mudaria a altura dele.
  Sem `to` (cartão sem lista por trás, como "Previsto" com o chip "Recebido"),
  fica o cartão parado de sempre.

  `sub` é a linha de baixo da seção Pagamentos do detalhe do cliente
  (prototypes/cliente.html, `.stat__sub`): "próxima em 18/12/2026". As telas do
  financeiro não passam e o cartão fica como era.
*/
export default function FinancialStatCard({
  label,
  value,
  valueClassName,
  to,
  hint,
  sub,
  dica,
}: {
  label: string
  value: string
  valueClassName: string
  to?: DetailRef | null
  hint?: string
  sub?: string
  /* A dica "i" depois do rótulo (prototypes/dicas.html). */
  dica?: InfoTipProps['dica']
}) {
  const labelText = dica ? <TipLabel dica={dica}>{label}</TipLabel> : label
  const subLine = sub ? <span className="block text-xs leading-normal text-muted-foreground tabular-nums">{sub}</span> : null
  if (!to) {
    return (
      <Card className="p-4 bg-card border-0 shadow-xs">
        <p className="text-sm text-muted-foreground">{labelText}</p>
        <p className={cn('text-xl font-bold', isMasked(value) ? 'text-muted-foreground' : valueClassName)}>{value}</p>
        {subLine}
      </Card>
    )
  }
  return (
    <ClickableStat
      to={to}
      label={hint ?? `${label} ${value}`}
      className="rounded-xl border-0 bg-card p-4 text-card-foreground shadow-xs stat-hover:ring-1 stat-hover:ring-faint hit-focus:ring-2 hit-focus:ring-ring"
    >
      <span className="block text-sm text-muted-foreground">{labelText}</span>
      {/* Modo privacidade: "R$ ••••" perde a cor de status (atraso, recebido). */}
      <span className={cn('block text-xl font-bold', isMasked(value) ? 'text-muted-foreground' : valueClassName)}>
        {value}
      </span>
      {subLine}
    </ClickableStat>
  )
}
