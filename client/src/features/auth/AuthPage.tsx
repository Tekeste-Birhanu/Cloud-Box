import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { rateLimitWaitFor, request } from '../../lib/api'
import type { AuthMode } from '../../types/cloudbox'
import { PasswordInput } from '../../components/PasswordInput'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { RateLimitStatus } from '../../components/RateLimitStatus'
import {
  ClockIcon,
  FolderIcon,
  LockIcon,
  MailIcon,
  MoonIcon,
  SearchIcon,
  StarIcon,
  SunIcon,
  TrashIcon,
} from '../../components/icons'
import { authError } from '../../lib/ui'

export function AuthPage({
  mode,
  dark,
  toggle,
}: {
  mode: AuthMode
  dark: boolean
  toggle: () => void
}) {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const [callbackError] = useState(() => search.get('error'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const submitInFlight = useRef(false)
  const googleSignInInFlight = useRef(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [error, setError] = useState(
    callbackError === 'google-link-required'
      ? 'This Google account uses an existing CloudBox email. Sign in with your password, then link Google in Account Settings.'
      : callbackError
        ? 'Google sign-in could not be completed. Try again or use your email and password.'
        : '',
  )
  const [busy, setBusy] = useState(false)
  const [rateLimitWait, setRateLimitWait] = useState<{ retryAt: number | null } | null>(null)
  const isRegister = mode === 'register'

  useEffect(() => {
    if (!callbackError) return
    navigate(window.location.pathname, { replace: true })
    if (callbackError === 'google-link-required') return
  }, [callbackError, navigate])

  useEffect(() => {
    let active = true
    void request<{ authenticated: boolean }>('/api/auth/session')
      .then((session) => {
        if (active && session.authenticated) navigate('/my-files', { replace: true })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [navigate])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitInFlight.current) return
    setError('')
    setRateLimitWait(null)
    if (isRegister && password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    submitInFlight.current = true
    setBusy(true)
    try {
      await request(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(isRegister ? { appearance: dark ? 'dark' : 'light' } : {}),
        }),
      })
      navigate('/my-files', { replace: true })
    } catch (requestError) {
      const retryWait = rateLimitWaitFor(requestError)
      if (retryWait) {
        setRateLimitWait(retryWait)
        return
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : isRegister
            ? 'We couldn’t create your account. Please try again.'
            : 'We couldn’t sign you in. Please try again.',
      )
    } finally {
      submitInFlight.current = false
      setBusy(false)
    }
  }

  return (
    <AuthFrame dark={dark} toggle={toggle} contentPlacement="start">
      <form className="mx-auto w-full max-w-[400px] py-4 min-[900px]:py-10" onSubmit={submit}>
        <h1 className="mb-4 text-2xl font-semibold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white min-[900px]:mb-6 min-[900px]:text-[30px]">
          {isRegister ? 'Create your account' : 'Sign in to CloudBox'}
        </h1>

        <div className="grid gap-5">
          <div className="grid gap-2">
            <label className="sr-only" htmlFor="email">
              Email address
            </label>
            <div className="relative">
              <MailIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-600 dark:text-neutral-400" />
              <input
                id="email"
                className="min-h-10 w-full rounded-lg border border-slate-300 bg-[#f8fafc] py-2 pl-11 pr-3 text-base outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 max-[899px]:min-h-11 min-[900px]:text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
                type="email"
                name="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Email"
              />
            </div>
          </div>
          <div className="grid gap-2">
            <label className="sr-only" htmlFor="password">
              Password
            </label>
            <PasswordInput
              id="password"
              className="min-h-10 w-full rounded-lg border border-slate-300 bg-[#f8fafc] px-3 text-base outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 max-[899px]:min-h-11 min-[900px]:text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
              leadingIcon={<LockIcon className="h-[18px] w-[18px]" />}
              name="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={isRegister ? 8 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
            />
            {!isRegister && (
              <div className="flex justify-end">
                <Link
                  className="inline-flex min-h-11 items-center text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400"
                  to="/forgot-password"
                  state={{ email }}
                >
                  Forgot password?
                </Link>
              </div>
            )}
          </div>
          {isRegister && (
            <div className="grid gap-2">
              <label className="sr-only" htmlFor="confirm-password">
                Confirm password
              </label>
              <PasswordInput
                id="confirm-password"
                className="min-h-10 w-full rounded-lg border border-slate-300 bg-[#f8fafc] px-3 text-base outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 max-[899px]:min-h-11 min-[900px]:text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
                leadingIcon={<LockIcon className="h-[18px] w-[18px]" />}
                name="confirmPassword"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Confirm password"
              />
            </div>
          )}
        </div>
        {error && (
          <AutoDismissStatus
            message={error}
            className={`mt-3 ${authError}`}
            role="alert"
            onDismiss={() => setError('')}
          />
        )}
        {rateLimitWait && (
          <RateLimitStatus retryAt={rateLimitWait.retryAt} className={`mt-3 ${authError}`} />
        )}
        <button
          className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70 max-[899px]:min-h-11 min-[900px]:mt-5"
          type="submit"
          disabled={busy}
        >
          {busy
            ? isRegister
              ? 'Creating account…'
              : 'Signing in…'
            : isRegister
              ? 'Create account'
              : 'Sign in'}
        </button>
        <div className="my-3 flex items-center gap-3 text-sm text-slate-500 min-[900px]:my-6 dark:text-neutral-300">
          <span className="h-px flex-1 bg-slate-200 dark:bg-neutral-600" />
          or
          <span className="h-px flex-1 bg-slate-200 dark:bg-neutral-600" />
        </div>
        <a
          className="inline-flex min-h-10 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-[#f8fafc] px-3 text-sm font-medium transition-colors hover:bg-[#e9eef5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-[899px]:min-h-11 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"
          href="/api/auth/google"
          aria-disabled={busy || googleBusy}
          onClick={(event) => {
            if (busy || googleSignInInFlight.current) {
              event.preventDefault()
              return
            }
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return
            }
            googleSignInInFlight.current = true
            setGoogleBusy(true)
          }}
        >
          <GoogleIcon />
          <span>{googleBusy ? 'Connecting to Google…' : 'Continue with Google'}</span>
        </a>
        <p className="mt-4 text-center text-sm text-slate-600 dark:text-neutral-300 min-[900px]:mt-7">
          {isRegister ? 'Already have an account?' : 'Don’t have an account?'}{' '}
          <Link
            className="inline-flex min-h-11 items-center px-1 font-medium text-blue-600 dark:text-blue-400"
            to={isRegister ? '/sign-in' : '/register'}
          >
            {isRegister ? 'Sign in' : 'Create account'}
          </Link>
        </p>
      </form>
    </AuthFrame>
  )
}

export function AuthFrame({
  dark,
  toggle,
  contentPlacement = 'center',
  children,
}: {
  dark: boolean
  toggle: () => void
  contentPlacement?: 'center' | 'start'
  children: ReactNode
}) {
  return (
    <div
      className={`relative grid min-h-dvh bg-[#edf1f5] text-slate-800 min-[900px]:grid-cols-2 max-[899px]:h-dvh max-[899px]:min-h-0 max-[899px]:overflow-hidden dark:bg-[#15171a] dark:text-neutral-100 ${dark ? 'dark' : ''}`}
    >
      <section className="relative hidden overflow-hidden border-r border-slate-200 bg-slate-100 px-12 py-10 text-slate-800 dark:border-[#34383e] dark:bg-[#202328] dark:text-neutral-100 min-[900px]:flex min-[900px]:flex-col xl:px-20 xl:py-14">
        <div className="flex items-center gap-2.5 text-xl font-semibold leading-7 tracking-tight">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white dark:bg-[#30343a]">
            <img className="h-7 w-7" src="/cloudbox-icon.svg" alt="" />
          </span>
          CloudBox
        </div>
        <div className="mt-20 w-full max-w-2xl">
          <h2 className="max-w-xl text-[46px] font-semibold leading-[1.04] tracking-[-0.045em] xl:text-[58px]">
            Your files, together in CloudBox.
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-6 text-slate-600 dark:text-neutral-300">
            Store, organize, and find your files in one place.
          </p>
          <OnboardingIllustration />
        </div>
      </section>
      <main className="flex min-h-dvh flex-col px-5 py-4 [padding-top:max(1rem,env(safe-area-inset-top))] [padding-bottom:max(1rem,env(safe-area-inset-bottom))] sm:px-12 sm:py-7 lg:px-14 xl:px-20 max-[899px]:h-full max-[899px]:min-h-0 max-[899px]:overflow-y-auto max-[899px]:overscroll-y-contain [-webkit-overflow-scrolling:touch]">
        <div className="flex items-center">
          <a
            className="flex items-center gap-2.5 text-lg font-semibold min-[900px]:hidden"
            href="/sign-in"
          >
            <img className="h-9 w-9 shrink-0" src="/cloudbox-icon.svg" alt="" />
            CloudBox
          </a>
        </div>
        <div
          className={`flex flex-1 justify-center pt-2 ${contentPlacement === 'start' ? 'items-start min-[900px]:pt-20' : 'items-center min-[900px]:pt-0'}`}
        >
          <div className="w-full">{children}</div>
        </div>
      </main>
      <button
        className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full text-slate-600 transition-colors hover:bg-slate-200 active:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:active:bg-neutral-700 sm:right-6 sm:top-6"
        type="button"
        aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-pressed={dark}
        onClick={toggle}
      >
        {dark ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
      </button>
    </div>
  )
}

function OnboardingIllustration() {
  return (
    <div
      className="mt-8 w-full max-w-[570px] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-[0_12px_28px_rgba(15,23,42,0.16)] dark:border-[#3a3f46] dark:bg-[#292d33] dark:text-neutral-100"
      aria-hidden="true"
    >
      <div className="flex h-[216px] min-w-0">
        <aside className="flex w-[128px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 px-2.5 py-3 text-xs text-slate-600 dark:border-[#3a3f46] dark:bg-[#292d33] dark:text-neutral-400 sm:w-[144px] sm:px-3">
          <div className="mb-4 flex items-center gap-2 px-1 text-xs font-semibold text-slate-800 dark:text-neutral-100">
            <img className="h-5 w-5 shrink-0" src="/cloudbox-icon.svg" alt="" />
            CloudBox
          </div>
          <div className="grid gap-1">
            <PreviewNavigationItem icon={<FolderIcon />} label="My Files" active />
            <PreviewNavigationItem icon={<ClockIcon />} label="Recent" />
            <PreviewNavigationItem icon={<StarIcon />} label="Favorites" />
            <PreviewNavigationItem icon={<TrashIcon />} label="Trash" />
          </div>
          <div className="mt-auto border-t border-slate-200 px-1 pt-2 text-[10px] text-slate-500 dark:border-[#3a3f46] dark:text-neutral-400">
            <div className="flex items-center justify-between gap-2">
              <span>Storage limit</span>
              <span>1 GB</span>
            </div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center border-b border-slate-200 bg-white px-3 dark:border-[#34383e] dark:bg-[#202328]">
            <div className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md bg-slate-100 px-2 text-xs text-slate-500 dark:bg-[#292d33] dark:text-neutral-400">
              <SearchIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Search in CloudBox</span>
            </div>
          </div>
          <div className="min-w-0 flex-1 bg-white px-3 py-3 sm:px-4 dark:bg-[#202328]">
            <h3 className="mb-2 truncate text-sm font-medium text-slate-800 dark:text-neutral-100">My Files</h3>
            <div className="grid">
              <PreviewFileRow icon={<FolderIcon />} name="My Folder" detail="Folder" />
              <PreviewFileRow icon={<PreviewDocumentIcon />} name="Annual report.pdf" detail="PDF" />
              <PreviewFileRow icon={<PreviewImageIcon />} name="Landscape.jpg" detail="Image" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PreviewNavigationItem({
  icon,
  label,
  active = false,
}: {
  icon: ReactNode
  label: string
  active?: boolean
}) {
  return (
    <div
      className={`flex h-7 items-center gap-2 rounded-md px-2 ${active ? 'bg-blue-100 font-medium text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-600 dark:text-neutral-400'}`}
    >
      <span className="grid h-4 w-4 shrink-0 place-items-center [&>svg]:h-3.5 [&>svg]:w-3.5">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </div>
  )
}

function PreviewFileRow({
  icon,
  name,
  detail,
}: {
  icon: ReactNode
  name: string
  detail: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-neutral-800 sm:gap-2.5">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-600 dark:bg-[#292d33] dark:text-neutral-300 [&>svg]:h-4 [&>svg]:w-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-neutral-200">{name}</span>
      <span className="hidden shrink-0 text-[11px] text-slate-500 dark:text-neutral-400 sm:block">{detail}</span>
    </div>
  )
}

function PreviewDocumentIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3h8l5 5v13H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M14 3v5h5M8 13h8m-8 4h8" />
    </svg>
  )
}

function PreviewImageIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8" cy="9" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  )
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09A6.99 6.99 0 0 1 5.48 12c0-.72.12-1.42.36-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.46 1.18 4.93l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}
