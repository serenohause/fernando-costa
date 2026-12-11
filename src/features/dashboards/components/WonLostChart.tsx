import { useState, type KeyboardEvent } from 'react'
import { FICHA_ATTR, refKey, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import type { WonLostPoint } from '../commercial'
import { isPrivate } from '@/lib/privacy'
import { formatBRL, formatBRLShort, niceStep } from '../overview'
import { useBoxWidth } from './chart-parts'
import { TipHint, TipRow, TipTitle, usePanelTip } from './PanelTip'

/*
  "GANHO x PERDIDO" DO PAINEL COMERCIAL — o `drawWonLost` de
  prototypes/graficos.html (aprovado): colunas DIVERGENTES finas, ganho acima
  da linha do zero (acento) e perdido abaixo (cinza), na mesma escala. A
  polaridade fica na posição, não na cor: são séries, não status.

  Barra reta de no máximo 16px, 1px de vão de cada lado do zero. A coluna do
  mês acende inteira no hover/foco.

  CLIQUE (`open`, o mesmo recorte de antes): cada série é um alvo — a metade de
  cima da coluna (ganho) e a de baixo (perdido), para a barra baixa ou zero
  continuar clicável. Clique, Enter ou Espaço abrem as negociações ganhas /
  perdidas daquele mês.
*/
type SeriesKey = 'won' | 'lost'

const SERIES: { key: SeriesKey; label: string; fill: string }[] = [
  { key: 'won', label: 'Ganho', fill: 'var(--color-chart-accent)' },
  { key: 'lost', label: 'Perdido', fill: 'var(--color-chart-neutral)' },
]

export default function WonLostChart({
  data,
  open,
}: {
  data: WonLostPoint[]
  open?: (point: WonLostPoint, seriesKey: SeriesKey) => DetailRef
}) {
  const openDetail = useOpenDetail()
  const { ref: boxRef, width: W } = useBoxWidth<HTMLDivElement>()
  const { show, hide, node: tipNode } = usePanelTip()
  const [activeI, setActiveI] = useState<number | null>(null)

  const narrow = W < 500
  const H = narrow ? 220 : 260
  /* Modo privacidade: o eixo de valor some e a coluna dele também. */
  const hidden = isPrivate()
  const padL = hidden ? 0 : 64
  const padR = 12
  const padT = 10
  const padB = 24
  const innerW = Math.max(0, W - padL - padR)
  const innerH = H - padT - padB
  const maxWon = Math.max(0, ...data.map((d) => d.won))
  const maxLost = Math.max(0, ...data.map((d) => d.lost))
  const step = niceStep(Math.max(maxWon, maxLost), 3)
  /* Sem nenhum valor, a escala fica com um passo para cima: o zero no pé. */
  const top = maxWon === 0 && maxLost === 0 ? step : Math.ceil(maxWon / step) * step
  const bottom = Math.ceil(maxLost / step) * step
  const y = (v: number) => padT + ((top - v) / (top + bottom)) * innerH
  const y0 = y(0)
  const band = data.length > 0 ? innerW / data.length : 0
  const bw = Math.max(6, Math.min(16, band * 0.28))

  const gridValues: number[] = []
  for (let v = -bottom; v <= top + 1e-9; v += step) if (Math.abs(v) > 1e-9) gridValues.push(v)

  const tip = (d: WonLostPoint) => (
    <>
      <TipTitle>{d.full}</TipTitle>
      <TipRow swatch="bg-chart-accent" label="Ganho" value={formatBRL(d.won)} />
      <TipRow swatch="bg-chart-neutral" label="Perdido" value={formatBRL(d.lost)} />
      {open ? <TipHint>Clique numa barra para ver as negociações</TipHint> : null}
    </>
  )
  const off = () => {
    setActiveI(null)
    hide()
  }

  return (
    <div ref={boxRef} className="relative w-full" style={{ height: W > 0 ? undefined : H }}>
      {W > 0 && data.length > 0 ? (
        <svg
          width={W}
          height={H}
          role="group"
          aria-label={`Ganho e perdido por mês, ${data.length} meses`}
          className="block overflow-visible"
        >
          {gridValues.map((v) => (
            <g key={v}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--color-border)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              {hidden ? null : (
                <text
                  x={padL - 8}
                  y={y(v) + 4}
                  textAnchor="end"
                  fill="var(--color-chart-axis)"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {formatBRLShort(Math.abs(v))}
                </text>
              )}
            </g>
          ))}
          {hidden ? null : (
            <text x={padL - 8} y={y0 + 4} textAnchor="end" fill="var(--color-chart-axis)" fontSize={11}>
              R$ 0
            </text>
          )}

          {data.map((d, i) => {
            const cx = padL + band * i + band / 2
            const wonH = Math.max(0, y0 - y(d.won) - 1)
            const lostH = Math.max(0, y(-d.lost) - y0 - 1)
            return (
              <g key={d.key}>
                <rect
                  x={padL + band * i + 2}
                  y={padT}
                  width={Math.max(0, band - 4)}
                  height={innerH}
                  fill={activeI === i ? 'var(--color-muted)' : 'transparent'}
                />
                <rect x={cx - bw / 2} y={y(d.won)} width={bw} height={wonH} fill={SERIES[0].fill} />
                <rect x={cx - bw / 2} y={y0 + 1} width={bw} height={lostH} fill={SERIES[1].fill} />
                <text x={cx} y={H - 6} textAnchor="middle" fill="var(--color-chart-axis)" fontSize={11}>
                  {d.short}
                </text>
                {SERIES.map((s) => {
                  const above = s.key === 'won'
                  const to = open?.(d, s.key)
                  const activate = () => {
                    if (to) openDetail(to)
                  }
                  return (
                    <rect
                      key={`hit-${s.key}`}
                      x={padL + band * i + 2}
                      y={above ? padT : y0}
                      width={Math.max(0, band - 4)}
                      height={Math.max(0, above ? y0 - padT : padT + innerH - y0)}
                      tabIndex={0}
                      role={to ? 'button' : 'img'}
                      aria-label={`${d.full}: ${s.label} ${formatBRL(d[s.key])}${to ? '. Clique para ver as negociações' : ''}`}
                      {...(to ? { [FICHA_ATTR]: refKey(to) } : {})}
                      fill="transparent"
                      strokeWidth={1}
                      className={`outline-none focus-visible:stroke-ring ${to ? 'cursor-pointer' : ''}`}
                      onPointerMove={(event) => {
                        setActiveI(i)
                        show(event.clientX, event.clientY, tip(d))
                      }}
                      onPointerLeave={off}
                      onFocus={(event) => {
                        setActiveI(i)
                        const r = event.currentTarget.getBoundingClientRect()
                        show(r.right, r.top + r.height / 2, tip(d))
                      }}
                      onBlur={off}
                      onClick={activate}
                      onKeyDown={(event: KeyboardEvent<SVGRectElement>) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          activate()
                        }
                      }}
                    />
                  )
                })}
              </g>
            )
          })}

          <line
            x1={padL}
            x2={W - padR}
            y1={y0}
            y2={y0}
            stroke="var(--color-faint)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
        </svg>
      ) : null}
      {tipNode}
    </div>
  )
}
