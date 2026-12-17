import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Modal } from '../../components/Modal'
import { PasswordInput } from '../../components/PasswordInput'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { request } from '../../lib/api'
import {
  authError,
  authSuccess,
  dangerButton,
  dialogInput,
  dialogLabel,
  driveButton,
  primaryButton,
} from '../../lib/ui'
import type { Account } from '../../types/cloudbox'

export function AccountSettings({ account }: { account: Account }) {
  const navigate = useNavigate()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const actionInFlight = useRef(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [search] = useSearchParams()
  const googleStatus = search.get('google')
  const googleNotice = googleStatus === 'linked' ? 'Google sign-in is linked to this account.' : ''
  const googleError =
    googleStatus && googleStatus !== 'linked'
      ? googleStatus === 'conflict' || googleStatus === 'already-linked'
        ? 'That Google account is linked to another CloudBox account.'
        : 'Google linking could not be completed. You can try again.'
      : ''

  const [googleNoticeDismissed, setGoogleNoticeDismissed] = useState(false)
  const [googleErrorDismissed, setGoogleErrorDismissed] = useState(false)

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result = await request<{ message: string }>('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      setNotice(result.message)
      setCurrentPassword('')
      setNewPassword('')
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not change your password.',
      )
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }
  async function linkGoogle() {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setBusy(true)
    try {
      const result = await request<{ authorizationUrl: string }>('/api/auth/google/link', {
        method: 'POST',
        body: '{}',
      })
      window.location.assign(result.authorizationUrl)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not start Google linking.',
      )
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }
  async function sendDeleteCode() {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result = await request<{ message: string }>('/api/auth/account-deletion/code', {
        method: 'POST',
        body: '{}',
      })
      setNotice(result.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not send the email code.',
      )
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }
  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (actionInFlight.current) return
    actionInFlight.current = true
    setError('')
    setBusy(true)
    try {
      await request('/api/auth/account-deletion/confirm', {
        method: 'POST',
        body: JSON.stringify({ code }),
      })
      navigate('/sign-in', { replace: true })
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not delete the account.',
      )
    } finally {
      actionInFlight.current = false
      setBusy(false)
    }
  }
  return (
    <section className="max-w-[720px]">
      <button
        className="mb-[10px] inline-flex items-center gap-2 border-0 bg-transparent text-sm text-inherit"
        onClick={() => navigate('/my-files')}
      >
        ‹ <span>My Files</span>
      </button>
      <h1 className="mt-[5px] text-[28px] font-semibold tracking-[-0.6px] max-[760px]:text-2xl">
        Account settings
      </h1>
      {(notice || (googleNotice && !googleNoticeDismissed)) && (
        <AutoDismissStatus
          message={notice || googleNotice}
          className={`mt-[14px] ${authSuccess}`}
          onDismiss={() => {
            setNotice('')
            setGoogleNoticeDismissed(true)
          }}
        />
      )}
      {(error || (googleError && !googleErrorDismissed)) && !deleteOpen && (
        <AutoDismissStatus
          message={error || googleError}
          className={`mt-[14px] ${authError}`}
          role="alert"
          onDismiss={() => {
            setError('')
            setGoogleNoticeDismissed(true)
            setGoogleErrorDismissed(true)
          }}
        />
      )}
      <section className="border-b border-slate-200 py-6 dark:border-neutral-800">
        <h2 className="mb-[10px] text-base font-semibold">Personal account</h2>
        <p className="my-[5px] text-sm text-slate-600 dark:text-neutral-400">{account.email}</p>
      </section>
      <section className="border-b border-slate-200 py-6 dark:border-neutral-800">
        <h2 className="mb-[10px] text-base font-semibold">Change password</h2>
        <form className="mt-[14px] grid max-w-[410px] gap-[10px]" onSubmit={changePassword}>
          <label className={dialogLabel} htmlFor="current-password">
            Current password
          </label>
          <PasswordInput
            id="current-password"
            className={dialogInput}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <label className={dialogLabel} htmlFor="account-new-password">
            New password
          </label>
          <PasswordInput
            id="account-new-password"
            className={dialogInput}
            minLength={8}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <button className={primaryButton} disabled={busy}>
            Update password
          </button>
        </form>
      </section>
      <section className="border-b border-slate-200 py-6 dark:border-neutral-800">
        <h2 className="mb-[10px] text-base font-semibold">Google sign-in</h2>
        {account.googleConnected ? (
          <p className="my-[5px] text-sm text-slate-600 dark:text-neutral-400">
            Connected Google account:{' '}
            {account.googleEmail ?? 'Email will appear after you sign in with Google again.'}
          </p>
        ) : (
          <>
            <p className="my-[5px] text-sm text-slate-600 dark:text-neutral-400">
              Connect a Google account to sign in to CloudBox.
            </p>
            <button className={driveButton} disabled={busy} onClick={() => void linkGoogle()}>
              {busy ? 'Connecting…' : 'Connect Google account'}
            </button>
          </>
        )}
      </section>
      <section className="border-b border-slate-200 py-6 dark:border-neutral-800">
        <h2 className="mb-[10px] text-base font-semibold text-red-700 dark:text-red-400">
          Delete account
        </h2>
        <p className="my-[5px] text-sm text-slate-600 dark:text-neutral-400">
          Account deletion permanently removes your CloudBox account and its files and folders.
        </p>
        <button
          className={dangerButton}
          onClick={() => {
            setDeleteOpen(true)
            setError('')
            setNotice('')
          }}
        >
          Delete account
        </button>
      </section>
      <Modal open={deleteOpen} title="Delete your account?" close={() => setDeleteOpen(false)}>
        {deleteOpen && (
          <>
            <p className="mb-4 text-sm leading-[1.55] text-slate-600 dark:text-neutral-400">
              This permanently removes your account and all associated files and folders. You cannot
              undo this action.
            </p>
            <button className={driveButton} disabled={busy} onClick={() => void sendDeleteCode()}>
              {busy ? 'Sending…' : 'Send email code'}
            </button>
            <form onSubmit={deleteAccount}>
              <label className={dialogLabel} htmlFor="delete-code">
                6-digit email code
              </label>
              <input
                id="delete-code"
                className={dialogInput}
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
              {error && (
                <AutoDismissStatus
                  message={error}
                  className={`mt-3 ${authError}`}
                  role="alert"
                  onDismiss={() => setError('')}
                />
              )}
              <div className="mt-[22px] flex justify-end gap-[9px]">
                <button type="button" className={driveButton} onClick={() => setDeleteOpen(false)}>
                  Cancel
                </button>
                <button className={dangerButton} disabled={busy}>
                  {busy ? 'Deleting…' : 'Permanently delete'}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </section>
  )
}
