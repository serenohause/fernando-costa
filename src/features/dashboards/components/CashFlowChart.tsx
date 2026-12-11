import type { DetailRef } from '@/components/shared/detail-window'
import { formatBRL, type CashFlowPoint } from '../overview'
import GroupedBarChart, { type BarSeries } from './GroupedBarChart'

/*
  "Fluxo de caixa" da Visão Geral: série principal --chart-sky (Recebido), série
  de contraste --chart-slate (Pago), e a linha "Resultado" no balão. O desenho
  mora em GroupedBarChart, o mesmo do "Ganho x perdido" do Painel Comercial.

  `open` dá o recorte de cada barra (Recebido / Pago do mês) — a coluna inteira
  do protótipo abre o "Fluxo de caixa" do mês com abas, que ainda não existe;
  por ora cada barra abre a lista dela.
*/
const SERIES: BarSeries<CashFlowPoint>[] = [
  { key: 'received', label: 'Recebido', fill: 'var(--color-chart-sky)', swatch: 'bg-chart-sky', value: (d) => d.received },
  { key: 'paid', label: 'Pago', fill: 'var(--color-chart-slate)', swatch: 'bg-chart-slate', value: (d) => d.paid },
]

const resultOf = (d: CashFlowPoint) => ({ label: 'Resultado', value: formatBRL(d.received - d.paid) })

export default function CashFlowChart({
  data,
  open,
}: {
  data: CashFlowPoint[]
  open?: (point: CashFlowPoint, seriesKey: 'received' | 'paid') => DetailRef
}) {
  return (
    <GroupedBarChart
      data={data}
      series={SERIES}
      extra={resultOf}
      open={open ? (point, key) => open(point, key as 'received' | 'paid') : undefined}
      openHint="ver as contas"
    />
  )
}
