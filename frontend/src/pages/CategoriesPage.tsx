import { useState } from 'react'
import { api } from '../api/client'
import type { Category, TransactionType } from '../api/types'
import { t } from '../lib/language'

export default function CategoriesPage({
  categories,
  onChanged,
}: {
  categories: Category[]
  onChanged: () => Promise<void>
}) {
  const [edit, setEdit] = useState<Category>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('🏷️')
  const [type, setType] = useState<TransactionType>('expense')
  function choose(item?: Category) {
    setEdit(item)
    setName(item?.name ?? '')
    setIcon(item?.icon ?? '🏷️')
    setType(item?.type ?? 'expense')
    setError('')
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await api.saveCategory({ name: name.trim(), type, icon: icon.trim() }, edit?.id)
      choose()
      await onChanged()
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'resource already exists'
          ? t('Такая категория уже есть')
          : t('Не удалось сохранить'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form onSubmit={submit} className="card space-y-4 p-5">
        <h2 className="font-bold">{edit ? t('Редактировать') : t('Новая категория')}</h2>
        <label className="block">
          <span className="label">{t('Тип')}</span>
          <select
            className="field"
            disabled={!!edit}
            value={type}
            onChange={(e) => setType(e.target.value as TransactionType)}
          >
            <option value="expense">{t('Расход')}</option>
            <option value="income">{t('Доход')}</option>
          </select>
        </label>
        <div className="flex gap-2">
          <label className="w-20">
            <span className="label">{t('Значок')}</span>
            <input className="field" value={icon} maxLength={12} onChange={(e) => setIcon(e.target.value)} />
          </label>
          <label className="min-w-0 flex-1">
            <span className="label">{t('Название')}</span>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1">
          {['🏠', '🚇', '🏋️', '🎓', '🐾', '☕', '🎁', '💼', '🩺', '🛒', '💳', '📱'].map((i) => (
            <button
              type="button"
              className="h-11 w-11 rounded-xl bg-slate-50 text-lg aria-pressed:bg-mint"
              aria-pressed={i === icon}
              key={i}
              onClick={() => setIcon(i)}
            >
              {i}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <button disabled={busy || !name.trim()} className="primary">
          {edit ? t('Сохранить') : t('Добавить')}
        </button>
        {edit && (
          <button type="button" disabled={busy} className="ml-4" onClick={() => choose()}>
            {t('Отмена')}
          </button>
        )}
      </form>
      <section className="card p-5">
        <h2 className="font-bold">{t('Мои категории')}</h2>
        <p className="my-3 text-sm text-slate-500">
          {t('Личные категории можно переименовать. Стандартные общие для всех.')}
        </p>
        {categories
          .filter((c) => c.user_id)
          .map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 border-t py-2">
              <div className="min-w-0 break-words">
                <p className="font-semibold">
                  {c.icon} {c.name}
                </p>
                <p className="text-xs text-slate-500">{c.type === 'expense' ? t('Расход') : t('Доход')}</p>
              </div>
              <button
                disabled={busy}
                className="rounded-xl bg-mint px-3 py-3 text-sm font-medium text-forest"
                onClick={() => {
                  choose(c)
                  document.querySelector('main')?.scrollTo(0, 0)
                  window.scrollTo(0, 0)
                }}
              >
                {t('Редактировать')}
              </button>
            </div>
          ))}
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">{t('Стандартные категории')}</summary>
          {categories
            .filter((c) => !c.user_id)
            .map((c) => (
              <p className="mt-2 text-sm" key={c.id}>
                {c.icon} {c.name} · {c.type === 'expense' ? t('Расход') : t('Доход')}
              </p>
            ))}
        </details>
      </section>
    </div>
  )
}
