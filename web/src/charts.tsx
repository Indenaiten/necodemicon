import { useId, useRef, useState, type ReactNode } from 'react'

/** Paleta categórica en orden fijo (validada para daltonismo). */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']

const niceMax = (v: number) => {
  if (v <= 0) return 4
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  for (const m of [1, 2, 2.5, 4, 5, 8, 10]) if (m * p >= v) return m * p
  return 10 * p
}
const ticksFor = (max: number) => [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f * 100) / 100)

type Series = { name: string; color: string; values: number[]; dashed?: boolean; area?: boolean }

function Legend({ series }: { series: { name: string; color: string; dashed?: boolean }[] }) {
  if (series.length < 2) return null
  return (
    <div className="chart-legend">
      {series.map((s) => (
        <span key={s.name}>
          <svg width="18" height="10" aria-hidden="true">
            <line
              x1="1"
              x2="17"
              y1="5"
              y2="5"
              stroke={s.color}
              strokeWidth={s.dashed ? 2 : 3}
              strokeDasharray={s.dashed ? '4 3' : undefined}
              strokeLinecap="round"
            />
          </svg>
          {s.name}
        </span>
      ))}
    </div>
  )
}

export function ChartCard({
  title,
  subtitle,
  children,
  table,
}: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  table?: { head: string[]; rows: (string | number)[][] }
}) {
  const [showTable, setShowTable] = useState(false)
  return (
    <section className="chart-card">
      <header>
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="muted small">{subtitle}</p>}
        </div>
        {table && (
          <button type="button" className="link small" onClick={() => setShowTable(!showTable)} aria-pressed={showTable}>
            {showTable ? 'Ver gráfico' : 'Ver tabla'}
          </button>
        )}
      </header>
      {showTable && table ? (
        <div className="table-wrap small-table" role="region" aria-label={title} tabIndex={0}>
          <table>
            <thead>
              <tr>
                {table.head.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  )
}

/** Líneas (y áreas apiladas opcionales) con cruceta y tooltip. */
export function LineChart({
  labels,
  series,
  height = 220,
  stacked,
  unit = '',
}: {
  labels: string[]
  series: Series[]
  height?: number
  stacked?: boolean
  unit?: string
}) {
  const W = 640,
    H = height,
    m = { l: 36, r: 12, t: 10, b: 26 }
  const iw = W - m.l - m.r,
    ih = H - m.t - m.b
  const n = labels.length
  const stack = stacked
    ? series.map((_, k) => labels.map((_, i) => series.slice(0, k + 1).reduce((s, x) => s + (Number.isFinite(x.values[i]) ? x.values[i] : 0), 0)))
    : series.map((s) => s.values)
  const max = niceMax(Math.max(0, ...stack.flat().filter(Number.isFinite)))
  const X = (i: number) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw)
  const Y = (v: number) => m.t + ih - (v / max) * ih
  const [hover, setHover] = useState<number | null>(null)
  const ref = useRef<SVGSVGElement>(null)
  const id = useId()
  const path = (vals: number[]) => {
    let d = ''
    let pen = false
    vals.forEach((v, i) => {
      if (!Number.isFinite(v)) return (pen = false)
      d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)
      pen = true
    })
    return d
  }
  const inspect = (clientX: number) => {
    if (!n || !ref.current) return
    const bounds = ref.current.getBoundingClientRect()
    const px = ((clientX - bounds.left) / bounds.width) * W
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1)))))
  }
  const every = Math.ceil(n / 8)
  return (
    <div className="chart">
      <Legend series={series} />
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={id}
        onPointerMove={e => inspect(e.clientX)}
        onPointerDown={e => inspect(e.clientX)}
        onPointerLeave={e => { if (e.pointerType === 'mouse') setHover(null) }}
      >
        <title id={id}>{series.map((s) => s.name).join(', ')}</title>
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="chart-gridline" x1={m.l} x2={W - m.r} y1={Y(t)} y2={Y(t)} />
            <text className="chart-axis" x={m.l - 6} y={Y(t) + 4} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          (i % every === 0 && n - 1 - i >= every * 0.6) || i === n - 1 ? (
            <text key={i} className="chart-axis" x={X(i)} y={H - 6} textAnchor="middle">
              {l}
            </text>
          ) : null,
        )}
        {stacked &&
          [...series].reverse().map((s, rk) => {
            const k = series.length - 1 - rk
            const top = stack[k]
            const bottom = k ? stack[k - 1] : labels.map(() => 0)
            const d =
              top.map((v, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(v)).join('') +
              bottom
                .map((v, i) => [i, v] as const)
                .reverse()
                .map(([i, v]) => 'L' + X(i) + ' ' + Y(v))
                .join('') +
              'Z'
            return <path key={s.name} d={d} fill={s.color} opacity={0.85} stroke="var(--surface)" strokeWidth={1.5} />
          })}
        {!stacked &&
          series.map((s) => (
            <path
              key={s.name}
              d={path(s.values)}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? '5 4' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        {hover !== null && (
          <g>
            <line className="chart-cross" x1={X(hover)} x2={X(hover)} y1={m.t} y2={m.t + ih} />
            {!stacked &&
              series.map((s) =>
                Number.isFinite(s.values[hover]) ? (
                  <circle key={s.name} cx={X(hover)} cy={Y(s.values[hover])} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                ) : null,
              )}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(X(hover) / W) * 100}%` }}>
          <strong>{labels[hover]}</strong>
          {series.map((s) =>
            Number.isFinite(s.values[hover]) ? (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}: {s.values[hover]}
                {unit}
              </span>
            ) : null,
          )}
        </div>
      )}
    </div>
  )
}

/** Barras agrupadas verticales. */
export function BarChart({ labels, series, height = 220 }: { labels: string[]; series: Series[]; height?: number }) {
  const W = 640,
    H = height,
    m = { l: 36, r: 12, t: 10, b: 30 }
  const iw = W - m.l - m.r,
    ih = H - m.t - m.b
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)))
  const band = iw / Math.max(1, labels.length)
  const bw = Math.min(28, (band * 0.7) / series.length)
  const Y = (v: number) => m.t + ih - (v / max) * ih
  const [hover, setHover] = useState<number | null>(null)
  return (
    <div className="chart">
      <Legend series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(', ')} onPointerLeave={e => { if (e.pointerType === 'mouse') setHover(null) }}>
        {ticksFor(max).map((t) => (
          <g key={t}>
            <line className="chart-gridline" x1={m.l} x2={W - m.r} y1={Y(t)} y2={Y(t)} />
            <text className="chart-axis" x={m.l - 6} y={Y(t) + 4} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const cx = m.l + band * i + band / 2
          const x0 = cx - (bw * series.length + 2 * (series.length - 1)) / 2
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={m.l + band * i} y={m.t} width={band} height={ih} fill={hover === i ? 'var(--hover)' : 'transparent'} />
              {series.map((s, k) => {
                const v = s.values[i] ?? 0
                const h = Math.max(0, m.t + ih - Y(v))
                const x = x0 + k * (bw + 2)
                const r = Math.min(4, bw / 2, h)
                return v > 0 ? (
                  <path
                    key={s.name}
                    d={`M${x} ${m.t + ih}V${Y(v) + r}Q${x} ${Y(v)} ${x + r} ${Y(v)}H${x + bw - r}Q${x + bw} ${Y(v)} ${x + bw} ${Y(v) + r}V${m.t + ih}Z`}
                    fill={s.color}
                  />
                ) : null
              })}
              <text className="chart-axis" x={cx} y={H - 10} textAnchor="middle">
                {l.length > 14 ? l.slice(0, 13) + '…' : l}
              </text>
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${((m.l + band * hover + band / 2) / W) * 100}%` }}>
          <strong>{labels[hover]}</strong>
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}: {s.values[hover] ?? 0}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** Barras horizontales para distribuciones. */
export function HBars({ rows, color = SERIES[0] }: { rows: { label: ReactNode; value: number; color?: string; key: string }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="muted small">Sin datos.</p>
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="hbar-label">{r.label}</span>
          <span className="hbar-track">
            <span className="hbar" style={{ width: (r.value / max) * 100 + '%', background: r.color ?? color }} />
          </span>
          <span className="hbar-value">{r.value}</span>
        </li>
      ))}
    </ul>
  )
}
