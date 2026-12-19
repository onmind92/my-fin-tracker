import { useEffect, useState } from 'react'
import { ArrowUpRight, ChartPie, ShieldCheck, Trophy } from 'lucide-react'
import { api } from '../api/client'
import type { CapitalReport, WorthHistory } from '../api/types'
import { money } from '../lib/format'
import { locale, t } from '../lib/language'

const periods = [
  ['1m', 'Месяц'],
  ['3m', '3 месяца'],
  ['6m', '6 месяцев'],
  ['1y', 'Год'],
  ['all', 'Всё время'],
] as const
const colors = ['#047857', '#3b82f6', '#e9a23b', '#8b5cf6', '#0891b2', '#db6476', '#64748b']
const signed = (amount: number) => (amount > 0 ? '+' : '') + money(amount)
const day = (date: string, month = false) =>
  new Date(date).toLocaleDateString(locale(), {
    timeZone: 'UTC',
    day: month ? undefined : 'numeric',
    month: month ? 'long' : 'short',
    year: 'numeric',
  })
const tone = (amount: number) =>
  amount < 0 ? 'text-rose-700' : amount > 0 ? 'text-emerald-700' : 'text-slate-500'

function Allocation({ parts }: { parts: CapitalReport['parts'] }) {
  const rows = parts
    .filter((p) => !p.excluded && p.end_minor !== null && p.end_minor > 0)
    .sort((a, b) => b.end_minor! - a.end_minor!)
  const positive = rows.reduce((s, p) => s + p.end_minor!, 0)
  let cursor = 0
  const segments = []
  for (const [i, p] of rows.entries()) {
    const share = p.end_minor! / positive
    const start = cursor
    cursor += share * 100
    const color = colors[i % colors.length]
    segments.push({ ...p, color, share, stop: `${color} ${start}% ${cursor}%` })
  }
  return (
    <section className="card min-w-0 p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <ChartPie size={18} className="text-emerald-700" />
        {t('Структура капитала')}
      </h2>
      {!positive ? (
        <p className="mt-4 text-sm text-slate-500">{t('Нет положительных остатков')}</p>
      ) : (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-5">
          <div
            aria-hidden="true"
            className="grid size-36 shrink-0 place-items-center rounded-full"
            style={{
              background:
                segments.length === 1
                  ? segments[0].color
                  : `conic-gradient(${segments.map((p) => p.stop).join(',')})`,
            }}
          >
            <div className="grid size-24 place-content-center rounded-full bg-white text-center text-xs text-slate-500">
              <b className="text-xl tabular-nums text-forest">100%</b>
              {t('На сегодня')}
            </div>
          </div>
          <ul className="min-w-0 flex-[1_1_15rem] space-y-3">
            {segments.map((p, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 break-words">
                  {p.name}
                  <span className="block text-xs text-slate-500">{money(p.end_minor!)}</span>
                </span>
                <b className="tabular-nums">
                  {p.share.toLocaleString(locale(), { style: 'percent', maximumFractionDigits: 1 })}
                </b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {parts.some((p) => (p.end_minor ?? 0) < 0) && (
        <p className="mt-4 text-xs text-slate-500">
          {t('Доли рассчитаны по положительным остаткам. Отрицательные суммы учтены в общем капитале.')}
        </p>
      )}
    </section>
  )
}

function Sources({ r }: { r: CapitalReport }) {
  const lines = [
    ['Доходы за вычетом расходов', r.savings_minor],
    ['Изменение вложений', r.contributions_minor],
    ['Переоценка активов', r.revaluation_minor],
    ['Изменение состава', r.adjustments_minor],
  ] as const
  return (
    <section className="card min-w-0 p-5">
      <h2 className="font-bold">{t('Источники изменения')}</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex flex-wrap justify-between gap-1 text-slate-500">
          <dt>{t('На начало периода')}</dt>
          <dd>{money(r.opening_minor)}</dd>
        </div>
        {lines.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-1">
            <dt>{t(label)}</dt>
            <dd className={tone(value)}>{signed(value)}</dd>
          </div>
        ))}
        <div className="flex flex-wrap justify-between gap-1 border-t pt-3 font-semibold">
          <dt>{t('Изменение за период')}</dt>
          <dd>{signed(r.total_minor - r.opening_minor)}</dd>
        </div>
      </dl>
      <details className="mt-4 text-xs leading-relaxed text-slate-600">
        <summary className="cursor-pointer py-1 font-semibold text-emerald-800">
          {t('Как считается изменение')}
        </summary>
        <p>
          {t(
            'Переоценка — изменение стоимости за вычетом новых вложений, пока актив входит в капитал. Выплаты и комиссии отдельно к балансу не прибавляются.',
          )}
        </p>
        <p className="mt-1">
          {t(
            'В изменение состава входят начальные остатки, подключение и исключение активов, переводы за пределы активных счетов.',
          )}
        </p>
      </details>
    </section>
  )
}

function Comparison({
  parts,
  onAccounts,
  onAssets,
}: {
  parts: CapitalReport['parts']
  onAccounts: () => void
  onAssets: () => void
}) {
  return (
    <section className="card min-w-0 p-5">
      <h2 className="font-bold">{t('Сравнение за период')}</h2>
      <div className="grid gap-x-8 gap-y-3 xl:grid-cols-2">
        {[false, true].map((asset) => {
          const group = parts.filter((p) => p.asset === asset)
          return (
            <div key={String(asset)} className="min-w-0">
              <button
                onClick={asset ? onAssets : onAccounts}
                className="flex min-h-11 items-center gap-1 text-sm font-bold text-emerald-800"
              >
                {asset ? t('Активы') : t('Счета')}
                <ArrowUpRight size={15} />
              </button>
              {group.map((p, i) => (
                <div key={i} className="border-t border-slate-100 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-semibold">
                    <span className="min-w-0 break-words">{p.name}</span>
                    {p.end_minor === null ? (
                      <span className="text-xs text-slate-500">{t('В архиве')}</span>
                    ) : p.excluded ? (
                      <span className="text-xs text-slate-500">{t('Вне капитала')}</span>
                    ) : null}
                  </div>
                  <dl className="mt-1.5 flex flex-wrap justify-between gap-2 text-sm tabular-nums">
                    <div>
                      <dt className="text-xs text-slate-500">{t('На начало')}</dt>
                      <dd>{p.start_minor === null ? '—' : money(p.start_minor)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">{t('Сейчас')}</dt>
                      <dd>{p.end_minor === null ? '—' : money(p.end_minor)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">{t('Разница')}</dt>
                      {p.start_minor === null || p.end_minor === null ? (
                        <dd>—</dd>
                      ) : (
                        <dd className={tone(p.end_minor - p.start_minor)}>
                          {signed(p.end_minor - p.start_minor)}
                        </dd>
                      )}
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Reserve({ r }: { r: CapitalReport }) {
  const average = r.months ? r.expenses_minor / r.months : 0
  return (
    <section className="card min-w-0 p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <ShieldCheck size={18} className="text-emerald-700" />
        {t('Финансовая подушка')}
      </h2>
      <p className="mt-4 text-2xl font-bold text-forest">
        {average > 0
          ? `${(Math.max(0, r.liquid_minor) / average).toLocaleString(locale(), { maximumFractionDigits: 1 })} ${t('мес')}`
          : '—'}
      </p>
      <p className="mt-2 text-sm">
        {t('На картах, наличными и на накопительных счетах')} · <b>{money(r.liquid_minor)}</b>
      </p>
      {average > 0 && (
        <p className="mt-1 text-sm">
          {t('Средние расходы в месяц')} · <b>{money(Math.round(average))}</b>
        </p>
      )}
      <p className="mt-2 text-xs text-slate-500">
        {!r.months
          ? t('Пока нет полного месяца истории по счетам.')
          : !average
            ? t('За полные месяцы нет расходов для расчёта.')
            : `${t('Использовано полных месяцев:')} ${r.months}`}
      </p>
    </section>
  )
}

export default function CapitalPage({
  history,
  onAccounts,
  onAssets,
}: {
  history: WorthHistory
  onAccounts: () => void
  onAssets: () => void
}) {
  const [range, setRange] = useState('1m')
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ range: string; report?: CapitalReport }>()
  useEffect(() => {
    let active = true
    api.capital(range).then(
      (report) => {
        if (active) setResult({ range, report })
      },
      () => {
        if (active) setResult({ range })
      },
    )
    return () => {
      active = false
    }
  }, [range, history, retry])
  const r = result?.report
  if (!result || result.range !== range) return <p role="status">{t('Загрузка…')}</p>
  if (!r)
    return (
      <p role="alert">
        {t('Не удалось загрузить аналитику')}{' '}
        <button
          className="primary"
          onClick={() => {
            setResult(undefined)
            setRetry((v) => v + 1)
          }}
        >
          {t('Повторить')}
        </button>
      </p>
    )
  if (!r.peak)
    return (
      <section className="card p-6">
        <p>{t('Добавьте счёт или актив, чтобы увидеть структуру капитала.')}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="primary" onClick={onAccounts}>
            {t('Счета')}
          </button>
          <button className="primary" onClick={onAssets}>
            {t('Активы')}
          </button>
        </div>
      </section>
    )
  const delta = r.total_minor - r.opening_minor
  return (
    <div className="space-y-4 pb-4">
      <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-forest p-5 text-white sm:p-6">
        <div className="min-w-0">
          <h2 className="text-sm text-white/75">{t('Общий капитал')}</h2>
          <p className="my-1 break-words text-3xl font-bold tracking-tight tabular-nums">
            {money(r.total_minor)}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-white/80">
            <b
              className={`rounded-lg bg-white/10 px-2 py-1 text-sm ${delta < 0 ? 'text-rose-200' : 'text-emerald-200'}`}
            >
              {signed(delta)}
            </b>
            {day(r.from)} – {day(r.to)}
          </p>
        </div>
        <div
          role="group"
          aria-label={t('Период сравнения')}
          className="grid w-full grid-cols-5 gap-1 rounded-xl bg-black/15 p-1 sm:flex sm:w-auto"
        >
          {periods.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setRange(id)}
              aria-label={t(label)}
              aria-pressed={range === id}
              className={`min-h-11 rounded-lg text-xs font-semibold sm:px-3 ${range === id ? 'bg-white text-forest' : 'hover:bg-white/10'}`}
            >
              <span className="sm:hidden">{id.toUpperCase()}</span>
              <span className="hidden sm:inline">{t(label)}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="grid gap-4 xl:grid-cols-2">
        <Allocation parts={r.parts} />
        <Sources r={r} />
        <Reserve r={r} />
        <section className="card min-w-0 p-5">
          <h2 className="flex items-center gap-2 font-bold">
            <Trophy size={18} className="text-amber-600" />
            {t('Рекорды за всё время')}
          </h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex flex-wrap justify-between gap-1">
              <dt>
                {t('Максимальный капитал')}
                <span className="block text-xs text-slate-500">{day(r.peak.date)}</span>
              </dt>
              <dd className="font-bold">{money(r.peak.net_worth_minor)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-1 border-t border-slate-100 pt-3">
              <dt>
                {t('Лучший месяц')}
                <span className="block text-xs text-slate-500">
                  {r.best_month ? day(r.best_month.date, true) : t('Нужны остатки на конец двух месяцев')}
                </span>
              </dt>
              <dd className="font-bold">{r.best_month ? signed(r.best_month.net_worth_minor) : '—'}</dd>
            </div>
          </dl>
        </section>
      </div>
      <Comparison parts={r.parts} onAccounts={onAccounts} onAssets={onAssets} />
    </div>
  )
}
