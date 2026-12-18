import { t, locale } from '../lib/language'
import { ArrowRightLeft, FileUp } from 'lucide-react'
import type { Transaction, Transfer } from '../api/types'
import { TransactionList } from '../components/TransactionList'
import { money } from '../lib/format'

export function TransactionsPage({
  items,
  transfers,
  onDelete,
  onEdit,
  onAddTransfer,
  onImport,
  onDeleteTransfer,
}: {
  items: Transaction[]
  transfers: Transfer[]
  onDelete: (id: string) => void
  onEdit: (item: Transaction) => void
  onAddTransfer: () => void
  onImport: () => void
  onDeleteTransfer: (id: string) => void
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">
        <button onClick={onImport} className="flex items-center gap-2 rounded-xl bg-mint px-4 py-3 text-sm font-semibold text-forest">
          <FileUp size={17} /> {t('Банковская выписка')}
        </button>
        <button
          onClick={onAddTransfer}
          className="flex items-center gap-2 rounded-xl border border-emerald-700 px-4 py-3 text-sm font-semibold text-emerald-800"
        >
          <ArrowRightLeft size={17} />
          {t('Перевод между счетами')}
        </button>
      </div>
      <section className="card px-4 py-2 sm:px-6">
        <TransactionList items={items} onDelete={onDelete} onEdit={onEdit} />
      </section>
      <section className="card p-5">
        <h2 className="font-bold">{t('Переводы')}</h2>
        <div className="mt-3 divide-y">
          {transfers.map((item) => (
            <div key={item.id} className="flex items-center gap-3 py-3 text-sm">
              <ArrowRightLeft size={17} className="text-emerald-700" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {item.from_account_name} → {item.to_account_name}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {new Date(item.occurred_at).toLocaleString(locale())} ·{' '}
                  {item.description || t('Без комментария')}
                </p>
              </div>
              <b>{money(item.amount_minor)}</b>
              <button onClick={() => onDeleteTransfer(item.id)} className="text-xs text-rose-600">
                {t('Удалить')}
              </button>
            </div>
          ))}
          {!transfers.length && <p className="py-8 text-center text-sm text-slate-500">{t('Переводов пока нет')}</p>}
        </div>
      </section>
    </div>
  )
}
