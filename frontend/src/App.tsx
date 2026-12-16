import { t, useLanguage } from './lib/language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { api, setCSRFToken, setUnauthorizedHandler } from './api/client'
import type { User } from './api/types'
import { AuthScreen } from './components/AuthScreen'
import { SessionWorkspace } from './SessionWorkspace'

const sessionEvent = 'finance:session-change'

// Only a change signal crosses tabs. Keep credentials and user data in memory.
function signalSessionChange() {
  try {
    localStorage.setItem(sessionEvent, crypto.randomUUID())
  } catch {
    // Storage may be disabled. Requests still carry the current session token.
  }
}

export default function App() {
  useLanguage()
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)
  const restoration = useRef<ReturnType<typeof api.me> | null>(null)

  const endSession = useCallback(() => {
    setCSRFToken('')
    setUser(null)
    history.replaceState({}, '', '/login')
  }, [])

  useEffect(() => {
    let active = true
    setUnauthorizedHandler(endSession)
    const onSessionChange = (event: StorageEvent) => {
      if (event.key === sessionEvent) endSession()
    }
    window.addEventListener('storage', onSessionChange)
    // Share restoration across Strict Mode's effect replay.
    restoration.current ??= api.me()
    void restoration.current
      .then((response) => {
        if (!active) return
        setCSRFToken(response.csrf_token)
        setUser(response.user)
        if (location.pathname === '/login' || location.pathname === '/register') {
          history.replaceState({}, '', '/')
        }
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) {
          restoration.current = null
          setAuthLoading(false)
        }
      })
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    return () => {
      active = false
      window.removeEventListener('storage', onSessionChange)
      setUnauthorizedHandler(() => {})
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [endSession])

  if (authLoading)
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-canvas">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-700" />
      </div>
    )
  if (!user && !online)
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-canvas px-5 text-center">
        <div>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-amber-700">
            <WifiOff />
          </div>
          <h1 className="mt-4 text-xl font-bold">{t('Нет соединения')}</h1>
          <p className="mt-2 max-w-sm text-sm text-slate-500">
            {t('Статические файлы доступны offline, но для безопасной проверки сессии и финансовых данных требуется сеть.')}
          </p>
        </div>
      </main>
    )
  if (!user)
    return (
      <AuthScreen
        onAuthenticated={(next) => {
          signalSessionChange()
          setUser(next)
        }}
      />
    )
  return (
    <SessionWorkspace
      key={user.id}
      initialUser={user}
      online={online}
      endSession={() => {
        signalSessionChange()
        endSession()
      }}
    />
  )
}
