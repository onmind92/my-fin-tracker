import { t } from '../lib/language'
import { CreditCard } from 'lucide-react'
import type { Account } from '../api/types'
import { Empty } from '../components/Empty'
import { accountType, money } from '../lib/format'

export function AccountsPage({ accounts, onAdd }: { accounts: Account[]; onAdd: () => void }) {
  return accounts.length ? (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {accounts.map((account) => (
        <article
          key={account.id}
          className={`card overflow-hidden p-5 ${!account.is_active ? 'opacity-55' : ''}`}
        >
          <div className="flex items-start justify-between">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-mint text-forest">
              <CreditCard size={20} />
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${account.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
            >
              {account.is_active ? t('Активен') : t('Неактивен')}
            </span>
          </div>
          <h2 className="mt-5 font-bold">{account.name}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {accountType[account.type]} · {account.currency}
          </p>
          <p className="mt-5 text-2xl font-bold tracking-tight tabular-nums">
            {money(account.current_balance_minor)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {t('Начальный баланс:')} {money(account.opening_balance_minor)}
          </p>
        </article>
      ))}
    </div>
  ) : (
    <div className="card">
      <Empty
        title={t('Счетов пока нет')}
        text={t('Создайте первый счёт, чтобы начать вести финансы.')}
        action={t('Создать счёт')}
        onAction={onAdd}
      />
    </div>
  )
}
