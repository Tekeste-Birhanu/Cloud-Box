import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { request } from '../../lib/api'
import type { AuthMode } from '../../types/cloudbox'
import { PasswordInput } from '../../components/PasswordInput'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { FolderIcon, LockIcon, MailIcon, MoonIcon, SunIcon } from '../../components/icons'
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
    <AuthFrame dark={dark} toggle={toggle}>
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
              <MailIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-600 dark:text-neutral-400" />
              <input
                id="email"
                className="min-h-12 w-full rounded-lg border border-slate-500 bg-[#f8fafc] py-3 pl-11 pr-3 text-base shadow-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 min-[900px]:text-sm dark:border-neutral-600 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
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
              className="min-h-12 w-full rounded-lg border border-slate-500 bg-[#f8fafc] px-3 text-base shadow-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 min-[900px]:text-sm dark:border-neutral-600 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
              leadingIcon={<LockIcon className="h-5 w-5" />}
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
                  to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}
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
                className="min-h-12 w-full rounded-lg border border-slate-500 bg-[#f8fafc] px-3 text-base shadow-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 min-[900px]:text-sm dark:border-neutral-600 dark:bg-neutral-900 dark:placeholder:text-neutral-300 dark:focus:border-blue-400 dark:focus:ring-blue-400"
                leadingIcon={<LockIcon className="h-5 w-5" />}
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
        <button
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70 min-[900px]:mt-5"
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
          className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-[#f8fafc] px-3 text-sm font-medium shadow-sm transition-colors hover:bg-[#e9eef5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"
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
  children,
}: {
  dark: boolean
  toggle: () => void
  children: ReactNode
}) {
  return (
    <div
      className={`relative grid min-h-dvh bg-[#edf1f5] text-slate-800 min-[900px]:grid-cols-2 max-[899px]:h-dvh max-[899px]:min-h-0 max-[899px]:overflow-hidden dark:bg-neutral-950 dark:text-neutral-100 ${dark ? 'dark' : ''}`}
    >
      <section className="relative hidden overflow-hidden bg-[#2854e8] px-12 py-10 text-white min-[900px]:flex min-[900px]:flex-col xl:px-20 xl:py-14">
        <div className="flex items-center gap-2.5 text-xl font-semibold leading-7 tracking-tight">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#dbeafe]">
            <img className="h-7 w-7" src="/cloudbox-icon.svg" alt="" />
          </span>
          CloudBox
        </div>
        <div className="my-auto w-full max-w-2xl py-10">
          <h2 className="max-w-xl text-[46px] font-semibold leading-[1.04] tracking-[-0.045em] xl:text-[58px]">
            Drop it here.
            <br />
            Find it anywhere.
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-6 text-blue-100">
            Files, photos, and half-finished ideas—organized and ready when you are.
          </p>
          <OnboardingIllustration />
        </div>
        <div className="text-right text-xs text-blue-100">1 GB included</div>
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
        <div className="flex flex-1 items-center justify-center pt-2 min-[900px]:pt-0">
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
    <div className="relative mt-12 h-[260px] max-w-[570px]">
      <div className="absolute bottom-0 left-[8%] top-8 w-[76%] rotate-[-4deg] rounded-2xl border border-black/10 bg-[#ffdf63] p-5 text-slate-950 shadow-[0_18px_40px_rgba(16,32,80,0.22)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">PROJECT NOTES</span>
          <span className="text-[10px] opacity-50">JUN 18</span>
        </div>
        <div className="mt-8 h-2 w-3/4 rounded-full bg-black/15" />
        <div className="mt-3 h-2 w-1/2 rounded-full bg-black/10" />
        <div className="absolute bottom-5 left-5 flex items-center gap-2 text-[11px] font-medium">
          <CheckIcon />
          Updated today
        </div>
      </div>
      <div className="absolute bottom-4 right-0 w-[48%] rotate-[5deg] rounded-2xl border border-black/10 bg-white p-4 text-slate-900 shadow-[0_18px_40px_rgba(16,32,80,0.22)]">
        <div className="flex aspect-[4/2.7] items-end overflow-hidden rounded-xl bg-[#d8ecdf] p-3">
          <div className="h-16 w-16 translate-y-7 rotate-45 rounded-lg bg-[#6a9f7b]" />
          <div className="-ml-2 h-24 w-24 translate-y-10 rotate-45 rounded-lg bg-[#427255]" />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <span className="text-blue-600">
            <ImageIcon />
          </span>
          <div>
            <p className="text-xs font-semibold">Landscape.jpg</p>
            <p className="mt-0.5 text-[10px] text-slate-400">4.8 MB</p>
          </div>
        </div>
      </div>
      <div className="absolute left-0 top-0 flex items-center gap-3 rounded-xl border border-black/10 bg-white px-4 py-3 text-slate-900 shadow-[0_12px_30px_rgba(16,32,80,0.18)]">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <FolderIcon />
        </span>
        <div>
          <p className="text-xs font-semibold">Work</p>
          <p className="text-[10px] text-slate-400">6 items</p>
        </div>
      </div>
    </div>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      className="h-4 w-4"
    >
      <path d="m5 12 4 4L19 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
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

function ImageIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      className="h-5 w-5"
    >
      <rect x="3" y="3" width="18" height="18" rx="3" strokeWidth="1.7" />
      <circle cx="8" cy="8" r="1.5" strokeWidth="1.7" />
      <path
        d="m3 17 5-5 4 4 4-6 5 7"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
