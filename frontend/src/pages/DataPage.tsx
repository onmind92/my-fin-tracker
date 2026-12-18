import { t, locale } from '../lib/language'
import { useState } from 'react'
import { FileUp, RotateCcw } from 'lucide-react'
import { api } from '../api/client'
import type { Account, CSVPreview, RestorePreview } from '../api/types'
import { money } from '../lib/format'

function issue(msg: string) {
  if (locale() !== 'ru-RU') return msg
  const errors: Record<string, string> = {
    'multiple statement accounts': 'В файле несколько счетов. Загрузите выписку по одному счёту.',
    'unrecognized date or amount columns':
      'Не удалось найти дату и сумму. Проверьте, что в файле есть заголовки банковской выписки.',
    'import preview expired': 'Время просмотра истекло. Загрузите выписку ещё раз.',
    'resource already exists': 'Часть операций уже добавлена. Загрузите выписку ещё раз для пересчёта.',
    'selected account is invalid or inactive': 'Выберите действующий счёт.',
    'CSV total too large': 'Сумма слишком велика. Загрузите выписку за более короткий период.',
    'CSV is too large or unreadable': 'Не удалось прочитать файл. Максимальный размер 10 МБ.',
    'cannot read XLSX workbook':
      'Не удалось прочитать Excel. Сохраните файл в формате .xlsx без пароля и повторите загрузку.',
    'save as an unprotected XLSX or CSV file': 'Сохраните файл без пароля в формате .xlsx или CSV.',
    'XLSX workbook is too large': 'Слишком большая таблица. Загрузите выписку за более короткий период.',
    'multiple statement tables in XLSX':
      'В книге несколько таблиц операций. Загрузите отдельную выписку по одному счёту.',
    'no statement table found in XLSX': 'В книге Excel не найдена таблица операций с датой и суммой.',
    'parse error': 'Нарушена структура CSV. Проверьте формат файла.',
    'duplicate CSV header': 'В файле повторяются названия столбцов.',
    'CSV needs column headers and data rows': 'Нужны заголовки и строки данных.',
    'expected a CSV text file': 'Выберите CSV или книгу Excel в формате .xlsx.',
  }
  for (const [code, label] of Object.entries(errors)) if (msg.includes(code)) return label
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
  accounts,
  notify,
  onChanged,
}: {
  accounts: Account[]
  notify: (message: string) => void
  onChanged: () => Promise<void>
}) {
  const active = accounts.filter((a) => a.is_active)
  const [statement, setStatement] = useState<{
    name: string
    token: string
    account: string
    summary?: CSVPreview['summary']
  }>()
  const [restore, setRestore] = useState<RestorePreview>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const summary = statement?.summary

  async function analyze(file: File | string) {
    setBusy(true)
    setProblem('')
    try {
      let next
      if (typeof file === 'string') {
        if (!statement) return
        next = { name: statement.name, token: statement.token, account: file }
      } else {
        setStatement(undefined)
        const upload = await api.csvUpload(file)
        const matches = active.filter(
          (a) => a.name.trim().toLowerCase() === upload.source_account.toLowerCase(),
        )
        const account = active.length === 1 ? active[0].id : matches.length === 1 ? matches[0].id : ''
        next = { name: file.name, token: upload.token, account }
      }
      setStatement(next)
      if (next.account) {
        const result = await api.csvAnalyze(next.token, next.account)
        setStatement({ ...next, ...result })
      }
    } catch (error) {
      setProblem(error instanceof Error ? issue(error.message) : t('Не удалось обработать файл'))
    } finally {
      setBusy(false)
    }
  }
  async function confirmCSV() {
    if (!statement?.summary?.new) return
    setBusy(true)
    setProblem('')
    try {
      const value = await api.csvConfirm(statement.token)
      notify(`${t('Импортировано операций:')} ${value.imported}`)
      setStatement(undefined)
      await onChanged()
    } catch (error) {
      setProblem(error instanceof Error ? issue(error.message) : t('Не удалось обработать файл'))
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
      setStatement(undefined)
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
          {t('Импорт выписки')}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {t(
            'Загрузите рублёвую выписку ВТБ, Т-Банка, Альфы или Сбера. Трекер сам найдёт операции и посчитает итог.',
          )}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {t('Excel (.xlsx) или CSV до 10 МБ. Операции добавятся только после подтверждения.')}
        </p>
        {!active.length ? (
          <p className="mt-4">{t('Сначала создайте счёт')}</p>
        ) : (
          <label className="primary mt-4 cursor-pointer focus-within:ring-2">
            <input
              disabled={busy}
              type="file"
              accept=".csv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void analyze(file)
              }}
            />
            {t('Выбрать CSV или Excel')}
          </label>
        )}
        {busy && <p role="status">{t('Загрузка…')}</p>}
        {problem && (
          <p role="alert" className="mt-3 break-words text-sm text-rose-700">
            {problem}
          </p>
        )}
        {statement && (
          <div className="mt-4 space-y-3 text-sm">
            <p className="break-all font-medium">{statement.name}</p>
            {active.length > 1 ? (
              <label className="block">
                {t('Счёт')}
                <select
                  className="input mt-1 w-full"
                  disabled={busy}
                  value={statement.account}
                  onChange={(e) => void analyze(e.target.value)}
                >
                  <option value="">{t('Выберите счёт')}</option>
                  {active.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                {t('Счёт')} · {active[0]?.name}
              </p>
            )}
            {summary && (
              <div aria-live="polite" className="space-y-3">
                {summary.new > 0 ? (
                  <dl className="space-y-2 rounded-xl bg-slate-50 p-4">
                    <div className="flex flex-wrap justify-between gap-1">
                      <dt>{t('Доход')}</dt>
                      <dd className="text-forest">{money(summary.income_minor)}</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-1">
                      <dt>{t('Расход')}</dt>
                      <dd>{money(summary.expense_minor)}</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-1 border-t pt-2 font-semibold">
                      <dt>{t('Изменение баланса')}</dt>
                      <dd>{money(summary.income_minor - summary.expense_minor)}</dd>
                    </div>
                    {summary.uncategorized > 0 && (
                      <div className="flex justify-between">
                        <dt>{t('Без категории')}</dt>
                        <dd>{summary.uncategorized}</dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="font-semibold">{t('Нет новых операций для импорта')}</p>
                )}
                {summary.duplicates + summary.transfers + summary.unclear + summary.invalid > 0 && (
                  <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
                    <p className="font-semibold">
                      {t('Пропущено')} ·{' '}
                      {summary.duplicates + summary.transfers + summary.unclear + summary.invalid}
                    </p>
                    {summary.duplicates > 0 && (
                      <p>
                        {t('Возможные дубли')} · {summary.duplicates}
                      </p>
                    )}
                    {summary.transfers > 0 && (
                      <p>
                        {t('Возможные переводы')} · {summary.transfers}
                      </p>
                    )}
                    {summary.unclear > 0 && (
                      <p>
                        {t('Неясное направление платежа')} · {summary.unclear}
                      </p>
                    )}
                    {summary.invalid > 0 && (
                      <p>
                        {t('Ошибки, другая валюта или неподтверждённые операции')} · {summary.invalid}
                      </p>
                    )}
                  </div>
                )}
                {summary.new > 0 && (
                  <button className="primary w-full" disabled={busy} onClick={() => void confirmCSV()}>
                    {t('Импортировать')} ({summary.new})
                  </button>
                )}
              </div>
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
