import { changeLanguage, useLanguage } from '../lib/language'

export function LanguageSwitch() {
  const language = useLanguage()
  return (
    <div
      className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-1"
      role="group"
      aria-label="Language / Язык"
    >
      {(['ru', 'en'] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          onClick={() => changeLanguage(code)}
          className={`rounded-md px-2.5 py-1.5 text-sm font-semibold ${language === code ? 'bg-forest text-white' : 'text-slate-600 hover:bg-mint'}`}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
