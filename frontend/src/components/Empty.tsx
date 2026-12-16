import { WalletCards } from 'lucide-react'

export function Empty({
  title,
  text,
  action,
  onAction,
}: {
  title: string
  text: string
  action: string
  onAction: () => void
}) {
  return (
    <div className="py-10 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-mint text-forest">
        <WalletCards size={22} />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mx-auto mt-1 max-w-xs text-sm text-slate-500">{text}</p>
      <button
        onClick={onAction}
        className="mt-4 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
      >
        {action} →
      </button>
    </div>
  )
}
