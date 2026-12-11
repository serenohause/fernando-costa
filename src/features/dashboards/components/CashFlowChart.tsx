import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { isPrivate } from '@/lib/privacy'
import { FICHA_ATTR, refKey, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import { axisTicks, formatBRL, formatBRLShort, type CashFlowPoint } from '../overview'
import { useBoxWidth } from './chart-parts'
import { TipHint, TipRow, TipSeparator, TipTitle, usePanelTip } from './PanelTip'

/*
  "FLUXO DE CAIXA" DA VISÃO GERAL — o `drawCash` de prototypes/graficos.html
  (aprovado), o elemento de assinatura dos gráficos: Recebido (acento) e Pago
  (cinza) em linha fina de 2px, e a faixa lavada entre as duas É o resultado do
  mês. Crosshair vertical que encaixa no mês, balão com as três linhas; o mês em
  andamento sai tracejado e com ponto vazado (dado parcial).

  SVG À MÃO, como o gráfico de barras que ele substitui: escala, grade e
  rótulos são os do protótipo, linha a linha.

  CLIQUE (`open`, o mesmo recorte de antes): o crosshair acha o mês pelo
  ponteiro, e o clique abre a série mais perto dele — Recebido ou Pago daquele
  mês, as parcelas/contas pagas no mês. No teclado cada ponto é um botão (alvo
  de 24px) com mês, série e valor no rótulo.
*/
type SeriesKey = 'received' | 'paid'

const SERIES: { key: SeriesKey; label: string; stroke: string }[] = [
  { key: 'paid', label: 'Pago', stroke: 'var(--color-chart-neutral)' },
  { key: 'received', label: 'Recebido', stroke: 'var(--color-chart-accent)' },
]
const BY_KEY = { received: SERIES[1], paid: SERIES[0] }

export default function CashFlowChart({
  data,
  open,
}: {
  data: CashFlowPoint[]
  open?: (point: CashFlowPoint, seriesKey: SeriesKey) => DetailRef
}) {
  const openDetail = useOpenDetail()
  const { ref: boxRef, width: W } = useBoxWidth<HTMLDivElement>()
  const { show, hide, node: tipNode } = usePanelTip()
  const [focusI, setFocusI] = useState<number | null>(null)

  const narrow = W < 500
  const H = narrow ? 200 : 240
  /* Modo privacidade: eixo e rótulos de fim de linha somem, e o espaço deles. */
  const hidden = isPrivate()
  const padL = hidden ? 0 : 64
  const padR = narrow || hidden ? 12 : 84
  const padT = 10
  const padB = 24
  const innerW = Math.max(0, W - padL - padR)
  const innerH = H - padT - padB
  const max = Math.max(0, ...data.flatMap((d) => [d.received, d.paid]))
  const ticks = axisTicks(max, 4)
  const top = ticks[ticks.length - 1]
  const band = data.length > 0 ? innerW / data.length : 0
  const x = (i: number) => padL + band * i + band / 2
  const y = (v: number) => padT + innerH - (v / top) * innerH

  const last = data.length - 1
  const partial = last >= 0 && data[last].inProgress
  const lastFull = partial ? last - 1 : last

  const tip = (d: CashFlowPoint) => (
    <>
      <TipTitle>{d.full}</TipTitle>
      <TipRow line swatch="bg-chart-accent" label="Recebido" value={formatBRL(d.received)} />
      <TipRow line swatch="bg-chart-neutral" label="Pago" value={formatBRL(d.paid)} />
      <TipSeparator />
      <TipRow swatch="bg-chart-wash" label="Resultado" value={formatBRL(d.received - d.paid)} />
      {open ? <TipHint>Clique num ponto para ver as contas</TipHint> : null}
    </>
  )

  const nearestI = (px: number) =>
    Math.max(0, Math.min(last, Math.floor((px - padL) / (band || 1))))
  const svgPoint = (event: MouseEvent<SVGRectElement>) => {
    const r = event.currentTarget.ownerSVGElement!.getBoundingClientRect()
    return { px: event.clientX - r.left, py: event.clientY - r.top }
  }
  const clear = () => {
    setFocusI(null)
    hide()
  }

  const areaPts = [
    ...data.map((d, i) => `${x(i)},${y(d.received)}`),
    ...data.map((d, i) => `${x(i)},${y(d.paid)}`).reverse(),
  ].join(' ')

  /* Rótulo direto só no fim de cada linha, à direita; afastados quando os dois
     ficariam a menos de 14px um do outro. */
  const yr = last >= 0 ? y(data[last].received) : 0
  const yp = last >= 0 ? y(data[last].paid) : 0
  const nudge = Math.abs(yr - yp) < 14 ? 7 - Math.abs(yr - yp) / 2 : 0
  const recebidoAcima = yr <= yp
  const yrLbl = recebidoAcima ? yr - nudge : yr + nudge
  const ypLbl = recebidoAcima ? yp + nudge : yp - nudge
  /* Perto do zero, o par sobe junto para não encostar no rótulo do mês. */
  const lift = Math.max(0, Math.max(yrLbl, ypLbl) - (y(0) - 6))

  return (
    <div ref={boxRef} className="relative w-full" style={{ height: W > 0 ? undefined : H }}>
      {W > 0 && data.length > 0 ? (
        <svg
          width={W}
          height={H}
          role="group"
          aria-label={`Recebido e Pago por mês, ${data.length} meses`}
          className="block overflow-visible"
        >
          {ticks.map((t) =>
            t === 0 ? null : (
              <line
                key={`g${t}`}
                x1={padL}
                x2={W - padR}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-border)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            ),
          )}
          {(hidden ? [] : ticks).map((t) => (
            <text
              key={`t${t}`}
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

          <polygon points={areaPts} fill="var(--color-chart-wash)" stroke="none" />

          <line
            x1={padL}
            x2={W - padR}
            y1={y(0)}
            y2={y(0)}
            stroke="var(--color-faint)"
            strokeWidth={1}
            shapeRendering="crispEdges"
          />

          {data.map((d, i) => (
            <text
              key={d.key}
              x={x(i)}
              y={H - 6}
              textAnchor="middle"
              fill="var(--color-chart-axis)"
              fontSize={11}
            >
              {d.short}
            </text>
          ))}

          <line
            x1={focusI == null ? 0 : x(focusI)}
            x2={focusI == null ? 0 : x(focusI)}
            y1={padT}
            y2={y(0)}
            stroke="var(--color-faint)"
            strokeWidth={1}
            shapeRendering="crispEdges"
            visibility={focusI == null ? 'hidden' : 'visible'}
          />

          {SERIES.map((s) => (
            <g key={s.key}>
              {lastFull >= 0 ? (
                <path
                  d={data
                    .slice(0, lastFull + 1)
                    .map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[s.key])}`)
                    .join('')}
                  fill="none"
                  stroke={s.stroke}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
              {partial && lastFull >= 0 ? (
                <path
                  d={`M${x(lastFull)},${y(data[lastFull][s.key])}L${x(last)},${y(data[last][s.key])}`}
                  fill="none"
                  stroke={s.stroke}
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              ) : null}
            </g>
          ))}

          {SERIES.map((s) =>
            data.map((d, i) => (
              <circle
                key={`${s.key}-${d.key}`}
                cx={x(i)}
                cy={y(d[s.key])}
                r={focusI === i ? 5 : 3.5}
                fill={d.inProgress ? 'var(--color-card)' : s.stroke}
                stroke={d.inProgress ? s.stroke : 'var(--color-card)'}
                strokeWidth={2}
              />
            )),
          )}

          {!narrow && !hidden
            ? (
                [
                  [BY_KEY.received, yrLbl - lift],
                  [BY_KEY.paid, ypLbl - lift],
                ] as const
              ).map(([s, yy]) => (
                <text
                  key={`lbl-${s.key}`}
                  x={x(last) + 10}
                  y={yy + 4}
                  fill="var(--color-soft)"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {formatBRLShort(data[last][s.key])}
                </text>
              ))
            : null}

          <rect
            x={padL}
            y={padT}
            width={innerW}
            height={innerH}
            fill="transparent"
            className={open ? 'cursor-pointer' : undefined}
            onPointerMove={(event) => {
              const { px } = svgPoint(event)
              const i = nearestI(px)
              setFocusI(i)
              show(event.clientX, event.clientY, tip(data[i]))
            }}
            onPointerLeave={clear}
            onClick={
              open
                ? (event) => {
                    const { px, py } = svgPoint(event)
                    const i = nearestI(px)
                    const d = data[i]
                    const key: SeriesKey =
                      Math.abs(py - y(d.received)) <= Math.abs(py - y(d.paid)) ? 'received' : 'paid'
                    openDetail(open(d, key))
                  }
                : undefined
            }
          />

          {(['received', 'paid'] as const).map((key) =>
            data.map((d, i) => {
              const s = BY_KEY[key]
              const to = open?.(d, key)
              const activate = () => {
                if (to) openDetail(to)
              }
              return (
                <circle
                  key={`hit-${key}-${d.key}`}
                  cx={x(i)}
                  cy={y(d[key])}
                  r={12}
                  tabIndex={0}
                  role={to ? 'button' : 'img'}
                  aria-label={`${d.full}: ${s.label} ${formatBRL(d[key])}${to ? '. Clique para ver as contas' : ''}`}
                  {...(to ? { [FICHA_ATTR]: refKey(to) } : {})}
                  fill="transparent"
                  className="pointer-events-none outline-none focus-visible:stroke-ring"
                  strokeWidth={1}
                  onFocus={(event) => {
                    setFocusI(i)
                    const r = event.currentTarget.getBoundingClientRect()
                    show(r.right, r.bottom, tip(d))
                  }}
                  onBlur={clear}
                  onKeyDown={(event: KeyboardEvent<SVGCircleElement>) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      activate()
                    }
                  }}
                />
              )
            }),
          )}
        </svg>
      ) : null}
      {tipNode}
    </div>
  )
}
