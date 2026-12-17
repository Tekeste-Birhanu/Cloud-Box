import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { PasswordInput } from '../../components/PasswordInput'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { RateLimitStatus } from '../../components/RateLimitStatus'
import { LockIcon, MailIcon } from '../../components/icons'
import { rateLimitWaitFor, request } from '../../lib/api'
import { AuthFrame } from './AuthPage'
import { authError, authSuccess } from '../../lib/ui'

type AuthPageProps = { dark: boolean; toggle: () => void }

const inputClassName =
  'min-h-12 w-full rounded-lg border border-slate-500 bg-[#f8fafc] px-3 text-base shadow-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 min-[900px]:text-sm dark:border-neutral-500 dark:bg-neutral-950 dark:placeholder:text-neutral-400 dark:focus:ring-blue-950'

export function ResetRequestPage({ dark, toggle }: AuthPageProps) {
  const location = useLocation()
  const locationState = location.state as { email?: unknown } | null
  const [email, setEmail] = useState(
    typeof locationState?.email === 'string' ? locationState.email : '',
  )
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [rateLimitWait, setRateLimitWait] = useState<{ retryAt: number | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const actionInFlight = useRef(false)
  const navigate = useNavigate()

  async function sendCode() {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setRateLimitWait(null)
    setMessage('')
    setBusy(true)
    try {
      const result = await request<{ message: string }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      })
      setSent(true)
      setCode('')
      setMessage(result.message)
    } catch (requestError) {
      const retryWait = rateLimitWaitFor(requestError)
      if (retryWait) {
        setRateLimitWait(retryWait)
        return
      }
      setError(requestError instanceof Error ? requestError.message : 'Please try again.')
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await sendCode()
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setRateLimitWait(null)
    setBusy(true)
    try {
      await request('/api/auth/password-reset/verify', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), code }),
      })
      navigate('/reset-password', { replace: true })
    } catch (requestError) {
      const retryWait = rateLimitWaitFor(requestError)
      if (retryWait) {
        setRateLimitWait(retryWait)
        return
      }
      setError(requestError instanceof Error ? requestError.message : 'Please try again.')
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }

  return (
    <AuthFrame dark={dark} toggle={toggle}>
      <form
        className="mx-auto w-full max-w-[400px] py-4 min-[900px]:py-10"
        onSubmit={sent ? verifyCode : requestCode}
      >
        <h1 className="mb-3 text-2xl font-semibold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white min-[900px]:text-[30px]">
          {sent ? 'Check your email' : 'Reset password'}
        </h1>
        {sent && message && (
          <AutoDismissStatus
            message={message}
            className={`mb-6 mt-[14px] ${authSuccess}`}
            onDismiss={() => setMessage('')}
          />
        )}
        {!sent && (
          <p className="mb-6 text-sm leading-6 text-slate-600 dark:text-neutral-300">
            Enter your email to request a recovery code.
          </p>
        )}
        <div className="grid gap-2">
          <label className="sr-only" htmlFor="reset-email">
            Email address
          </label>
          <div className="relative">
            <MailIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-600 dark:text-neutral-400" />
            <input
              id="reset-email"
              className={`${inputClassName} py-3 pl-11 pr-3 read-only:bg-[#f8fafc] read-only:text-slate-800 dark:read-only:bg-neutral-950 dark:read-only:text-neutral-100`}
              type="email"
              required
              autoComplete="email"
              readOnly={sent}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Email"
            />
          </div>
        </div>

        {sent && (
          <div className="mt-5 grid gap-2">
            <label className="sr-only" htmlFor="reset-code">
              Six-digit code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="reset-code"
                className={`${inputClassName} min-w-0 flex-1 py-3 pl-3 pr-3 ${code ? 'tracking-[0.3em]' : ''}`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/gu, '').slice(0, 6))}
                placeholder="6-digit code"
                aria-describedby="reset-code-help"
              />
              <button
                className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70"
                type="submit"
                disabled={busy}
              >
                {busy ? 'Confirming…' : 'Confirm'}
              </button>
            </div>
            <p
              id="reset-code-help"
              className="text-sm leading-5 text-slate-500 dark:text-neutral-400"
            >
              The code expires in 10 minutes.
            </p>
          </div>
        )}

        {rateLimitWait && (
          <RateLimitStatus
            retryAt={rateLimitWait.retryAt}
            className={`mt-4 ${authError} leading-5`}
          />
        )}
        {error && (
          <AutoDismissStatus
            message={error}
            className={`mt-4 ${authError} leading-5`}
            role="alert"
            onDismiss={() => setError('')}
          />
        )}

        {!sent && (
          <button
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70"
            type="submit"
            disabled={busy}
          >
            {busy ? 'Sending…' : 'Send recovery code'}
          </button>
        )}
        {sent && (
          <button
            className="mt-1 min-h-11 w-full text-sm text-slate-600 hover:text-slate-900 disabled:opacity-60 dark:text-neutral-300 dark:hover:text-white"
            type="button"
            disabled={busy}
            onClick={() => void sendCode()}
          >
            Resend code
          </button>
        )}
        <p className="mt-2 flex justify-center text-sm text-slate-600 dark:text-neutral-300">
          <Link
            className="inline-flex min-h-11 items-center px-1 font-medium text-blue-600 dark:text-blue-400"
            to="/sign-in"
          >
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  )
}

export function ResetCompletePage({ dark, toggle }: AuthPageProps) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitInFlight = useRef(false)
  const [checkingAuthorization, setCheckingAuthorization] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    void request<{ authorized: boolean }>('/api/auth/password-reset/status')
      .then(({ authorized }) => {
        if (active && !authorized) navigate('/forgot-password', { replace: true })
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Please try again.')
        }
      })
      .finally(() => {
        if (active) setCheckingAuthorization(false)
      })
    return () => {
      active = false
    }
  }, [navigate])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitInFlight.current) return
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    submitInFlight.current = true
    setBusy(true)
    try {
      await request('/api/auth/password-reset/complete', {
        method: 'POST',
        body: JSON.stringify({ password }),
      })
      navigate('/my-files', { replace: true })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Please try again.')
    } finally {
      submitInFlight.current = false
      setBusy(false)
    }
  }

  return (
    <AuthFrame dark={dark} toggle={toggle}>
      {checkingAuthorization ? (
        <p
          className="mx-auto w-full max-w-[400px] py-4 text-sm text-slate-600 dark:text-neutral-300 min-[900px]:py-10"
          role="status"
        >
          Checking your recovery code…
        </p>
      ) : (
        <form className="mx-auto w-full max-w-[400px] py-4 min-[900px]:py-10" onSubmit={submit}>
          <h1 className="mb-3 text-2xl font-semibold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white min-[900px]:text-[30px]">
            Choose a new password
          </h1>
          <p className="mb-7 text-sm leading-6 text-slate-600 dark:text-neutral-300">
            Your recovery code is verified. Set a new password for your CloudBox account.
          </p>

          <div className="grid gap-5">
            <div className="grid gap-2">
              <label className="sr-only" htmlFor="new-password">
                New password
              </label>
              <PasswordInput
                id="new-password"
                className={inputClassName}
                leadingIcon={<LockIcon className="h-5 w-5" />}
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="New password"
              />
            </div>
            <div className="grid gap-2">
              <label className="sr-only" htmlFor="confirm-new-password">
                Confirm password
              </label>
              <PasswordInput
                id="confirm-new-password"
                className={inputClassName}
                leadingIcon={<LockIcon className="h-5 w-5" />}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Confirm password"
              />
            </div>
          </div>

          {error && (
            <AutoDismissStatus
              message={error}
              className={`mt-4 ${authError} leading-5`}
              role="alert"
              onDismiss={() => setError('')}
            />
          )}
          <button
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70"
            type="submit"
            disabled={busy}
          >
            {busy ? 'Updating password…' : 'Set new password'}
          </button>
          <p className="mt-6 text-center text-sm text-slate-600 dark:text-neutral-300">
            <Link className="font-medium text-blue-600 dark:text-blue-400" to="/sign-in">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthFrame>
  )
}
