import { useState } from 'react'
import { Table2, BarChart2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ChartDatum {
  label: string
  value: number
  sublabel?: string
  color?: string
}

function TableFallback({
  title,
  rows,
  valueLabel = 'Value',
}: {
  title: string
  rows: ChartDatum[]
  valueLabel?: string
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="min-w-full divide-y divide-border text-xs" aria-label={title}>
        <thead className="bg-surface-raised text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Category</th>
            <th className="px-3 py-2 text-right">{valueLabel}</th>
            {rows.some((r) => r.sublabel) && <th className="px-3 py-2 text-right">Details</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-surface">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="px-3 py-2 font-medium text-foreground">{r.label}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-metric text-foreground">
                {r.value}
              </td>
              {rows.some((row) => row.sublabel) && (
                <td className="px-3 py-2 text-right text-muted-foreground">{r.sublabel || '—'}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChartFrame({
  title,
  rows,
  valueLabel,
  children,
}: {
  title: string
  rows: ChartDatum[]
  valueLabel?: string
  children: React.ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-raised px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          {asTable ? <BarChart2 size={12} /> : <Table2 size={12} />}
          {asTable ? 'Chart view' : 'Data table'}
        </button>
      </div>
      {asTable ? <TableFallback title={title} rows={rows} valueLabel={valueLabel} /> : children}
    </div>
  )
}

const CHART_VARS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
]

export function BarChart({
  title,
  data,
  valueLabel = 'Count',
  unit = '',
}: {
  title: string
  data: ChartDatum[]
  valueLabel?: string
  unit?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <ChartFrame title={title} rows={data} valueLabel={valueLabel}>
      <div className="space-y-2.5" role="img" aria-label={title}>
        {data.map((d, idx) => {
          const pct = Math.max(d.value > 0 ? 4 : 0, Math.round((d.value / max) * 100))
          const fill = d.color || CHART_VARS[idx % CHART_VARS.length]
          return (
            <div key={d.label} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-foreground">{d.label}</span>
                <span className="shrink-0 font-semibold tabular-metric text-foreground">
                  {d.value}
                  {unit}
                  {d.sublabel ? (
                    <span className="ml-1 font-normal text-muted-foreground">({d.sublabel})</span>
                  ) : null}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: fill }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

export function FunnelChart({
  title,
  data,
}: {
  title: string
  data: ChartDatum[]
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <ChartFrame title={title} rows={data} valueLabel="Reached">
      <div className="space-y-3" role="img" aria-label={title}>
        {data.map((d, idx) => {
          const pct = Math.max(d.value > 0 ? 8 : 0, Math.round((d.value / max) * 100))
          const fill = d.color || CHART_VARS[idx % CHART_VARS.length]
          return (
            <div key={d.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">{d.label}</span>
                <span className="font-bold tabular-metric text-foreground">
                  {d.value}{' '}
                  {d.sublabel && (
                    <span className="font-normal text-muted-foreground">({d.sublabel})</span>
                  )}
                </span>
              </div>
              <div className="flex h-3.5 w-full justify-start overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: fill }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

export function LineSparkline({
  title,
  data,
  height = 80,
}: {
  title: string
  data: ChartDatum[]
  height?: number
}) {
  const w = 320
  const max = Math.max(1, ...data.map((d) => d.value))
  const min = Math.min(0, ...data.map((d) => d.value))
  const span = Math.max(1, max - min)
  const pts = data.map((d, i) => {
    const x = data.length <= 1 ? w / 2 : (i / (data.length - 1)) * (w - 20) + 10
    const y = height - ((d.value - min) / span) * (height - 20) - 10
    return { x, y, ...d }
  })
  const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  return (
    <ChartFrame title={title} rows={data}>
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full overflow-visible" role="img" aria-label={title}>
        <polyline
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {pts.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="var(--chart-1)" />
            <title>{`${p.label}: ${p.value}`}</title>
          </g>
        ))}
      </svg>
    </ChartFrame>
  )
}

export function RadarChart({
  title,
  data,
  maxValue = 5,
}: {
  title: string
  data: ChartDatum[]
  maxValue?: number
}) {
  const size = 220
  const cx = size / 2
  const cy = size / 2
  const r = 74
  const n = Math.max(3, data.length)

  const pointAt = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2
    return {
      x: cx + Math.cos(angle) * r * ratio,
      y: cy + Math.sin(angle) * r * ratio,
    }
  }

  const polygonPoints = data
    .map((d, idx) => {
      const pt = pointAt(idx, Math.min(1, Math.max(0, d.value / maxValue)))
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
    })
    .join(' ')

  return (
    <ChartFrame title={title} rows={data} valueLabel={`Score / ${maxValue}`}>
      <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-52 w-52" role="img" aria-label={title}>
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <polygon
            key={ring}
            fill="none"
            stroke="hsl(var(--border))"
            strokeWidth="1"
            points={Array.from({ length: n })
              .map((_, i) => {
                const pt = pointAt(i, ring)
                return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
              })
              .join(' ')}
          />
        ))}
        {data.map((d, i) => {
          const outer = pointAt(i, 1.18)
          const axis = pointAt(i, 1)
          return (
            <g key={d.label}>
              <line x1={cx} y1={cy} x2={axis.x} y2={axis.y} stroke="hsl(var(--border))" strokeWidth="1" />
              <text
                x={outer.x}
                y={outer.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="9"
                fill="hsl(var(--muted-foreground))"
              >
                {d.label.slice(0, 14)}
              </text>
            </g>
          )
        })}
        <polygon
          points={polygonPoints}
          fill="var(--chart-1)"
          fillOpacity="0.24"
          stroke="var(--chart-1)"
          strokeWidth="2"
        />
      </svg>
    </ChartFrame>
  )
}

export function HeatmapGrid({
  title,
  cells,
}: {
  title: string
  cells: { label: string; value: number }[]
}) {
  const max = Math.max(1, ...cells.map((c) => c.value))
  return (
    <ChartFrame title={title} rows={cells} valueLabel="Events">
      <div className="grid grid-cols-7 gap-1.5" role="img" aria-label={title}>
        {cells.map((c) => {
          const intensity = c.value / max
          return (
            <div
              key={c.label}
              title={`${c.label}: ${c.value}`}
              className={cn(
                'flex flex-col items-center justify-center rounded-lg border border-border px-1 py-2 text-[10px] font-semibold tabular-metric',
              )}
              style={{
                backgroundColor:
                  c.value === 0
                    ? 'hsl(var(--surface-raised))'
                    : `color-mix(in srgb, var(--chart-1) ${Math.round(18 + intensity * 62)}%, transparent)`,
              }}
            >
              <span className="truncate text-muted-foreground">{c.label}</span>
              <span className="text-foreground">{c.value}</span>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}
