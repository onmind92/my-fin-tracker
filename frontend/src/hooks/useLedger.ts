import { t } from '../lib/language'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type {
  Account,
  Budget,
  Category,
  Dashboard,
  Goal,
  WorthHistory,
  RecurringTransaction,
  Transaction,
  TransactionTemplate,
  Transfer,
  User,
} from '../api/types'

// Keep the last complete view during a refresh. Older responses cannot
// replace newer data when the user changes range or saves a correction.
export function useLedger(user: User) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [netWorthHistory, setNetWorthHistory] = useState<WorthHistory>({ points: [], parts: [] })
  const [templates, setTemplates] = useState<TransactionTemplate[]>([])
  const [recurring, setRecurring] = useState<RecurringTransaction[]>([])
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [chartRange, setChartRange] = useState('6m')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const recentCategories = useMemo(() => {
    const seen = new Set<string>()
    const result: Category[] = []
    for (const transaction of transactions) {
      if (!transaction.category_id || seen.has(transaction.category_id)) continue
      const category = categories.find((item) => item.id === transaction.category_id)
      if (category) {
        seen.add(category.id)
        result.push(category)
      }
    }
    return result
  }, [transactions, categories])

  const load = useCallback(async () => {
    const request = ++revision.current
    return Promise.all([
      api.dashboard(),
      api.accounts(),
      api.categories(),
      api.transactions('?limit=100'),
      api.goals(),
      api.dailyWorth(chartRange),
      api.templates(),
      api.recurring(),
      api.transfers(),
      api.budgets(),
    ])
      .then(
        ([
          nextDashboard,
          nextAccounts,
          nextCategories,
          nextTransactions,
          nextGoals,
          nextHistory,
          nextTemplates,
          nextRecurring,
          nextTransfers,
          nextBudgets,
        ]) => {
          if (request !== revision.current) return
          setError('')
          setDashboard(nextDashboard)
          setAccounts(nextAccounts)
          setCategories(nextCategories)
          setTransactions(nextTransactions)
          setGoals(nextGoals)
          setNetWorthHistory(nextHistory)
          setTemplates(nextTemplates)
          setRecurring(nextRecurring)
          setTransfers(nextTransfers)
          setBudgets(nextBudgets)
        },
      )
      .catch((err: unknown) => {
        if (request === revision.current)
          setError(err instanceof Error ? err.message : t('Не удалось загрузить данные'))
      })
      .finally(() => {
        if (request === revision.current) setLoading(false)
      })
  }, [chartRange])

  useEffect(() => {
    const request = revision
    void load()
    return () => {
      request.current++
    }
  }, [load, user])
  return {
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
  }
}
