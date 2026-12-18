import { t, locale } from '../lib/language'
import { lazy } from 'react'
import { ArrowDownLeft, ArrowUpRight, CreditCard, Flag, Landmark, RefreshCw, TrendingUp } from 'lucide-react'
import type { Account, Dashboard, WorthHistory } from '../api/types'
import { GoalCard } from '../components/GoalCard'
import { TransactionList } from '../components/TransactionList'
import { Empty } from '../components/Empty'
import { accountType, money } from '../lib/format'

const NetWorthChart = lazy(() =>
  import('../components/NetWorthChart').then((module) => ({ default: module.NetWorthChart })),
)

export function DashboardPage({
  data,
  history,
  range,
  onRangeChange,
  onAddAccount,
  onOpenAnalytics,
}: {
  data: Dashboard | null
  history: WorthHistory
  range: string
  onRangeChange: (range: string) => void
  onAddAccount: () => void
  onOpenAnalytics: () => void
}) {
  if (!data) return null
  const changeSign = data.net_worth_change.amount_minor >= 0 ? '+' : ''
  const changeText = `${changeSign}${money(data.net_worth_change.amount_minor)}${data.net_worth_change.percent != null ? ` · ${changeSign}${data.net_worth_change.percent.toLocaleString(locale())}%` : ''} ${t('за месяц')}`
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          className="bg-forest text-white"
          label={t('Общий капитал')}
          value={money(data.net_worth_minor)}
          subtitle={data.included_assets_minor ? changeText + ' · ' + t('Активы') + ' ' + money(data.included_assets_minor) : changeText}
          icon={<Landmark size={19} />}
        />
        <Metric
          label={t('Доход за месяц')}
          value={money(data.month.income_minor)}
          valueClass="text-emerald-700"
          icon={<ArrowDownLeft size={19} />}
        />
        <Metric
          label={t('Расход за месяц')}
          value={money(data.month.expense_minor)}
          valueClass="text-rose-600"
          icon={<ArrowUpRight size={19} />}
        />
        <Metric
          label={t('Денежный поток')}
          value={money(data.month.cash_flow_minor)}
          valueClass={data.month.cash_flow_minor >= 0 ? 'text-emerald-700' : 'text-rose-600'}
          icon={<RefreshCw size={18} />}
        />
      </section>
      <NetWorthChart key={range} data={history.points} parts={history.parts} range={range} onRangeChange={onRangeChange} />
      {data.budget_preview.length > 0 && (
        <section className="card p-5">
          <h2 className="font-bold">{t('Бюджеты')}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {data.budget_preview.map((budget) => (
              <div key={budget.id} className="rounded-xl bg-slate-50 p-3">
                <div className="flex justify-between text-sm">
                  <b>{budget.category_name}</b>
                  <span>{budget.usage_percent.toLocaleString(locale())}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full ${budget.usage_percent > 100 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                    style={{ width: `${Math.min(100, budget.usage_percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold">{t('Активные цели')}</h2>
              <p className="mt-1 text-xs text-slate-500">{t('Прогресс обновляется вместе с балансами')}</p>
            </div>
            <Flag size={18} className="text-slate-400" />
          </div>
          {data.active_goals.length ? (
            <div className="space-y-3">
              {data.active_goals.map((goal) => (
                <GoalCard key={goal.id} goal={goal} compact />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-slate-500">{t('Активных целей пока нет')}</p>
          )}
        </section>
        <section className="card p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="font-bold">{t('Прогноз капитала')}</h2>
              <p className="mt-1 text-xs text-slate-500">{t('При текущем среднем темпе')}</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-mint text-forest">
              <TrendingUp size={19} />
            </div>
          </div>
          <p
            className={`mt-6 text-xl font-bold ${data.forecast.average_monthly_growth_minor >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}
          >
            {data.forecast.average_monthly_growth_minor >= 0 ? '+' : ''}
            {money(data.forecast.average_monthly_growth_minor)}
            <span className="text-sm font-medium text-slate-400">{t('/мес')}</span>
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">{t('Через 6 месяцев')}</p>
              <p className="mt-2 font-bold">{money(data.forecast.six_months_minor)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">{t('Через 12 месяцев')}</p>
              <p className="mt-2 font-bold">{money(data.forecast.twelve_months_minor)}</p>
            </div>
          </div>
          <button onClick={onOpenAnalytics} className="mt-5 text-sm font-semibold text-emerald-800">
            {t('Подробная аналитика →')}
          </button>
        </section>
      </div>
      <div className="grid gap-6 xl:grid-cols-[0.9fr_1.5fr]">
        <section className="card p-5" aria-label={t('Счета')}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">{t('Счета')}</h2>
            <span className="text-xs text-slate-400">{data.accounts.length} {t('активных')}</span>
          </div>
          {data.accounts.length ? (
            <div className="space-y-2">
              {data.accounts.map((account) => (
                <AccountRow key={account.id} account={account} />
              ))}
            </div>
          ) : (
            <Empty
              title={t('Создайте первый счёт')}
              text={t('Добавьте карту, наличные или накопительный счёт.')}
              action={t('Создать счёт')}
              onAction={onAddAccount}
            />
          )}
        </section>
        <section className="card p-5">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-bold">{t('Последние операции')}</h2>
            <span className="text-xs text-slate-400">{t('последние 8')}</span>
          </div>
          <TransactionList items={data.recent_transactions} compact />
        </section>
      </div>
    </div>
  )
}

function Metric({
  label,
  value,
  subtitle,
  icon,
  className = 'bg-white',
  valueClass = '',
}: {
  label: string
  value: string
  subtitle?: string
  icon: React.ReactNode
  className?: string
  valueClass?: string
}) {
  return (
    <div className={`card p-5 ${className}`}>
      <div className="flex items-center justify-between">
        <p
          className={`text-xs font-medium ${className.includes('forest') ? 'text-white/65' : 'text-slate-500'}`}
        >
          {label}
        </p>
        <span className={className.includes('forest') ? 'text-white/70' : 'text-slate-400'}>{icon}</span>
      </div>
      <p className={`mt-5 truncate text-2xl font-bold tracking-tight tabular-nums ${valueClass}`}>{value}</p>
      {subtitle && (
        <p className={`mt-2 text-xs ${className.includes('forest') ? 'text-white/70' : 'text-slate-500'}`}>
          {subtitle}
        </p>
      )}
    </div>
  )
}

function AccountRow({ account }: { account: Account }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3.5">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-white text-emerald-800 shadow-sm">
        <CreditCard size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{account.name}</p>
        <p className="text-xs text-slate-500">{accountType[account.type]}</p>
      </div>
      <p className="text-sm font-bold tabular-nums">{money(account.current_balance_minor)}</p>
    </div>
  )
}
