import { useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { t, locale } from '../lib/language'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { NetWorthPoint, WorthPart } from '../api/types'
import { money } from '../lib/format'

const ranges = [
  ['1m', '1M'],
  ['3m', '3M'],
  ['6m', '6M'],
  ['1y', '1Y'],
  ['all', 'ALL'],
] as const
const axisWidth = 58
const margin = { top: 10, right: 10, left: 0, bottom: 0 }

function formatDay(value: string, short = false) {
  return new Date(value).toLocaleDateString(locale(), {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: short ? undefined : 'numeric',
  })
}

function Breakdown({ parts, day }: { parts: WorthPart[]; day: string }) {
  const rows = parts.flatMap(({ name, asset, changes }) => {
    for (let i = changes.length - 1; i >= 0; i--) {
      const c = changes[i]
      if (c.date <= day) return c.archived ? [] : [{ ...c, name, asset }]
    }
    return []
  })
  return (
    <section aria-label={t('Состав капитала')} className="mt-3 border-t border-slate-100 pt-4">
      <h3 className="font-semibold">{t('Состав капитала')}</h3>
      {!rows.length && <p className="py-2 text-sm text-slate-500">{t('На эту дату нет данных')}</p>}
      <div className="grid gap-x-7 gap-y-3 sm:grid-cols-2">
        {[false, true].map((asset) => {
          const group = rows.filter((r) => r.asset === asset)
          if (!group.length) return null
          return (
            <div key={String(asset)} className="min-w-0">
              <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {asset ? t('Активы') : t('Счета')}
              </h4>
              <dl className="divide-y divide-slate-100">
                {group.map((row, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm"
                  >
                    <dt className="min-w-0 break-words">
                      {row.name}
                      {asset && (
                        <span className="block text-xs text-slate-500">
                          {t('Дата оценки')} · {formatDay(row.date)}
                        </span>
                      )}
                    </dt>
                    <dd className={row.excluded ? 'text-right text-slate-500' : 'font-semibold tabular-nums'}>
                      {money(row.value_minor)}
                      {row.excluded && <span className="block text-xs">{t('Вне капитала')}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function NetWorthChart({
  data,
  parts,
  range,
  onRangeChange,
}: {
  data: NetWorthPoint[]
  parts?: WorthPart[]
  range: string
  onRangeChange: (range: string) => void
}) {
  const [selected, setSelected] = useState('')
  const last = data.length - 1
  const index = selected ? data.findIndex((p) => p.date === selected) : -1
  const position = index < 0 ? last : index
  const point = data[position]
  function select(i: number) {
    const clamped = Math.max(0, Math.min(last, i))
    setSelected(clamped === last ? '' : data[clamped].date)
  }
  function track(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width > 0) select(Math.round(((e.clientX - rect.left) * last) / rect.width))
  }
  return (
    <section className="card min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold">{t('История капитала')}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {parts && last > 0 ? t('Проведите по графику или выберите дату') : t('Баланс на конец периода')}
          </p>
        </div>
        <div className="flex rounded-lg bg-slate-100 p-1">
          {ranges.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={range === value}
              onClick={() => onRangeChange(value)}
              className={`rounded-md px-2.5 py-2 text-xs font-semibold ${range === value ? 'bg-white text-forest shadow-sm' : 'text-slate-500'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {point ? (
        <>
          {parts && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <output className="text-xl font-bold tabular-nums text-forest" aria-label={t('Общий капитал')}>
                {money(point.net_worth_minor)}
              </output>
              <div className="flex items-center rounded-xl bg-slate-50">
                <button
                  className="grid size-11 place-items-center disabled:opacity-30"
                  aria-label={t('На день раньше')}
                  disabled={position === 0}
                  onClick={() => select(position - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <label className="relative cursor-pointer rounded px-1 py-3 text-sm font-semibold focus-within:ring-2">
                  {formatDay(point.date)}
                  <input
                    aria-label={t('Дата на графике')}
                    type="date"
                    min={data[0].date}
                    max={data[last].date}
                    value={point.date}
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid) setSelected(e.target.value)
                    }}
                    className="absolute inset-0 w-full cursor-pointer opacity-0"
                  />
                </label>
                <button
                  className="grid size-11 place-items-center disabled:opacity-30"
                  aria-label={t('На день позже')}
                  disabled={position === last}
                  onClick={() => select(position + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
          <div className="relative h-52 w-full select-none sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={margin} accessibilityLayer={!parts}>
                <defs>
                  <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#059669" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                  tickFormatter={(v) => formatDay(v, true)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  width={axisWidth}
                  tickFormatter={(v) =>
                    new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(
                      v / 100,
                    )
                  }
                />
                {!parts && (
                  <Tooltip
                    formatter={(value) => money(Number(value))}
                    labelFormatter={(value) => formatDay(String(value))}
                  />
                )}
                <Area
                  type="linear"
                  dataKey="net_worth_minor"
                  stroke="#047857"
                  strokeWidth={2.5}
                  fill="url(#netWorthFill)"
                  isAnimationActive={false}
                />
                {parts && <ReferenceLine x={point.date} stroke="#059669" strokeDasharray="4 3" />}
                {parts && (
                  <ReferenceDot
                    x={point.date}
                    y={point.net_worth_minor}
                    r={5}
                    fill="#047857"
                    stroke="white"
                    strokeWidth={2}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
            {parts && last > 0 && (
              <div
                role="slider"
                tabIndex={0}
                aria-label={t('Дата на графике')}
                aria-valuemin={0}
                aria-valuemax={last}
                aria-valuenow={position}
                aria-valuetext={formatDay(point.date)}
                className="absolute inset-y-0 cursor-crosshair rounded focus-visible:ring-2 focus-visible:ring-emerald-500"
                style={{ left: axisWidth, right: margin.right, touchAction: 'pan-y pinch-zoom' }}
                onPointerDown={(e) => {
                  if (e.isPrimary) {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    track(e)
                  }
                }}
                onPointerMove={(e) => {
                  if (e.isPrimary && (e.buttons === 1 || e.pointerType === 'touch')) track(e)
                }}
                onKeyDown={(e) => {
                  const keys: Record<string, number> = {
                    ArrowLeft: position - 1,
                    ArrowRight: position + 1,
                    ArrowUp: position + 1,
                    ArrowDown: position - 1,
                    Home: 0,
                    End: last,
                  }
                  if (Object.hasOwn(keys, e.key)) {
                    e.preventDefault()
                    select(keys[e.key])
                  }
                }}
              />
            )}
          </div>
          {parts && <Breakdown parts={parts} day={point.date} />}
        </>
      ) : (
        <div className="grid h-40 place-items-center text-sm text-slate-500">
          {t('История появится после создания счёта')}
        </div>
      )}
    </section>
  )
}
