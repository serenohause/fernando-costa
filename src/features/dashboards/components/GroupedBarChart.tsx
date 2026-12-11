import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { FICHA_ATTR, refKey, useOpenDetail, type DetailRef } from '@/components/shared/detail-window'
import { axisTicks, formatBRL, formatBRLShort, type MonthPoint } from '../overview'
import { TipHint, TipRow, TipSeparator, TipTitle, usePanelTip } from './PanelTip'

/*
  O GRÁFICO DE BARRAS AGRUPADAS DOS PAINÉIS — o `drawChart` de
  prototypes/paineis.html em React, com as séries por parâmetro como o `CHARTS`
  de lá: "Fluxo de caixa" (Recebido x Pago, com a linha "Resultado" no balão) e
  "Ganho x perdido" (sem linha extra).

  SVG À MÃO, E NÃO RECHARTS: o desenho aprovado é específico (barras de no máximo
  16px com só o topo arredondado, coluna inteira destacável por mouse e teclado,
  tooltip com a linha "Resultado", eixo R$ abreviado em passo "redondo"), e cada
  um desses pontos seria uma customização do recharts brigando com o padrão
  dele. O cálculo de escala é o do protótipo, linha a linha.

  As cores são tokens do tema: série principal --chart-sky, série de contraste
  --chart-slate. Verde e vermelho não aparecem — são STATUS.

  BARRA CLICÁVEL (`open`, prototypes/janelas.html): cada SÉRIE da coluna vira um
  alvo — a fatia da coluna onde a barra mora, da base ao topo do gráfico, para
  a barra baixa (ou zero) continuar clicável. Clique, Enter ou Espaço abrem o
  recorte daquela barra na janela de detalhe (Recebido de novembro, Pago de
  novembro). Cada alvo é um botão no Tab, com o mês, a série e o valor no
  rótulo; o foco acende a coluna como o hover e contorna a fatia focada. Sem
  `open` o gráfico é o de antes (o "Ganho x perdido" do Comercial).
*/
export type BarSeries<T> = {
  key: string
  label: string
  /* `var(--color-chart-sky)` — o preenchimento da barra. */
  fill: string
  /* `bg-chart-sky` — o quadradinho do balão. */
  swatch: string
  value: (point: T) => number
}

function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

export default function GroupedBarChart<T extends MonthPoint>({
  data,
  series,
  extra,
  open,
  openHint,
}: {
  data: T[]
  series: BarSeries<T>[]
  /* A linha abaixo do separador no balão ("Resultado"), quando houver. */
  extra?: (point: T) => { label: string; value: string }
  /* O recorte que cada barra abre; sem isto, as barras não clicam. */
  open?: (point: T, seriesKey: string) => DetailRef
  /* O fim do rótulo de cada alvo e da dica do balão ("ver as contas"). */
  openHint?: string
}) {
  const openDetail = useOpenDetail()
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
  const max = Math.max(0, ...data.flatMap((d) => series.map((s) => s.value(d))))
  const ticks = axisTicks(max, 4)
  const top = ticks[ticks.length - 1]
  const y = (v: number) => padT + innerH - (v / top) * innerH
  const band = data.length > 0 ? innerW / data.length : 0
  const barW = Math.max(6, Math.min(16, band / 5))
  const gap = 3
  const groupW = barW * series.length + gap * (series.length - 1)

  return (
    <div ref={boxRef} className="relative w-full" style={{ height: W > 0 ? undefined : H }}>
      {W > 0 ? (
        <svg
          width={W}
          height={H}
          role="img"
          aria-label={`${series.map((s) => s.label).join(' e ')} por mês`}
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
              series.map((s) => `${s.label} ${formatBRL(s.value(d))}`).join(', ')
            return (
              <g
                key={d.key}
                tabIndex={open ? undefined : 0}
                aria-label={open ? undefined : label}
                role={open ? 'group' : undefined}
                className="group outline-none"
                {...bind(() => (
                  <>
                    <TipTitle>{d.full}</TipTitle>
                    {series.map((s) => (
                      <TipRow
                        key={s.key}
                        swatch={s.swatch}
                        label={s.label}
                        value={formatBRL(s.value(d))}
                      />
                    ))}
                    {extra ? (
                      <>
                        <TipSeparator />
                        <TipRow label={extra(d).label} value={extra(d).value} />
                      </>
                    ) : null}
                    {open && openHint ? <TipHint>Clique numa barra para {openHint}</TipHint> : null}
                  </>
                ))}
              >
                <rect
                  x={padL + band * i + 2}
                  y={padT}
                  width={Math.max(0, band - 4)}
                  height={innerH}
                  rx={4}
                  className="fill-transparent group-hover:fill-muted group-focus:fill-muted group-focus:stroke-ring group-focus-within:fill-muted"
                  strokeWidth={1}
                />
                {series.map((s, k) => {
                  const v = s.value(d)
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
                {open
                  ? series.map((s, k) => {
                      const to = open(d, s.key)
                      const slot = Math.max(0, band - 4) / series.length
                      const activate = () => openDetail(to)
                      return (
                        <rect
                          key={`hit-${s.key}`}
                          role="button"
                          tabIndex={0}
                          aria-label={`${d.full}: ${s.label} ${formatBRL(s.value(d))}${openHint ? `. Clique para ${openHint}` : ''}`}
                          {...{ [FICHA_ATTR]: refKey(to) }}
                          x={padL + band * i + 2 + slot * k}
                          y={padT}
                          width={slot}
                          height={innerH}
                          rx={4}
                          onClick={activate}
                          onKeyDown={(event: KeyboardEvent<SVGRectElement>) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              activate()
                            }
                          }}
                          className="cursor-pointer fill-transparent outline-none focus-visible:stroke-ring"
                          strokeWidth={1}
                        />
                      )
                    })
                  : null}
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
