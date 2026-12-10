import { useLayoutEffect, useRef, useState } from 'react'
import { axisTicks, formatBRL, formatBRLShort, type CashFlowPoint } from '../overview'
import { TipRow, TipSeparator, TipTitle, usePanelTip } from './PanelTip'

/*
  "Fluxo de caixa" — o `drawChart` de prototypes/paineis.html em React.

  SVG À MÃO, E NÃO RECHARTS: o desenho aprovado é específico (barras de no máximo
  16px com só o topo arredondado, coluna inteira destacável por mouse e teclado,
  tooltip com a linha "Resultado", eixo R$ abreviado em passo "redondo"), e cada
  um desses pontos seria uma customização do recharts brigando com o padrão
  dele. O cálculo de escala é o do protótipo, linha a linha.

  As cores são tokens do tema: série principal --chart-sky (Recebido), série de
  contraste --chart-slate (Pago). Verde e vermelho não aparecem — são STATUS.
*/
const SERIES = [
  { key: 'received', label: 'Recebido', fill: 'var(--color-chart-sky)', swatch: 'bg-chart-sky' },
  { key: 'paid', label: 'Pago', fill: 'var(--color-chart-slate)', swatch: 'bg-chart-slate' },
] as const

function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

export default function CashFlowChart({ data }: { data: CashFlowPoint[] }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const { bind, node: tipNode } = usePanelTip()

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const W = width
  const H = W < 500 ? 200 : 240
  const padL = 64
  const padR = 8
  const padT = 8
  const padB = 24
  const innerW = Math.max(0, W - padL - padR)
  const innerH = H - padT - padB
  const max = Math.max(0, ...data.flatMap((d) => [d.received, d.paid]))
  const ticks = axisTicks(max, 4)
  const top = ticks[ticks.length - 1]
  const y = (v: number) => padT + innerH - (v / top) * innerH
  const band = data.length > 0 ? innerW / data.length : 0
  const barW = Math.max(6, Math.min(16, band / 5))
  const gap = 3
  const groupW = barW * SERIES.length + gap * (SERIES.length - 1)

  return (
    <div ref={boxRef} className="relative w-full" style={{ height: W > 0 ? undefined : H }}>
      {W > 0 ? (
        <svg
          width={W}
          height={H}
          role="img"
          aria-label="Recebido e Pago por mês"
          className="block overflow-visible"
        >
          <g>
            {ticks.map((t) => (
              <line
                key={t}
                x1={padL}
                x2={W - padR}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-border)"
                strokeWidth={1}
              />
            ))}
          </g>
          <g>
            {ticks.map((t) => (
              <text
                key={t}
                x={padL - 8}
                y={y(t) + 4}
                textAnchor="end"
                fill="var(--color-chart-axis)"
                fontSize={11}
                className="tabular-nums"
              >
                {formatBRLShort(t)}
              </text>
            ))}
          </g>
          {data.map((d, i) => {
            const cx = padL + band * i + band / 2
            const gx = cx - groupW / 2
            const label =
              `${d.full}: ` +
              SERIES.map((s) => `${s.label} ${formatBRL(d[s.key])}`).join(', ')
            return (
              <g
                key={d.key}
                tabIndex={0}
                aria-label={label}
                className="group outline-none"
                {...bind(() => (
                  <>
                    <TipTitle>{d.full}</TipTitle>
                    {SERIES.map((s) => (
                      <TipRow
                        key={s.key}
                        swatch={s.swatch}
                        label={s.label}
                        value={formatBRL(d[s.key])}
                      />
                    ))}
                    <TipSeparator />
                    <TipRow label="Resultado" value={formatBRL(d.received - d.paid)} />
                  </>
                ))}
              >
                <rect
                  x={padL + band * i + 2}
                  y={padT}
                  width={Math.max(0, band - 4)}
                  height={innerH}
                  rx={4}
                  className="fill-transparent group-hover:fill-muted group-focus:fill-muted group-focus:stroke-ring"
                  strokeWidth={1}
                />
                {SERIES.map((s, k) => {
                  const v = d[s.key]
                  return (
                    <path
                      key={s.key}
                      d={topRounded(gx + k * (barW + gap), y(v), barW, padT + innerH - y(v), 4)}
                      fill={s.fill}
                    />
                  )
                })}
                <text
                  x={cx}
                  y={H - 6}
                  textAnchor="middle"
                  fill="var(--color-chart-axis)"
                  fontSize={11}
                >
                  {d.short}
                </text>
              </g>
            )
          })}
          <line
            x1={padL}
            x2={W - padR}
            y1={y(0)}
            y2={y(0)}
            stroke="var(--color-faint)"
          />
        </svg>
      ) : null}
      {tipNode}
    </div>
  )
}
