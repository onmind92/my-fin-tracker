import { t, locale } from '../lib/language'
import { useMemo, useState } from 'react'
import { FileUp, RotateCcw } from 'lucide-react'
import { api } from '../api/client'
import type {
  Account,
  Category,
  CSVCorrection,
  CSVMapping,
  CSVPreview,
  CSVPreviewRow,
  RestorePreview,
} from '../api/types'
import { money } from '../lib/format'

const columns = {
  date_column: 'Дата',
  amount_column: 'Сумма',
  type_column: 'Тип',
  description_column: 'Описание',
  category_column: 'Категория',
  debit_column: 'Списание',
  credit_column: 'Зачисление',
  currency_column: 'Валюта',
  status_column: 'Статус',
} as const
const statuses = {
  review: 'На проверку',
  new: 'Новая',
  possible_duplicate: 'Возможный дубль',
  invalid: 'Ошибка',
} as const
function issue(msg: string) {
  if (locale() !== 'ru-RU') return msg
  const errors: Record<string, string> = {
    'invalid date': 'Некорректная дата',
    'invalid amount': 'Некорректная сумма',
    'invalid column count': 'Число столбцов не совпадает',
    'expected RUB': 'Ожидается сумма в рублях',
    'unconfirmed status': 'Операция не подтверждена',
    'conflicting direction': 'Знак и тип не совпадают',
    'unknown direction': 'Неизвестный тип операции',
    'ambiguous debit/credit': 'Проверьте списание и зачисление',
    'missing or reused column': 'Столбец пропущен или используется дважды',
    'duplicate CSV header': 'Повторяется заголовок',
    'CSV needs column headers and data rows': 'Нужны заголовки и строки данных',
    'expected a CSV text file': 'Выберите текстовый файл CSV',
  }
  for (const [code, label] of Object.entries(errors)) if (msg.includes(code)) return msg.replace(code, label)
  return msg
}
const sections = {
  assets: 'Активы',
  accounts: 'Счета',
  transactions: 'Операции',
  transfers: 'Переводы',
  goals: 'Цели',
  templates: 'Шаблоны',
  recurring: 'Регулярные',
  budgets: 'Бюджеты',
} as const
function sectionName(key: string) {
  return Object.hasOwn(sections, key) ? t(sections[key as keyof typeof sections]) : key
}

export default function DataPage({
  categories,
  accounts,
  notify,
  onChanged,
  timezone,
}: {
  timezone: string
  categories: Category[]
  accounts: Account[]
  notify: (message: string) => void
  onChanged: () => Promise<void>
}) {
  const [csv, setCSV] = useState<CSVPreview>()
  const [mapping, setMapping] = useState<CSVMapping>({
    date_column: '',
    amount_column: '',
    type_column: '',
    description_column: '',
    category_column: '',
    account_id: accounts.filter((a) => a.is_active).length === 1 ? accounts.find((a) => a.is_active)!.id : '',
  })
  const [selected, setSelected] = useState<number[]>([])
  const [corrections, setCorrections] = useState<Record<number, CSVCorrection>>({})
  const [editing, setEditing] = useState<CSVCorrection & { index: number }>()
  const [restore, setRestore] = useState<RestorePreview>()
  const [busy, setBusy] = useState(false)
  const analyzed = useMemo(
    () => csv?.rows.filter((row): row is CSVPreviewRow => !Array.isArray(row)) || [],
    [csv],
  )
  const [problem, setProblem] = useState('')
  const chosen = new Set(selected)
  const totals = { income: 0, expense: 0 }
  for (const row of analyzed) if (chosen.has(row.index)) totals[row.type] += row.amount_minor
  function changeMapping(value: CSVMapping) {
    setEditing(undefined)
    setCorrections({})
    setProblem('')
    setMapping(value)
    setSelected([])
    setCSV((previous) => previous && { ...previous, rows: [], issues: [] })
  }
  function reportFailure(error: unknown) {
    setProblem(error instanceof Error ? issue(error.message) : t('Не удалось обработать файл'))
  }
  async function uploadCSV(file: File) {
    setBusy(true)
    setProblem('')
    setCSV(undefined)
    setEditing(undefined)
    setCorrections({})
    setSelected([])
    try {
      const value = await api.csvUpload(file)
      setCSV(value)
      setMapping((m) => ({ ...m, ...value.mapping, account_id: m.account_id }))
    } catch (error) {
      reportFailure(error)
    } finally {
      setBusy(false)
    }
  }
  async function analyze(edit?: CSVCorrection & { index: number }) {
    if (!csv) return
    setBusy(true)
    setProblem('')
    try {
      const updates = edit
        ? { ...corrections, [edit.index]: { type: edit.type, category_id: edit.category_id } }
        : corrections
      const value = await api.csvAnalyze(csv.token, mapping, updates)
      setCorrections(updates)
      setEditing(undefined)
      setCSV(value)
      setSelected(
        value.rows
          .filter(
            (row): row is CSVPreviewRow =>
              !Array.isArray(row) &&
              row.status === 'new' &&
              (!analyzed.length || chosen.has(row.index) || row.index === edit?.index),
          )
          .map((row) => row.index),
      )
    } catch (error) {
      reportFailure(error)
    } finally {
      setBusy(false)
    }
  }
  async function confirmCSV() {
    if (!csv) return
    setBusy(true)
    setProblem('')
    try {
      const value = await api.csvConfirm(csv.token, mapping, selected)
      notify(`${t('Импортировано операций:')} ${value.imported}`)
      setCSV(undefined)
      await onChanged()
    } catch (error) {
      reportFailure(error)
    } finally {
      setBusy(false)
    }
  }
  async function uploadRestore(file: File) {
    setBusy(true)
    setProblem('')
    setRestore(undefined)
    try {
      setRestore(await api.restoreUpload(file))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Не удалось обработать файл'))
    } finally {
      setBusy(false)
    }
  }
  async function confirmRestore() {
    if (!restore) return
    setBusy(true)
    setProblem('')
    try {
      await api.restoreConfirm(restore.token)
      notify(t('Резервная копия импортирована'))
      setRestore(undefined)
      await onChanged()
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Не удалось обработать файл'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <section className="card min-w-0 p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <FileUp size={18} />
          {t('Импорт операций из CSV')}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {t('ВТБ, Т-Банк, Альфа и Сбер. Проверьте столбцы и итоговые суммы перед импортом. Только рубли.')}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {t('UTF-8 или Windows-1251, до 10 МБ. Предпросмотр ничего не меняет.')}
        </p>
        <label className="primary mt-4 cursor-pointer focus-within:ring-2">
          <input
            disabled={busy}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void uploadCSV(file)
            }}
          />
          {t('Выбрать CSV')}
        </label>
        {busy && <p role="status">{t('Загрузка…')}</p>}
        {problem && (
          <p role="alert" className="mt-3 break-words text-sm text-rose-700">
            {problem}
          </p>
        )}
        {csv && (
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="label">{t('Счёт')}</span>
              <select
                disabled={busy}
                className="field"
                value={mapping.account_id}
                onChange={(e) => changeMapping({ ...mapping, account_id: e.target.value })}
              >
                <option value="">{t('Выберите счёт')}</option>
                {accounts
                  .filter((a) => a.is_active)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
            {!accounts.some((a) => a.is_active) && <p>{t('Сначала создайте счёт')}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.keys(columns) as (keyof typeof columns)[]).map((key) => (
                <label key={key} className="min-w-0">
                  <span className="label">{t(columns[key])}</span>
                  <select
                    disabled={busy}
                    className="field"
                    value={mapping[key] || ''}
                    onChange={(e) => {
                      const next = { ...mapping, [key]: e.target.value }
                      if (e.target.value) {
                        if (key === 'amount_column') {
                          next.debit_column = ''
                          next.credit_column = ''
                        }
                        if (key === 'debit_column' || key === 'credit_column') next.amount_column = ''
                      }
                      changeMapping(next)
                    }}
                  >
                    <option value="">—</option>
                    {csv.headers.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <p className="text-sm text-slate-500">
              {t(
                'Укажите сумму со знаком или два отдельных столбца. Строки с неясным направлением и переводы требуют проверки.',
              )}
            </p>
            <button
              disabled={
                busy ||
                !mapping.date_column ||
                !(mapping.amount_column || mapping.debit_column || mapping.credit_column) ||
                !mapping.account_id
              }
              onClick={() => void analyze()}
              className="rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50"
            >
              {t('Проверить строки')}
            </button>
            {csv.issues?.length ? (
              <details
                role="alert"
                className="max-h-44 overflow-auto rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
              >
                <summary>
                  {t('Ошибки в файле (')}
                  {csv.issues.length}) · {issue(csv.issues[0])}
                </summary>
                {csv.issues.slice(1).map((msg, i) => (
                  <p key={i}>{issue(msg)}</p>
                ))}
              </details>
            ) : null}
            {analyzed.length > 0 && (
              <>
                <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
                  <b>
                    {t('Выбрано')} {selected.length} / {analyzed.length}
                  </b>
                  <p className="text-emerald-700">
                    {t('Доход')} · {money(totals.income)}
                  </p>
                  <p className="text-rose-700">
                    {t('Расход')} · {money(totals.expense)}
                  </p>
                  <p className="font-semibold">
                    {t('Изменение баланса')} · {money(totals.income - totals.expense)}
                  </p>
                </div>
                <div className="max-h-96 overflow-auto overscroll-contain text-sm">
                  {analyzed.map((row) => (
                    <div key={row.index} className="border-b py-3">
                      <label className="flex items-center gap-3">
                        <input
                          className="h-5 w-5 shrink-0 accent-forest"
                          type="checkbox"
                          checked={chosen.has(row.index)}
                          disabled={busy || row.status === 'invalid'}
                          onChange={(e) =>
                            setSelected((current) =>
                              e.target.checked
                                ? [...current, row.index]
                                : current.filter((i) => i !== row.index),
                            )
                          }
                        />
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block text-xs text-slate-500">
                            № {row.index + 1} ·{' '}
                            <span className={row.status === 'new' ? 'text-emerald-700' : 'text-amber-700'}>
                              {t(statuses[row.status])}
                            </span>
                          </span>
                          {row.type && (
                            <>
                              <b className={row.type === 'expense' ? 'text-rose-700' : 'text-emerald-700'}>
                                {row.type === 'expense' ? '−' : '+'}
                                {money(row.amount_minor)}
                              </b>{' '}
                              ·{' '}
                              {new Date(row.date).toLocaleString(locale(), {
                                timeZone: timezone,
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                              <span className="block">{row.description || t('Без описания')}</span>
                              <span className="block text-xs text-slate-500">
                                {row.category && row.category !== row.resolved ? row.category + ' → ' : ''}
                                {row.resolved || t('Без категории')}
                              </span>
                            </>
                          )}
                        </span>
                      </label>
                      {row.status !== 'invalid' &&
                        (editing?.index === row.index ? (
                          <div className="mt-2 grid gap-2">
                            <select
                              className="field"
                              aria-label={t('Тип')}
                              value={editing.type}
                              disabled={busy}
                              onChange={(e) =>
                                setEditing({
                                  ...editing,
                                  type: e.target.value === 'income' ? 'income' : 'expense',
                                  category_id: '',
                                })
                              }
                            >
                              <option value="expense">{t('Расход')}</option>
                              <option value="income">{t('Доход')}</option>
                            </select>
                            <select
                              className="field"
                              aria-label={t('Категория')}
                              value={editing.category_id}
                              disabled={busy}
                              onChange={(e) => setEditing({ ...editing, category_id: e.target.value })}
                            >
                              <option value="">{t('Без категории')}</option>
                              {categories
                                .filter((c) => c.type === editing.type)
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.icon} {c.name}
                                  </option>
                                ))}
                            </select>
                            <div className="flex gap-4">
                              <button
                                className="primary"
                                disabled={busy}
                                onClick={() => void analyze(editing)}
                              >
                                {t('Проверить правку')}
                              </button>
                              <button disabled={busy} onClick={() => setEditing(undefined)}>
                                {t('Отмена')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            className="ml-8 py-2 text-sm font-semibold text-forest"
                            disabled={busy || !!editing}
                            onClick={() =>
                              setEditing({
                                index: row.index,
                                type: row.type,
                                category_id: row.category_id ?? '',
                              })
                            }
                          >
                            {t('Редактировать')}
                          </button>
                        ))}
                    </div>
                  ))}
                </div>
                <button
                  disabled={busy || !!editing || !selected.length}
                  onClick={() => void confirmCSV()}
                  className="primary"
                >
                  {t('Импортировать выбранные (')}
                  {selected.length})
                </button>
              </>
            )}
          </div>
        )}
      </section>
      <section className="card p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <RotateCcw size={18} />
          {t('Восстановление из JSON')}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {t('При импорте записи получат новые идентификаторы. Существующие данные сохранятся.')}
        </p>
        <label className="mt-5 block rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm font-semibold">
          <input
            disabled={busy}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && void uploadRestore(e.target.files[0])}
          />
          {t('Выбрать копию JSON')}
        </label>
        {restore && (
          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm">
            <p>
              {t('Архив')}: <code>{restore.archive_id}</code>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {Object.entries(restore.counts).map(([key, value]) => (
                <p key={key}>
                  {sectionName(key)}: <b>{value}</b>
                </p>
              ))}
            </div>
            {restore.already_imported && (
              <p className="mt-3 text-amber-700">{t('Этот архив уже импортировали.')}</p>
            )}
            <button
              disabled={busy || restore.already_imported}
              onClick={() => void confirmRestore()}
              className="mt-4 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {t('Подтвердить объединение')}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
