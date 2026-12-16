import { LanguageSwitch } from './components/LanguageSwitch'
import { t } from './lib/language'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  BarChart3,
  CalendarClock,
  Flag,
  Landmark,
  LayoutDashboard,
  List,
  PiggyBank,
  Plus,
  RefreshCw,
  ScanSearch,
  Settings,
  Upload,
  WalletCards,
  WifiOff,
  X,
} from 'lucide-react'
import { api } from './api/client'
import type {
  BudgetInput,
  Goal,
  GoalInput,
  RecurringInput,
  RecurringTransaction,
  TemplateInput,
  Transaction,
  TransactionInput,
  TransactionType,
  TransferInput,
  User,
} from './api/types'
import { AccountModal } from './components/AccountModal'
import { TransactionModal } from './components/TransactionModal'
import { GoalModal } from './components/GoalModal'
import { RecurringModal } from './components/RecurringModal'
import { TransferModal } from './components/TransferModal'
import { useLedger } from './hooks/useLedger'
import { DashboardPage } from './pages/DashboardPage'
import { AccountsPage } from './pages/AccountsPage'
import { TransactionsPage } from './pages/TransactionsPage'

const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })),
)
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((module) => ({ default: module.GoalsPage })))
const RecurringPage = lazy(() => import('./pages/RecurringPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'))
const DataPage = lazy(() => import('./pages/DataPage'))
const AnomaliesPage = lazy(() => import('./pages/AnomaliesPage'))
type Page =
  | 'anomalies'
  | 'dashboard'
  | 'goals'
  | 'analytics'
  | 'recurring'
  | 'accounts'
  | 'transactions'
  | 'budgets'
  | 'data'
  | 'settings'

// Unmounting this subtree discards the ledger, modal drafts and keyboard shortcuts together.
export function SessionWorkspace({
  initialUser,
  online,
  endSession,
}: {
  initialUser: User
  online: boolean
  endSession: () => void
}) {
  const [user, setUser] = useState(initialUser)
  const [page, setPage] = useState<Page>('dashboard')
  const {
    dashboard,
    accounts,
    categories,
    transactions,
    goals,
    netWorthHistory,
    templates,
    setTemplates,
    recurring,
    transfers,
    budgets,
    chartRange,
    setChartRange,
    loading,
    error,
    recentCategories,
    load,
  } = useLedger(user)
  const [transactionOpen, setTransactionOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [goalOpen, setGoalOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | undefined>()
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>()
  const [initialTransactionType, setInitialTransactionType] = useState<TransactionType>('expense')
  const [recurringOpen, setRecurringOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [editingRecurring, setEditingRecurring] = useState<RecurringTransaction | undefined>()
  const [toast, setToast] = useState('')

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2600)
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      )
        return
      const key = event.key.toLowerCase()
      let type: TransactionType | null = null
      if (key === 'n' || ((event.ctrlKey || event.metaKey) && key === 'k')) {
        event.preventDefault()
        type = 'expense'
      } else if (key === 'e') {
        type = 'expense'
      } else if (key === 'i') {
        type = 'income'
      }
      if (type) {
        setInitialTransactionType(type)
        setEditingTransaction(undefined)
        setTransactionOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  function openQuick(type: TransactionType) {
    setInitialTransactionType(type)
    setEditingTransaction(undefined)
    setTransactionOpen(true)
  }
  async function saveTransaction(input: TransactionInput) {
    if (editingTransaction) await api.updateTransaction(editingTransaction.id, input)
    else await api.createTransaction(input)
    setTransactionOpen(false)
    setEditingTransaction(undefined)
    notify(editingTransaction ? t('Операция обновлена') : t('Операция добавлена'))
    await load()
  }
  async function addAccount(input: Parameters<typeof api.createAccount>[0]) {
    await api.createAccount(input)
    setAccountOpen(false)
    notify(t('Счёт создан'))
    await load()
  }
  async function removeTransaction(id: string) {
    if (!window.confirm(t('Удалить эту операцию? Баланс будет пересчитан.'))) return
    await api.deleteTransaction(id)
    setTransactionOpen(false)
    setEditingTransaction(undefined)
    notify(t('Операция удалена'))
    await load()
  }
  async function saveTransfer(input: TransferInput) {
    await api.createTransfer(input)
    setTransferOpen(false)
    notify(t('Перевод выполнен'))
    await load()
  }
  async function removeTransfer(id: string) {
    if (!window.confirm(t('Удалить перевод? Оба баланса будут пересчитаны.'))) return
    await api.deleteTransfer(id)
    await load()
  }
  async function createBudget(input: BudgetInput) {
    await api.createBudget(input)
    notify(t('Бюджет создан'))
    await load()
  }
  async function deleteBudget(id: string) {
    await api.deleteBudget(id)
    notify(t('Бюджет архивирован'))
    await load()
  }
  async function createTemplate(input: TemplateInput) {
    const item = await api.createTemplate(input)
    setTemplates((current) => [item, ...current])
    notify(t('Шаблон сохранён'))
  }
  async function saveGoal(input: GoalInput) {
    if (editingGoal) await api.updateGoal(editingGoal.id, input)
    else await api.createGoal(input)
    setGoalOpen(false)
    setEditingGoal(undefined)
    notify(editingGoal ? t('Цель обновлена') : t('Цель создана'))
    await load()
  }
  async function archiveGoal(goal: Goal) {
    if (!window.confirm(`${t('Архивировать цель «')}${goal.name}»?`)) return
    await api.archiveGoal(goal.id)
    notify(t('Цель архивирована'))
    await load()
  }
  function editGoal(goal: Goal) {
    setEditingGoal(goal)
    setGoalOpen(true)
  }
  function createGoal() {
    setEditingGoal(undefined)
    setGoalOpen(true)
  }
  function changeChartRange(value: string) {
    setChartRange(value)
  }
  function editTransaction(item: Transaction) {
    setEditingTransaction(item)
    setTransactionOpen(true)
  }
  function createRecurring() {
    setEditingRecurring(undefined)
    setRecurringOpen(true)
  }
  function editRecurring(item: RecurringTransaction) {
    setEditingRecurring(item)
    setRecurringOpen(true)
  }
  async function saveRecurring(input: RecurringInput) {
    if (editingRecurring) await api.updateRecurring(editingRecurring.id, input)
    else await api.createRecurring(input)
    setRecurringOpen(false)
    setEditingRecurring(undefined)
    notify(editingRecurring ? t('Расписание обновлено') : t('Регулярная операция создана'))
    await load()
  }
  async function toggleRecurring(item: RecurringTransaction) {
    if (item.is_active) {
      await api.disableRecurring(item.id)
    } else {
      const input: RecurringInput = {
        transaction_type: item.transaction_type,
        amount_minor: item.amount_minor,
        account_id: item.account_id,
        category_id: item.category_id,
        description: item.description,
        frequency: item.frequency,
        interval: item.interval,
        start_date: item.start_date.slice(0, 10),
        local_time: item.local_time,
        end_date: item.end_date?.slice(0, 10),
        is_active: true,
      }
      await api.updateRecurring(item.id, input)
    }
    notify(item.is_active ? t('Расписание приостановлено') : t('Расписание возобновлено'))
    await load()
  }
  async function logout() {
    try {
      await api.logout()
      endSession()
    } catch (err) {
      notify(err instanceof Error ? err.message : t('Не удалось выйти'))
    }
  }

  const titles: Record<Page, [string, string]> = {
    anomalies: [t('Анализ расходов'), t('Проверяйте необычные покупки и отмечайте ожидаемые расходы')],
    dashboard: [t('Обзор'), t('Ваши финансы сегодня')],
    goals: [t('Цели'), t('Двигайтесь к важному в понятном темпе')],
    analytics: [t('Аналитика'), t('История и прозрачная проекция капитала')],
    recurring: [t('Регулярные'), t('Автоматические операции по расписанию')],
    accounts: [t('Счета'), t('Все ваши деньги в одном месте')],
    transactions: [t('Операции'), t('Операции и переводы между счетами')],
    budgets: [t('Бюджеты'), t('Месячные лимиты по категориям')],
    data: [t('Импорт'), t('Импорт CSV и восстановление данных')],
    settings: [t('Настройки'), t('Аккаунт, часовой пояс и экспорт данных')],
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="safe-bottom fixed bottom-0 z-40 flex w-full border-t border-slate-200 bg-white px-2 py-2 lg:sticky lg:top-0 lg:h-screen lg:flex-col lg:overflow-y-auto lg:border-r lg:border-t-0 lg:px-5 lg:py-7">
        <div className="mb-9 hidden items-center gap-3 px-2 lg:flex">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-forest text-white">
            <Landmark size={20} />
          </div>
          <div>
            <p className="font-bold tracking-tight">{t('Финансы')}</p>
            <p className="text-[11px] text-slate-400">{t('личный трекер')}</p>
          </div>
        </div>
        <nav className="flex w-full justify-start gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          <NavButton
            active={page === 'dashboard'}
            onClick={() => setPage('dashboard')}
            icon={<LayoutDashboard size={19} />}
            label={t('Обзор')}
          />
          <NavButton
            active={page === 'goals'}
            onClick={() => setPage('goals')}
            icon={<Flag size={19} />}
            label={t('Цели')}
          />
          <NavButton
            active={page === 'analytics'}
            onClick={() => setPage('analytics')}
            icon={<BarChart3 size={19} />}
            label={t('Аналитика')}
          />
          <NavButton
            active={page === 'anomalies'}
            onClick={() => setPage('anomalies')}
            icon={<ScanSearch size={19} />}
            label={t('Отклонения')}
          />
          <NavButton
            active={page === 'recurring'}
            onClick={() => setPage('recurring')}
            icon={<CalendarClock size={19} />}
            label={t('Регулярные')}
          />
          <NavButton
            active={page === 'accounts'}
            onClick={() => setPage('accounts')}
            icon={<WalletCards size={19} />}
            label={t('Счета')}
          />
          <NavButton
            active={page === 'transactions'}
            onClick={() => setPage('transactions')}
            icon={<List size={19} />}
            label={t('Операции')}
          />
          <NavButton
            active={page === 'budgets'}
            onClick={() => setPage('budgets')}
            icon={<PiggyBank size={19} />}
            label={t('Бюджеты')}
          />
          <NavButton
            active={page === 'data'}
            onClick={() => setPage('data')}
            icon={<Upload size={19} />}
            label={t('Импорт')}
          />
          <NavButton
            active={page === 'settings'}
            onClick={() => setPage('settings')}
            icon={<Settings size={19} />}
            label={t('Ещё')}
          />
        </nav>
        <div className="mt-auto hidden rounded-2xl bg-mint p-4 lg:block">
          <p className="text-xs font-semibold text-emerald-900">{t('Быстрый ввод')}</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-800/70">
            <kbd className="rounded bg-white/70 px-1.5 py-0.5">N</kbd> {t('или')}{' '}
            <kbd className="rounded bg-white/70 px-1.5 py-0.5">Ctrl K</kbd> {t('· E расход · I доход')}
          </p>
        </div>
      </aside>
      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-7 lg:px-10 lg:pb-12 lg:pt-9 xl:px-14">
        <div className="mx-auto max-w-6xl">
          <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                {t('Личные финансы')}
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{titles[page][0]}</h1>
              <p className="mt-1 text-sm text-slate-500">{titles[page][1]}</p>
            </div>
            <div className="flex items-center gap-3">
              <LanguageSwitch />
              {!['analytics', 'anomalies', 'settings', 'budgets', 'data'].includes(page) && (
                <button
                  onClick={() =>
                    page === 'accounts'
                      ? setAccountOpen(true)
                      : page === 'goals'
                        ? createGoal()
                        : page === 'recurring'
                          ? createRecurring()
                          : openQuick('expense')
                  }
                  className="flex shrink-0 items-center gap-2 rounded-xl bg-forest px-3.5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-900 sm:px-4"
                >
                  <Plus size={18} />
                  <span className="hidden sm:inline">
                    {page === 'accounts'
                      ? t('Новый счёт')
                      : page === 'goals'
                        ? t('Новая цель')
                        : page === 'recurring'
                          ? t('Новое расписание')
                          : t('Добавить операцию')}
                  </span>
                </button>
              )}
            </div>
          </header>
          {!online && (
            <div className="mb-5 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <WifiOff size={17} />
              {t('Нет сети. Просмотр доступен частично, изменения не будут сохранены.')}
            </div>
          )}
          {error && (
            <div className="mb-6 flex items-center justify-between rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <span>{error}</span>
              <button onClick={() => void load()} className="flex items-center gap-1 font-semibold">
                <RefreshCw size={15} /> {t('Повторить')}
              </button>
            </div>
          )}
          {loading ? (
            <Loading />
          ) : (
            <Suspense fallback={<PageSkeleton />}>
              {page === 'dashboard' ? (
                <DashboardPage
                  data={dashboard}
                  history={netWorthHistory}
                  range={chartRange}
                  onRangeChange={changeChartRange}
                  onAddAccount={() => setAccountOpen(true)}
                  onOpenAnalytics={() => setPage('analytics')}
                />
              ) : page === 'goals' ? (
                <GoalsPage goals={goals} onCreate={createGoal} onEdit={editGoal} onArchive={archiveGoal} />
              ) : page === 'analytics' ? (
                <AnalyticsPage />
              ) : page === 'anomalies' ? (
                <AnomaliesPage timezone={user.timezone} transactions={transactions} />
              ) : page === 'recurring' ? (
                <RecurringPage
                  items={recurring}
                  onCreate={createRecurring}
                  onEdit={editRecurring}
                  onToggle={toggleRecurring}
                />
              ) : page === 'budgets' ? (
                <BudgetsPage
                  items={budgets}
                  categories={categories}
                  onCreate={createBudget}
                  onDelete={deleteBudget}
                />
              ) : page === 'data' ? (
                <DataPage accounts={accounts} notify={notify} onChanged={load} />
              ) : page === 'settings' ? (
                <SettingsPage
                  user={user}
                  onUpdated={setUser}
                  onLogout={logout}
                  notify={notify}
                  onOpenData={() => setPage('data')}
                />
              ) : page === 'accounts' ? (
                <AccountsPage accounts={accounts} onAdd={() => setAccountOpen(true)} />
              ) : (
                <TransactionsPage
                  items={transactions}
                  transfers={transfers}
                  onDelete={removeTransaction}
                  onEdit={editTransaction}
                  onAddTransfer={() => setTransferOpen(true)}
                  onDeleteTransfer={removeTransfer}
                />
              )}
            </Suspense>
          )}
        </div>
      </main>
      {transactionOpen && (
        <TransactionModal
          accounts={accounts}
          categories={categories}
          templates={templates}
          recentCategories={recentCategories}
          transaction={editingTransaction}
          initialType={initialTransactionType}
          onClose={() => {
            setTransactionOpen(false)
            setEditingTransaction(undefined)
          }}
          onSubmit={saveTransaction}
          onTemplateCreated={createTemplate}
          onDelete={editingTransaction ? () => removeTransaction(editingTransaction.id) : undefined}
          onTransferRequested={() => {
            setTransactionOpen(false)
            setTransferOpen(true)
          }}
        />
      )}
      {accountOpen && <AccountModal onClose={() => setAccountOpen(false)} onSubmit={addAccount} />}
      {goalOpen && (
        <GoalModal
          accounts={accounts}
          goal={editingGoal}
          onClose={() => {
            setGoalOpen(false)
            setEditingGoal(undefined)
          }}
          onSubmit={saveGoal}
        />
      )}
      {recurringOpen && (
        <RecurringModal
          accounts={accounts}
          categories={categories}
          item={editingRecurring}
          onClose={() => {
            setRecurringOpen(false)
            setEditingRecurring(undefined)
          }}
          onSubmit={saveRecurring}
        />
      )}
      {transferOpen && (
        <TransferModal accounts={accounts} onClose={() => setTransferOpen(false)} onSubmit={saveTransfer} />
      )}
      {!transactionOpen && page !== 'anomalies' && (
        <button
          onClick={() => openQuick('expense')}
          className="safe-fab fixed right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-forest text-white shadow-xl lg:hidden"
          aria-label={t('Добавить операцию')}
        >
          <Plus size={24} />
        </button>
      )}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl lg:bottom-6">
          {toast}
          <button onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

function NavButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-w-[58px] flex-1 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-medium transition lg:min-w-0 lg:flex-none lg:flex-row lg:gap-3 lg:px-3 lg:py-3 lg:text-sm ${active ? 'bg-mint text-forest' : 'text-slate-500 hover:bg-slate-50 hover:text-ink'}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

function Loading() {
  return (
    <div className="grid animate-pulse gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-32 rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  )
}
function PageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-64 rounded-2xl bg-slate-200/70" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-48 rounded-2xl bg-slate-200/70" />
        <div className="h-48 rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  )
}
