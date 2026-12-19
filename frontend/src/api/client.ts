import { t } from '../lib/language'
import type { Asset, AssetInput, WorthHistory, CapitalReport } from './types'
import type { Account, AccountType, AuthResponse, Budget, BudgetInput, CashFlowPoint, Category, CategoryExpense, CSVPreview, Dashboard, Forecast, Goal, GoalInput, NetWorthPoint, QuickParseResult, RecurringExecution, RecurringInput, RecurringTransaction, RestorePreview, TemplateInput, Transaction, TransactionInput, TransactionTemplate, Transfer, TransferInput, User } from './types'

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/$/, '')
let session = { csrfToken: '' }
let unauthorizedHandler: () => void = () => {}
export const setCSRFToken = (csrfToken: string) => { session = { csrfToken } }
export const setUnauthorizedHandler = (handler: () => void) => { unauthorizedHandler = handler }

// A response belongs to the session that sent the request, even if another
// user has signed in by the time the headers or body arrive.
async function send<T>(path: string, options: RequestInit, read: (response: Response) => Promise<T>): Promise<T> {
  const owner = session
  const headers = new Headers(options.headers)
  if (owner.csrfToken) {
    headers.set('X-CSRF-Token', owner.csrfToken)
  }
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  }).catch(() => { throw new Error(t('Нет соединения. Изменения не сохранены.')) })
  if (session !== owner) throw new DOMException('Session changed', 'AbortError')
  if (response.status === 401) unauthorizedHandler()
  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: t('Не удалось выполнить запрос') }))
    throw new Error(payload.error || `HTTP ${response.status}`)
  }
  if (response.status === 204) return undefined as T
  const result = await read(response)
  if (session !== owner) throw new DOMException('Session changed', 'AbortError')
  return result
}

function request<T>(path: string, options?: RequestInit): Promise<T> {
  return send<T>(path, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } }, response => response.json())
}

function upload<T>(path: string, file: File): Promise<T> {
  return send<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  }, response => response.json())
}

import type { AnalysisSource, AnomalyReport, ExpenseAlert, Verdict } from './types'

export const api = {
  assets: () => request<Asset[]>('/api/v1/assets'),
  saveAsset: (body:AssetInput, id?:string) => request<{id:string}>('/api/v1/assets'+(id?'/'+id:''),{method:id?'PUT':'POST',body:JSON.stringify(body)}),
  saveCategory: (body:Pick<Category,'name'|'type'|'icon'>, id?:string) => request<{id:string}>('/api/v1/categories'+(id?'/'+id:''),{method:id?'PUT':'POST',body:JSON.stringify(body)}),
  anomalies: (source: AnalysisSource) => request<AnomalyReport>(`/api/v1/analytics/anomalies?source=${source}`),
  review: (source: AnalysisSource, item: ExpenseAlert, verdict: Verdict) =>
    request<void>(`/api/v1/analytics/anomalies/${item.id}`, {
      method: 'PATCH', body: JSON.stringify({source, version: item.version, verdict}),
    }),
  me:()=>request<AuthResponse>('/api/v1/auth/me'),
  register:(body:{email:string;password:string;display_name?:string;timezone:string})=>request<AuthResponse>('/api/v1/auth/register',{method:'POST',body:JSON.stringify(body)}),
  login:(body:{email:string;password:string})=>request<AuthResponse>('/api/v1/auth/login',{method:'POST',body:JSON.stringify(body)}),
  logout:()=>request<void>('/api/v1/auth/logout',{method:'POST'}),
  updateMe:(body:{display_name:string;timezone:string})=>request<User>('/api/v1/auth/me',{method:'PATCH',body:JSON.stringify(body)}),
  dashboard: () => request<Dashboard>('/api/v1/dashboard'),
  accounts: () => request<Account[]>('/api/v1/accounts'),
  categories: () => request<Category[]>('/api/v1/categories'),
  transactions: (query = '') => request<Transaction[]>(`/api/v1/transactions${query}`),
  createAccount: (body: { name: string; type: AccountType; currency: 'RUB'; opening_balance_minor: number }) =>
    request<Account>('/api/v1/accounts', { method: 'POST', body: JSON.stringify(body) }),
  createTransaction: (body: TransactionInput) =>
    request<Transaction>('/api/v1/transactions', { method: 'POST', body: JSON.stringify(body) }),
  updateTransaction: (id:string, body:TransactionInput) => request<Transaction>(`/api/v1/transactions/${id}`, { method:'PATCH', body:JSON.stringify(body) }),
  deleteTransaction: (id: string) => request<void>(`/api/v1/transactions/${id}`, { method: 'DELETE' }),
  transfers:()=>request<Transfer[]>('/api/v1/transfers'),
  createTransfer:(body:TransferInput)=>request<Transfer>('/api/v1/transfers',{method:'POST',body:JSON.stringify(body)}),
  deleteTransfer:(id:string)=>request<void>(`/api/v1/transfers/${id}`,{method:'DELETE'}),
  budgets:()=>request<Budget[]>('/api/v1/budgets'),
  createBudget:(body:BudgetInput)=>request<Budget>('/api/v1/budgets',{method:'POST',body:JSON.stringify(body)}),
  updateBudget:(id:string,body:BudgetInput)=>request<Budget>(`/api/v1/budgets/${id}`,{method:'PATCH',body:JSON.stringify(body)}),
  deleteBudget:(id:string)=>request<void>(`/api/v1/budgets/${id}`,{method:'DELETE'}),
  goals: (status = '') => request<Goal[]>(`/api/v1/goals${status ? `?status=${status}` : ''}`),
  createGoal: (body: GoalInput) => request<Goal>('/api/v1/goals', { method: 'POST', body: JSON.stringify(body) }),
  updateGoal: (id: string, body: Partial<GoalInput>) => request<Goal>(`/api/v1/goals/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  archiveGoal: (id: string) => request<void>(`/api/v1/goals/${id}`, { method: 'DELETE' }),
  capital: (range: string) => request<CapitalReport>(`/api/v1/analytics/capital?range=${range}`),
  dailyWorth: (range: string) => request<WorthHistory>(`/api/v1/analytics/net-worth?range=${range}&daily=1`),
  netWorth: (range = '6m') => request<NetWorthPoint[]>(`/api/v1/analytics/net-worth?range=${range}`),
  cashFlow: (range = '6m') => request<CashFlowPoint[]>(`/api/v1/analytics/cash-flow?range=${range}`),
  expensesByCategory: (range = '6m') => request<CategoryExpense[]>(`/api/v1/analytics/expenses-by-category?range=${range}`),
  forecast: (window = 6) => request<Forecast>(`/api/v1/analytics/forecast?average_window_months=${window}`),
  templates: () => request<TransactionTemplate[]>('/api/v1/transaction-templates'),
  createTemplate: (body:TemplateInput) => request<TransactionTemplate>('/api/v1/transaction-templates',{method:'POST',body:JSON.stringify(body)}),
  updateTemplate: (id:string,body:TemplateInput) => request<TransactionTemplate>(`/api/v1/transaction-templates/${id}`,{method:'PATCH',body:JSON.stringify(body)}),
  deleteTemplate: (id:string) => request<void>(`/api/v1/transaction-templates/${id}`,{method:'DELETE'}),
  parseQuickEntry: (text:string) => request<QuickParseResult>('/api/v1/quick-entry/parse',{method:'POST',body:JSON.stringify({text})}),
  recurring: () => request<RecurringTransaction[]>('/api/v1/recurring-transactions'),
  createRecurring: (body:RecurringInput) => request<RecurringTransaction>('/api/v1/recurring-transactions',{method:'POST',body:JSON.stringify(body)}),
  updateRecurring: (id:string,body:RecurringInput) => request<RecurringTransaction>(`/api/v1/recurring-transactions/${id}`,{method:'PATCH',body:JSON.stringify(body)}),
  disableRecurring: (id:string) => request<void>(`/api/v1/recurring-transactions/${id}`,{method:'DELETE'}),
  recurringExecutions:(id:string)=>request<RecurringExecution[]>(`/api/v1/recurring-transactions/${id}/executions`),
  csvUpload:(file:File)=>upload<{token:string;source_account:string}>('/api/v1/import/csv/preview?automatic=1',file),
  csvAnalyze:(token:string,account_id:string)=>request<CSVPreview>('/api/v1/import/csv/preview',{method:'POST',body:JSON.stringify({token,account_id})}),
  csvConfirm:(token:string)=>request<{imported:number}>('/api/v1/import/csv/confirm',{method:'POST',body:JSON.stringify({token})}),
  restoreUpload:(file:File)=>upload<RestorePreview>('/api/v1/restore/json/preview',file),
  restoreConfirm:(token:string)=>request<Record<string,number>>('/api/v1/restore/json/confirm',{method:'POST',body:JSON.stringify({token})}),
  downloadExport: (path: 'json' | 'transactions.csv') =>
    send('/api/v1/export/' + path, {}, response => response.blob()),
}
