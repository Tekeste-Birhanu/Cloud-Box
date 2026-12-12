import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { request } from '../../lib/api'
import type { Account } from '../../types/cloudbox'
import { AccountSettings } from '../account/AccountSettings'
import { DriveShell } from './DriveShell'
import { FolderBrowser } from './FolderBrowser'
import { TrashView } from './TrashView'

export function ProtectedApp({
  dark,
  setDark,
}: {
  dark: boolean
  setDark: (dark: boolean) => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void request<{ authenticated: boolean; user?: Account }>('/api/auth/session')
      .then((result) => {
        if (!active) return
        if (!result.authenticated || !result.user) navigate('/sign-in', { replace: true })
        else {
          setAccount(result.user)
          setDark(result.user.appearance === 'dark')
        }
      })
      .catch(() => {
        if (active)
          setError('CloudBox could not load your session. Check your connection and retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [navigate, setDark])
  if (loading)
    return (
      <div
        className="grid min-h-svh place-content-center gap-[14px] bg-slate-50 text-center text-slate-600 dark:bg-neutral-950 dark:text-neutral-300"
        role="status"
      >
        Loading your CloudBox…
      </div>
    )
  if (error)
    return (
      <div className="grid min-h-svh place-content-center gap-[14px] bg-slate-50 text-center text-slate-600 dark:bg-neutral-950 dark:text-neutral-300">
        <p role="alert">{error}</p>
        <button
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          onClick={() => window.location.reload()}
        >
          Retry
        </button>
      </div>
    )
  if (!account) return null
  return (
    <DriveShell
      account={account}
      dark={dark}
      onAppearanceChange={async (appearance) => {
        await request('/api/auth/appearance', {
          method: 'PATCH',
          body: JSON.stringify({ appearance }),
        })
        setDark(appearance === 'dark')
      }}
    >
      {location.pathname === '/account' ? (
        <AccountSettings account={account} />
      ) : location.pathname === '/trash' ? (
        <TrashView />
      ) : (
        <FolderBrowser />
      )}
    </DriveShell>
  )
}
