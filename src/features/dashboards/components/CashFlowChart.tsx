import { formatBRL, type CashFlowPoint } from '../overview'
import GroupedBarChart, { type BarSeries } from './GroupedBarChart'

/*
  "Fluxo de caixa" da Visão Geral: série principal --chart-sky (Recebido), série
  de contraste --chart-slate (Pago), e a linha "Resultado" no balão. O desenho
  mora em GroupedBarChart, o mesmo do "Ganho x perdido" do Painel Comercial.
*/
const SERIES: BarSeries<CashFlowPoint>[] = [
  { key: 'received', label: 'Recebido', fill: 'var(--color-chart-sky)', swatch: 'bg-chart-sky', value: (d) => d.received },
  { key: 'paid', label: 'Pago', fill: 'var(--color-chart-slate)', swatch: 'bg-chart-slate', value: (d) => d.paid },
]

const resultOf = (d: CashFlowPoint) => ({ label: 'Resultado', value: formatBRL(d.received - d.paid) })

export default function CashFlowChart({ data }: { data: CashFlowPoint[] }) {
  return <GroupedBarChart data={data} series={SERIES} extra={resultOf} />
}
