import { useEffect, useState } from 'react'
import { Plus, Pencil, TrendingUp } from 'lucide-react'
import { api } from '../api/client'
import type { Asset, Valuation, AssetInput } from '../api/types'
import { t, locale } from '../lib/language'
import { money } from '../lib/format'

type Amounts = Pick<Valuation, 'invested_minor' | 'value_minor' | 'payouts_minor' | 'fees_minor'>
const fields = {
  invested_minor: 'Вложено',
  value_minor: 'Текущая стоимость',
  payouts_minor: 'Выплаты',
  fees_minor: 'Комиссии',
} as const
const keys = Object.keys(fields) as (keyof Amounts)[]
const latest = (a: Asset) => a.history[a.history.length - 1]

function result(v: Amounts) {
  const gain = v.value_minor + v.payouts_minor - v.invested_minor - v.fees_minor
  const rate = v.invested_minor
    ? (gain / v.invested_minor).toLocaleString(locale(), { style: 'percent', maximumFractionDigits: 2 })
    : '—'
  return (
    <span className={gain < 0 ? 'text-rose-700' : 'text-emerald-700'}>
      {gain > 0 ? '+' : ''}
      {money(gain)} · {rate}
    </span>
  )
}
function minor(raw: string) {
  const value = raw.trim().replace(',', '.')
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(value))
    throw new Error(t('Введите сумму в рублях с точностью до копеек'))
  const [whole, fraction = ''] = value.split('.')
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (amount > 100_000_000_000_000) throw new Error(t('Слишком большая сумма'))
  return amount
}

function Editor({
  asset,
  onCancel,
  onSave,
}: {
  asset?: Asset
  onCancel: () => void
  onSave: (body: AssetInput) => Promise<void>
}) {
  const v = asset && latest(asset)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [archived, setArchived] = useState(v?.archived ?? false)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const read = (key: string) => String(form.get(key) ?? '').trim()
    setBusy(true)
    try {
      const amounts = {} as Amounts
      for (const key of keys) amounts[key] = minor(read(key))
      await onSave({
        ...amounts,
        name: read('name'),
        included: !archived && form.has('included'),
        archived,
        previous: v?.recorded_at,
      })
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'resource already exists'
          ? t('Оценка изменилась. Обновите страницу.')
          : e instanceof Error
            ? e.message
            : t('Не удалось сохранить'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card space-y-4 p-5" onSubmit={submit}>
      <h2 className="font-bold">{asset ? t('Обновить оценку') : t('Новый актив')}</h2>
      <label className="block">
        <span className="label">{t('Название')}</span>
        <input name="name" className="field" required maxLength={80} defaultValue={asset?.name} />
      </label>
      <p className="text-sm text-slate-500">
        {t('Укажите суммы за всё время, без вычета комиссий. Они заменят предыдущие значения.')}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {keys.map((key) => (
          <label key={key}>
            <span className="label">{t(fields[key])}, ₽</span>
            <input
              className="field"
              required
              inputMode="decimal"
              name={key}
              defaultValue={
                v ? String(v[key] / 100) : key === 'payouts_minor' || key === 'fees_minor' ? '0' : ''
              }
            />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-3 font-semibold">
        <input
          className="h-5 w-5 accent-forest"
          name="included"
          type="checkbox"
          disabled={archived}
          defaultChecked={v?.included}
        />
        {t('Включать в баланс')}
      </label>
      <p className="text-sm text-slate-500">
        {t('Если сумма уже есть на счёте, оставьте переключатель выключенным.')}
      </p>
      {asset && (
        <label className="flex items-center gap-3">
          <input
            className="h-5 w-5 accent-forest"
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
          />
          {t('В архиве')}
        </label>
      )}
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button disabled={busy} className="primary">
          {t('Сохранить')}
        </button>
        <button type="button" className="px-3" disabled={busy} onClick={onCancel}>
          {t('Отмена')}
        </button>
      </div>
    </form>
  )
}

export default function AssetsPage({ onChanged }: { onChanged: () => Promise<void> }) {
  const [assets, setAssets] = useState<Asset[]>()
  const [error, setError] = useState(false)
  const [edit, setEdit] = useState<Asset | null>()
  useEffect(() => {
    let active = true
    void api
      .assets()
      .then((data) => {
        if (active) setAssets(data)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [])
  async function save(body: AssetInput) {
    await api.saveAsset(body, edit?.id)
    setEdit(undefined)
    await Promise.all([
      onChanged(),
      api
        .assets()
        .then(setAssets)
        .catch(() => setError(true)),
    ])
  }
  if (error) return <p role="alert">{t('Обновите страницу для загрузки данных')}</p>
  if (!assets) return <p role="status">{t('Загрузка…')}</p>
  if (edit !== undefined)
    return <Editor asset={edit ?? undefined} onSave={save} onCancel={() => setEdit(undefined)} />
  const total = { value_minor: 0, invested_minor: 0, payouts_minor: 0, fees_minor: 0 }
  let included = 0
  for (const a of assets) {
    const v = latest(a)
    if (v.archived) continue
    for (const key of keys) total[key] += v[key]
    if (v.included) included += v.value_minor
  }
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <TrendingUp size={18} />
          {t('Стоимость портфеля')}
        </h2>
        <p className="break-words text-2xl font-bold tracking-tight">{money(total.value_minor)}</p>
        <p className="text-sm font-semibold">
          {t('Прибыль и доходность')} · {result(total)}
        </p>
        <p className="text-sm text-slate-500">
          {t('В общем капитале')} · {money(included)}
        </p>
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer">{t('Как считается доходность?')}</summary>
          <p className="mt-2">
            {t(
              'Прибыль = стоимость + выплаты − вложения − комиссии. Доходность = прибыль / вложения за весь период. При нулевых вложениях процент не определён.',
            )}
          </p>
        </details>
        <button onClick={() => setEdit(null)} className="primary">
          <Plus size={18} />
          {t('Новый актив')}
        </button>
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {assets.map((a) => {
          const v = latest(a)
          return (
            <article key={a.id} className="card min-w-0 space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="break-all font-bold">{a.name}</h3>
                <button
                  className="flex shrink-0 items-center gap-2 rounded-xl bg-mint px-3 py-3 text-sm font-semibold text-forest"
                  onClick={() => setEdit(a)}
                >
                  <Pencil size={15} />
                  {t('Обновить оценку')}
                </button>
              </div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {v.archived ? t('В архиве') : v.included ? t('В общем капитале') : t('Только в портфеле')}
              </p>
              <dl className="space-y-1 text-sm">
                {keys.map((k) => (
                  <div key={k} className="flex flex-wrap justify-between gap-x-3">
                    <dt>{t(fields[k])}</dt>
                    <dd className="font-semibold">{money(v[k])}</dd>
                  </div>
                ))}
              </dl>
              <p className="font-semibold">{result(v)}</p>
              <details>
                <summary className="cursor-pointer text-sm font-semibold">
                  {t('История')} · {a.history.length}
                </summary>
                {a.history
                  .slice()
                  .reverse()
                  .map((entry) => (
                    <div key={entry.recorded_at} className="mt-3 space-y-1 border-t pt-3 text-sm">
                      <p className="text-slate-500">
                        {new Date(entry.recorded_at).toLocaleString(locale())} ·{' '}
                        {entry.archived
                          ? t('В архиве')
                          : entry.included
                            ? t('В общем капитале')
                            : t('Только в портфеле')}
                      </p>
                      {keys.map((k) => (
                        <p key={k}>
                          {t(fields[k])} · {money(entry[k])}
                        </p>
                      ))}
                      {result(entry)}
                    </div>
                  ))}
              </details>
            </article>
          )
        })}
      </div>
    </div>
  )
}
