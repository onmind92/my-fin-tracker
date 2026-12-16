import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { FileText, Landmark, RotateCcw, ScanSearch, WalletCards } from 'lucide-react'
import { Review } from '../src/pages/AnomaliesPage'
import { LanguageSwitch } from '../src/components/LanguageSwitch'
import { useLanguage, t } from '../src/lib/language'
import { money } from '../src/lib/format'
import type { AnalysisSource, AnomalyReport, ExpenseAlert, Verdict } from '../src/api/types'
import replay from '../../backend/internal/anomaly/replay.json'
import '../src/index.css'
import './portfolio.css'

const NetWorthChart = lazy(async () => ({
  default: (await import('../src/components/NetWorthChart')).NetWorthChart,
}))

function createSession() {
  const data = structuredClone(replay) as unknown as AnomalyReport
  for (const row of data.alerts) {
    row.feedback = 'pending'
    row.version = 'replay-v1'
  }
  return {
    anomalies: async () => structuredClone(data),
    review: async (_source: AnalysisSource, item: ExpenseAlert, verdict: Verdict) => {
      const row = data.alerts.find((r) => r.id === item.id)
      if (row) row.feedback = verdict
    },
  }
}

const duration = 15 * 60 * 1000

export function Demo() {
  const en = useLanguage() === 'en'
  const [reset, setReset] = useState(0)
  const [transfer, setTransfer] = useState(30000)
  const [alerts, setAlerts] = useState(true)
  const [session, setSession] = useState(createSession)
  function restart() {
    setTransfer(30000)
    setSession(createSession())
    setReset((n) => n + 1)
    setAlerts(true)
  }
  useEffect(() => {
    const expires = Date.now() + duration
    const timer = window.setTimeout(restart, duration)
    const check = () => {
      if (Date.now() >= expires) restart()
    }
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [reset])
  return (
    <main className="mx-auto max-w-6xl px-4 pb-14 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 py-5">
        <div className="flex items-center gap-3">
          <Landmark className="rounded-xl bg-forest p-2.5 text-white" size={44} />
          <div>
            <h1 className="text-lg font-bold tracking-tight">
              {en ? 'Personal Finance Tracker' : 'Личные финансы'}
            </h1>
            <p className="text-sm text-slate-600">
              {en ? 'Interactive research demo' : 'Интерактивная демоверсия'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <a href="./study.pdf" className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <FileText size={17} />
            {en ? 'Study PDF' : 'Отчёт PDF'}
          </a>
          <LanguageSwitch />
        </div>
      </header>
      <div className="my-6 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex rounded-xl bg-slate-200/60 p-1 text-sm font-semibold">
          {[true, false].map((active) => {
            const Icon = active ? ScanSearch : WalletCards
            return (
              <button
                key={String(active)}
                aria-pressed={alerts === active}
                onClick={() => setAlerts(active)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2.5 ${alerts === active ? 'bg-white shadow-sm' : 'text-slate-600'}`}
              >
                <Icon size={17} />
                {active ? t('Анализ расходов') : t('Обзор')}
              </button>
            )
          })}
        </nav>
        <button onClick={restart} className="flex items-center gap-2 text-sm font-medium text-emerald-800">
          <RotateCcw size={16} />
          {en ? 'Reset demo' : 'Сбросить демо'}
        </button>
      </div>
      {alerts ? (
        <Review key={reset} service={session} source="demo" timezone="UTC" onDemo={() => setAlerts(true)} />
      ) : (
        <Ledger en={en} transfer={transfer} setTransfer={setTransfer} />
      )}
      <footer className="mt-7 flex flex-wrap justify-between gap-3 border-t border-slate-200 pt-5 text-sm text-slate-600">
        <span>
          {en
            ? 'Synthetic examples. Refresh or wait 15 minutes to reset this tab.'
            : 'Синтетические примеры. Сброс через 15 минут или при перезагрузке.'}
        </span>
        <span>{en ? 'Built with OpenAI Codex' : 'Создано с помощью OpenAI Codex'}</span>
      </footer>
    </main>
  )
}

export function Ledger({
  en,
  transfer,
  setTransfer,
}: {
  en: boolean
  transfer: number
  setTransfer: (n: number) => void
}) {
  const [range, setRange] = useState('6m')
  const balances = [15000, 30000, 44000, 57000, 69000, 80000, 90000, 93000]
  const history = balances.map((value, i) => ({
    date: new Date(Date.UTC(2025, i + 1, 0, 12)).toISOString(),
    net_worth_minor: value * 100,
  }))
  const length = range === '1m' ? 2 : range === '3m' ? 3 : range === '6m' ? 6 : history.length
  return (
    <section className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [t('Общий капитал'), 93000],
          [t('Денежный поток'), 3000],
          [t('Через 6 месяцев'), 168000],
        ].map(([label, value]) => (
          <div key={label} className="card p-5 first:bg-forest first:text-white">
            <p className="text-sm">{label}</p>
            <p className="mt-3 text-2xl font-bold">{money(Number(value) * 100)}</p>
          </div>
        ))}
      </div>
      <Suspense fallback={<div className="card h-64" aria-busy="true" />}>
        <NetWorthChart data={history.slice(-length)} range={range} onRangeChange={setRange} />
      </Suspense>
      <div className="card p-6">
        <h2 className="font-bold">{t('Перевод между счетами')}</h2>
        <p className="my-3 text-slate-600">
          {en
            ? 'Move money into the study fund. The two balances change while net worth stays fixed.'
            : 'Переводите деньги на учёбу. Остатки на счетах меняются, общий капитал сохраняется.'}
        </p>
        <div className="flex flex-wrap justify-between gap-2 font-semibold">
          <span>
            {en ? 'Everyday' : 'Основной'} · {money((93000 - transfer) * 100)}
          </span>
          <span>
            {en ? 'Reserve' : 'Резерв'} · {money(transfer * 100)}
          </span>
        </div>
        <input
          className="my-4 w-full accent-emerald-800"
          type="range"
          min="0"
          max="50000"
          step="500"
          aria-label={t('Перевод')}
          value={transfer}
          onChange={(event) => setTransfer(Number(event.target.value))}
        />
        <p>
          {en ? 'Study fund' : 'На учёбу'} · {transfer / 500}% {t('из')} {money(5000000)}
        </p>
      </div>
    </section>
  )
}

createRoot(document.getElementById('root')!).render(<Demo />)
