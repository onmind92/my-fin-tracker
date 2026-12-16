import { t, locale } from '../lib/language'
import { useEffect, useState } from 'react'
import {
  ArrowDownUp,
  Check,
  ChevronRight,
  Clock3,
  Flag,
  FlaskConical,
  RefreshCw,
  ScanSearch,
  Timer,
  Undo2,
  Wallet,
} from 'lucide-react'
import { api } from '../api/client'
import type { AnalysisSource, AnomalyReport, ExpenseAlert, Transaction, Verdict } from '../api/types'
import { money } from '../lib/format'

const signals = {
  amount: {
    icon: ArrowDownUp,
    get title() {
      return t('Крупная покупка')
    },
    get detail() {
      return t('Сумма выше обычной для этой категории')
    },
    get feature() {
      return t('сумма')
    },
  },
  time: {
    icon: Clock3,
    get title() {
      return t('Необычное время')
    },
    get detail() {
      return t('Время покупки дальше от 14:30, чем обычно')
    },
    get feature() {
      return t('время суток')
    },
  },
  gap: {
    icon: Timer,
    get title() {
      return t('Быстрые покупки')
    },
    get detail() {
      return t('Интервал с предыдущим расходом короче обычного')
    },
    get feature() {
      return t('интервал между расходами')
    },
  },
}
const categories: Record<string, string> = {
  get Shopping() {
    return t('Покупки')
  },
  get Health() {
    return t('Здоровье')
  },
  get Entertainment() {
    return t('Развлечения')
  },
  get Food() {
    return t('Еда')
  },
  get Transport() {
    return t('Транспорт')
  },
}
const labels = {
  get normal() {
    return t('Обычная покупка')
  },
  get night() {
    return t('Покупка ночью')
  },
  get spike() {
    return t('Скачок суммы')
  },
  get repeat() {
    return t('Повтор покупки')
  },
}
const verdicts = {
  get pending() {
    return t('К проверке')
  },
  get expected() {
    return t('Ожидаемые')
  },
  get unusual() {
    return t('Необычные')
  },
}
const decimal = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 4 })

export default function AnomaliesPage({
  timezone,
  transactions,
}: {
  timezone: string
  transactions: Transaction[]
}) {
  const [source, setSource] = useState<AnalysisSource>('ledger')
  const [revision, setRevision] = useState(0)
  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-200/60 p-1 text-sm font-medium">
          {(['ledger', 'demo'] as const).map((key) => {
            const Icon = key === 'ledger' ? Wallet : FlaskConical
            return (
              <button
                key={key}
                aria-pressed={key === source}
                onClick={() => setSource(key)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2.5 ${source === key ? 'bg-white text-forest shadow-sm' : 'text-slate-600'}`}
              >
                <Icon size={16} />
                {key === 'ledger' ? t('Мои расходы') : t('Демо')}
              </button>
            )
          })}
        </div>
        <button
          onClick={() => setRevision((n) => n + 1)}
          className="flex items-center gap-2 p-2 text-sm text-emerald-800"
          aria-label={t('Обновить анализ')}
        >
          <RefreshCw size={16} />
          <span className="hidden sm:inline">{t('Обновить')}</span>
        </button>
      </div>
      <Review
        key={source + revision}
        source={source}
        timezone={source === 'demo' ? 'UTC' : timezone}
        transactions={transactions}
        service={api}
        onDemo={() => setSource('demo')}
      />
    </>
  )
}

type ReviewProps = {
  source: AnalysisSource
  timezone: string
  transactions?: Transaction[]
  service: Pick<typeof api, 'anomalies' | 'review'>
  onDemo: () => void
}

export function Review({ source, timezone, transactions, onDemo, service }: ReviewProps) {
  const [data, setData] = useState<AnomalyReport>()
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Verdict>('pending')
  const [selection, select] = useState('')
  const [saving, setSaving] = useState(false)
  const demo = source === 'demo'
  useEffect(() => {
    let active = true
    service
      .anomalies(source)
      .then((result) => {
        if (active) {
          setData(result)
          setError('')
        }
      })
      .catch(() => {
        if (active) setError(t('Не удалось получить расходы. Обновите анализ.'))
      })
    return () => {
      active = false
    }
  }, [source, transactions, service])

  async function review(item: ExpenseAlert, verdict: Verdict) {
    setSaving(true)
    setError('')
    try {
      await service.review(source, item, verdict)
      setData(
        (prev) =>
          prev && {
            ...prev,
            alerts: prev.alerts.map((row) =>
              row.id === item.id && row.version === item.version ? { ...row, feedback: verdict } : row,
            ),
          },
      )
      select('')
    } catch {
      setError(t('Отметка не сохранена. Обновите анализ и повторите попытку.'))
    } finally {
      setSaving(false)
    }
  }

  if (!data)
    return (
      <p role="status" className="card p-6 text-sm">
        {error || t('Анализируем расходы…')}
      </p>
    )
  const visible = data.alerts.filter((row) => row.feedback === filter)
  const current = visible.find((row) => row.id === selection) ?? visible[0]
  const reviewed = data.alerts.filter((row) => row.feedback !== 'pending').length
  const time = new Intl.DateTimeFormat(locale(), {
    timeZone: timezone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  const category = (item: ExpenseAlert) =>
    Object.hasOwn(categories, item.category) ? categories[item.category] : item.category
  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}
      <section className="grid gap-6 rounded-2xl bg-forest p-5 text-white sm:p-6 md:grid-cols-[1.3fr_1fr] md:items-center">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-emerald-200">
            {demo ? t('Синтетические данные · UTC') : t('Последние 30 дней')}
          </p>
          <h2 className="text-xl font-semibold">
            {demo ? t('Z-score и Isolation Forest') : t('Проверка по Z-score')}
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-emerald-50/80">
            {demo
              ? t(
                  'Готовый расчёт двух моделей на одних покупках. Выберите расход, чтобы сравнить оценки и узнать исходную метку.',
                )
              : t(
                  'Сравниваем сумму, время и интервал между покупками с предыдущими 180 днями. Порог сигнала — 3 стандартных отклонения.',
                )}
          </p>
        </div>
        <div>
          <div className="grid grid-cols-3 gap-2">
            {[
              [data.checked, t('Расходы')],
              [data.alerts.length, t('Сигналы')],
              [reviewed, t('Проверено')],
            ].map(([value, label]) => (
              <div key={label} className="min-w-0">
                <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
                <p className="mt-1 text-xs text-emerald-100">{label}</p>
              </div>
            ))}
          </div>
          <div
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-label={t('Проверено сигналов')}
            aria-valuenow={reviewed}
            aria-valuemax={data.alerts.length || 1}
          >
            <div
              className="h-full bg-emerald-300"
              style={{ width: (100 * reviewed) / (data.alerts.length || 1) + '%' }}
            />
          </div>
        </div>
      </section>
      {!demo && data.checked > data.eligible && (
        <p className="text-sm text-slate-600">
          {t('Расходов с достаточной историей —')} {data.eligible} {t('из')} {data.checked}
          {t(
            '. Для суммы нужны 10 прошлых покупок в категории, для времени или интервала — 20 наблюдений с разбросом.',
          )}
        </p>
      )}
      {!data.alerts.length ? (
        <section className="card px-6 py-12 text-center">
          <ScanSearch size={30} className="mx-auto mb-4 text-emerald-700" />
          <h2 className="text-lg font-semibold">
            {!data.checked
              ? t('За 30 дней расходов нет')
              : !data.eligible
                ? t('Недостаточно истории')
                : t('Отклонений выше порога нет')}
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
            {t('Посмотрите, как две модели оценивают покупки на синтетических данных.')}
          </p>
          <button
            onClick={onDemo}
            className="mt-5 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white"
          >
            {t('Открыть демо')}
          </button>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(verdicts) as Verdict[]).map((key) => (
              <button
                key={key}
                disabled={saving}
                onClick={() => {
                  setFilter(key)
                  select('')
                }}
                aria-pressed={filter === key}
                className={`rounded-lg border px-3 py-2 text-xs font-medium sm:text-sm ${filter === key ? 'border-emerald-800 bg-mint text-forest' : 'border-slate-200 bg-white text-slate-600'}`}
              >
                {verdicts[key]} · {data.alerts.filter((row) => row.feedback === key).length}
              </button>
            ))}
          </div>
          {!current ? (
            <div className="card p-8 text-center text-sm text-slate-600">
              {filter === 'pending' ? t('Все сигналы проверены') : t('Здесь пока нет отмеченных покупок')}
            </div>
          ) : (
            <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.05fr]">
              <section
                aria-label={t('Список сигналов')}
                className="card max-h-[570px] min-w-0 divide-y divide-slate-100 overflow-y-auto"
              >
                {visible.map((item) => {
                  const signal = signals[item.reason]
                  const z = item.score > data.threshold
                  const Icon = z ? signal.icon : ScanSearch
                  return (
                    <button
                      key={item.id}
                      disabled={saving}
                      aria-pressed={item === current}
                      onClick={() => {
                        select(item.id)
                        if (!window.matchMedia('(min-width:1280px)').matches)
                          document.getElementById('review-detail')?.scrollIntoView({ block: 'start' })
                      }}
                      className={`flex w-full items-center gap-3 border-l-[3px] p-4 text-left ${item === current ? 'border-emerald-700 bg-emerald-50' : 'border-transparent hover:bg-slate-50'}`}
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-mint text-emerald-800">
                        <Icon size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {item.description || category(item)}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          {time.format(new Date(item.occurred_at))}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm font-semibold">{money(item.amount_minor)}</span>
                        <span className="text-xs text-slate-600">
                          {z ? signal.title : 'Isolation Forest'}
                        </span>
                      </span>
                      <ChevronRight className="hidden text-slate-400 sm:block" size={16} />
                    </button>
                  )
                })}
              </section>
              <article id="review-detail" className="card min-w-0 scroll-mt-4 p-5 sm:p-6">
                <p className="text-sm text-slate-500">
                  {category(current)} · {time.format(new Date(current.occurred_at))} {timezone}
                </p>
                <h2 className="my-2 text-2xl font-bold">{money(current.amount_minor)}</h2>
                {current.description && (
                  <p className="break-words text-sm text-slate-600">{current.description}</p>
                )}
                <Gauge name="Z-score" value={current.score} limit={data.threshold} />
                <p className="mt-2 text-sm text-slate-600">
                  {signals[current.reason].detail}
                  {t('. Максимальное отклонение —')} {decimal(current.score)} σ.
                </p>
                {current.forest_score !== undefined && data.forest_threshold !== undefined && (
                  <>
                    <Gauge
                      name="Isolation Forest"
                      value={current.forest_score}
                      limit={data.forest_threshold}
                    />
                    <ForestExplanation item={current} />
                  </>
                )}
                {current.label && (
                  <details key={current.id} className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                    <summary className="cursor-pointer font-medium">{t('Метка генератора')}</summary>
                    <p className="mt-2">{labels[current.label]}</p>
                  </details>
                )}
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="mb-3 text-sm font-semibold">
                    {filter === 'pending'
                      ? t('Вы ожидали этот расход?')
                      : filter === 'expected'
                        ? t('Отмечено как ожидаемый расход')
                        : t('Отмечено как необычный расход')}
                  </p>
                  <div className="flex flex-wrap gap-2 text-sm font-medium disabled:opacity-50">
                    {filter === 'pending' ? (
                      <>
                        <button
                          disabled={saving}
                          onClick={() => void review(current, 'expected')}
                          className="flex items-center gap-2 rounded-xl bg-forest px-4 py-3 text-white"
                        >
                          <Check size={16} />
                          {t('Ожидаемый')}
                        </button>
                        <button
                          disabled={saving}
                          onClick={() => void review(current, 'unusual')}
                          className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3"
                        >
                          <Flag size={16} />
                          {t('Необычный')}
                        </button>
                      </>
                    ) : (
                      <button
                        disabled={saving}
                        onClick={() => void review(current, 'pending')}
                        className="flex items-center gap-2 rounded-xl border px-4 py-3"
                      >
                        <Undo2 size={16} />
                        {t('Вернуть к проверке')}
                      </button>
                    )}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    {t('Отметки сохраняются только в вашем списке проверки.')}
                  </p>
                </div>
              </article>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Gauge({ name, value, limit }: { name: string; value: number; limit: number }) {
  const width = Math.min(100, Math.max(0, (value / limit) * 75))
  const above = value > limit
  return (
    <div className="mt-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1 text-sm">
        <strong>{name}</strong>
        <span className={above ? 'font-semibold text-amber-800' : 'text-slate-600'}>
          {decimal(value)} · {above ? t('Выше порога') : t('В пределах порога')}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${above ? 'bg-amber-500' : 'bg-emerald-600'}`}
          style={{ width: width + '%' }}
        />
        <span className="absolute -top-1 left-3/4 h-4 w-0.5 bg-ink" />
      </div>
      <p className="mt-2 text-right text-xs text-slate-500">
        {t('Порог')} {decimal(limit)}
      </p>
    </div>
  )
}

function ForestExplanation({ item }: { item: ExpenseAlert }) {
  if (!item.forest_reason || !item.forest_drop) return null
  return (
    <p className="mt-2 text-sm leading-relaxed text-slate-600">
      {t('Если заменить признак «')}
      {signals[item.forest_reason].feature}
      {t('» его средним значением, оценка снизится на')} {decimal(item.forest_drop)}
      {t('. Это самое большое снижение из трёх проверенных.')}
    </p>
  )
}
