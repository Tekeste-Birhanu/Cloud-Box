import { useEffect, useState } from 'react'
import { Modal } from '../../components/Modal'
import { ItemActionsMenu } from '../../components/ItemActionsMenu'
import { FolderIcon, RestoreIcon, TrashIcon } from '../../components/icons'
import { ApiError, request } from '../../lib/api'
import { dangerButton, dialogInput, driveButton, driveScrollbarClasses, primaryButton } from '../../lib/ui'
import { DrivePageHeader, readDriveView, saveDriveView, type DriveView } from './DrivePageHeader'
import { DriveFileIcon } from './DriveFileIcon'

type TrashItem = {
  id: string
  parentId: string | null
  name: string
  kind: 'FOLDER' | 'FILE'
  trashedAt: string
}
export function TrashView() {
  const [items, setItems] = useState<TrashItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [restoreItem, setRestoreItem] = useState<TrashItem | null>(null)
  const [restoreName, setRestoreName] = useState('')
  const [deleteItem, setDeleteItem] = useState<TrashItem | null>(null)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<DriveView>(readDriveView)
  const [emptyTrashConfirm, setEmptyTrashConfirm] = useState(false)
  const [actionNotice, setActionNotice] = useState<{
    message: string
    role: 'status' | 'alert'
  } | null>(null)

  function changeView(nextView: DriveView) {
    setView(nextView)
    saveDriveView(nextView)
  }

  useEffect(() => {
    let active = true
    void request<{ items: TrashItem[] }>('/api/trash')
      .then(({ items: result }) => {
        if (active) setItems(result)
      })
      .catch((requestError) => {
        if (active)
          setError(requestError instanceof Error ? requestError.message : 'Could not load Trash.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    if (!actionNotice) return
    const timeoutId = window.setTimeout(() => setActionNotice(null), 7000)
    return () => window.clearTimeout(timeoutId)
  }, [actionNotice])

  async function restore(item: TrashItem, name?: string) {
    setBusy(true)
    setActionError('')
    try {
      await request(`/api/trash/${item.id}/restore`, {
        method: 'POST',
        body: name === undefined ? '{}' : JSON.stringify({ name }),
      })
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      setRestoreItem(null)
    } catch (requestError) {
      if (
        requestError instanceof ApiError &&
        requestError.code === 'NAME_IN_USE' &&
        name === undefined
      ) {
        setRestoreName(`${item.name} (restored)`)
        setRestoreItem(item)
        return
      }
      setActionError(
        requestError instanceof Error ? requestError.message : 'Could not restore this item.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function permanentlyDelete() {
    if (!deleteItem) return
    setBusy(true)
    setActionError('')
    try {
      await request(`/api/trash/${deleteItem.id}`, { method: 'DELETE' })
      setItems((current) => current.filter((item) => item.id !== deleteItem.id))
      setDeleteItem(null)
      window.dispatchEvent(new Event('cloudbox:storage-changed'))
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not permanently delete this item.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function restoreAll() {
    const snapshot = items
    if (!snapshot.length) return
    setBusy(true)
    setActionNotice(null)
    const results = await Promise.allSettled(
      snapshot.map((item) =>
        request(`/api/trash/${item.id}/restore`, { method: 'POST', body: '{}' }),
      ),
    )
    const restoredIds = new Set<string>()
    let conflicts = 0
    let otherFailures = 0
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') restoredIds.add(snapshot[index].id)
      else if (result.reason instanceof ApiError && result.reason.code === 'NAME_IN_USE')
        conflicts += 1
      else otherFailures += 1
    })
    setItems((current) => current.filter((item) => !restoredIds.has(item.id)))
    const restored = restoredIds.size
    const failures = conflicts + otherFailures
    const failureDetails = [
      conflicts
        ? `${conflicts} ${conflicts === 1 ? 'item has' : 'items have'} a name conflict`
        : '',
      otherFailures
        ? `${otherFailures} ${otherFailures === 1 ? 'item couldn’t' : 'items couldn’t'} be restored for another reason`
        : '',
    ]
      .filter(Boolean)
      .join('; ')
    const message =
      failures === 0
        ? `Restored all ${restored} ${restored === 1 ? 'item' : 'items'}.`
        : `Restored ${restored} of ${snapshot.length} ${snapshot.length === 1 ? 'item' : 'items'}. ${failureDetails}. Unrestored items remain in Trash.`
    setActionNotice({ message, role: failures ? 'alert' : 'status' })
    setBusy(false)
  }

  async function emptyTrash() {
    const snapshot = items
    if (!snapshot.length) return
    setBusy(true)
    setActionNotice(null)
    setEmptyTrashConfirm(false)
    const results = await Promise.allSettled(
      snapshot.map((item) => request(`/api/trash/${item.id}`, { method: 'DELETE' })),
    )
    const deletedIds = new Set<string>()
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') deletedIds.add(snapshot[index].id)
    })
    setItems((current) => current.filter((item) => !deletedIds.has(item.id)))
    if (deletedIds.size) window.dispatchEvent(new Event('cloudbox:storage-changed'))
    const failures = snapshot.length - deletedIds.size
    setActionNotice({
      message: failures
        ? `Permanently deleted ${deletedIds.size} of ${snapshot.length} ${snapshot.length === 1 ? 'item' : 'items'}. ${failures} ${failures === 1 ? 'item remains' : 'items remain'} in Trash.`
        : 'Trash emptied.',
      role: failures ? 'alert' : 'status',
    })
    setBusy(false)
  }

  return (
    <section className="flex h-full min-h-0 flex-col" aria-labelledby="trash-heading">
      <DrivePageHeader
        title="Trash"
        titleId="trash-heading"
        view={view}
        onViewChange={changeView}
        showViewToggle={!loading && !error && items.length > 0}
      />
      {!loading && !error && items.length > 0 && (
        <div className="mb-3 flex items-center gap-2" role="group" aria-label="Trash actions">
          <button
            className={`${driveButton} gap-2`}
            type="button"
            disabled={busy}
            onClick={() => void restoreAll()}
          >
            <RestoreIcon className="h-4 w-4 shrink-0" />
            Restore all
          </button>
          <button
            className={`${dangerButton} gap-2`}
            type="button"
            disabled={busy}
            onClick={() => {
              setActionError('')
              setEmptyTrashConfirm(true)
            }}
          >
            <TrashIcon className="h-4 w-4 shrink-0" />
            Empty Trash
          </button>
        </div>
      )}
      {actionNotice && (
        <div
          className={`mb-3 flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${actionNotice.role === 'alert' ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'}`}
          role={actionNotice.role}
        >
          <span>{actionNotice.message}</span>
          <button
            className="shrink-0 border-0 bg-transparent p-0 text-current opacity-70 hover:opacity-100"
            type="button"
            aria-label="Dismiss message"
            onClick={() => setActionNotice(null)}
          >
            ×
          </button>
        </div>
      )}
      {loading ? (
        <p className="text-sm text-slate-500 dark:text-neutral-400" role="status">
          Loading Trash…
        </p>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="m-0 text-sm text-red-700 dark:text-red-300">{error}</p>
          <button
            className={driveButton}
            type="button"
            onClick={() => {
              setLoading(true)
              setError('')
              setReloadKey((current) => current + 1)
            }}
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-slate-300 px-5 py-12 text-center dark:border-neutral-700">
          <TrashIcon className="h-7 w-7 text-slate-400 dark:text-neutral-500" />
          <p className="m-0 text-sm text-slate-600 dark:text-neutral-300">Trash is empty.</p>
        </div>
      ) : (
        <div
          className={`${driveScrollbarClasses} drive-folder-list min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto ${busy ? 'pointer-events-none opacity-60' : ''} ${view === 'grid' ? 'grid content-start grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2.5 min-[761px]:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]' : ''}`}
          role="list"
          aria-busy={busy}
        >
          {items.map((item) => (
            <div
              className={`relative flex min-h-[66px] min-w-0 items-center gap-[13px] border-b border-slate-100 px-4 py-2 last:border-0 dark:border-neutral-800 ${view === 'grid' ? 'h-28 flex-col items-start gap-1 rounded-xl border p-3 dark:border-neutral-800' : ''}`}
              role="listitem"
              key={item.id}
            >
              <span
                className={`grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[9px] ${item.kind === 'FILE' ? 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300' : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'}`}
              >
                {item.kind === 'FOLDER' ? (
                  <FolderIcon className="h-[21px] w-[21px]" />
                ) : (
                  <DriveFileIcon name={item.name} />
                )}
              </span>
              <div className={`min-w-0 flex-1 ${view === 'grid' ? 'w-full self-center' : ''}`}>
                <p className="m-0 min-w-0 truncate text-sm font-medium">{item.name}</p>
                <p className="mb-0 mt-1 text-xs text-slate-500 dark:text-neutral-400">
                  Deleted{' '}
                  {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
                    new Date(item.trashedAt),
                  )}
                </p>
              </div>
              <div className={view === 'grid' ? 'absolute top-3 right-3' : ''}>
                <ItemActionsMenu
                  itemName={item.name}
                  actions={[
                    {
                      label: 'Restore',
                      icon: <RestoreIcon className="h-5 w-5 shrink-0" />,
                      onSelect: () => {
                        if (!busy) void restore(item)
                      },
                    },
                    {
                      label: 'Delete forever',
                      icon: <TrashIcon className="h-5 w-5 shrink-0" />,
                      tone: 'danger',
                      onSelect: () => {
                        if (!busy) {
                          setActionError('')
                          setDeleteItem(item)
                        }
                      },
                    },
                  ]}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(restoreItem)}
        title="Choose a new name"
        close={() => {
          if (!busy) {
            setRestoreItem(null)
            setActionError('')
          }
        }}
      >
        {restoreItem && (
          <>
            <p className="mt-0 text-sm text-slate-600 dark:text-neutral-300">
              “{restoreItem.name}” already exists in its original folder. Enter a different name to
              restore this item.
            </p>
            <label className="mb-2 block text-sm font-medium" htmlFor="restore-name">
              New name
            </label>
            <input
              id="restore-name"
              className={dialogInput}
              value={restoreName}
              onChange={(event) => setRestoreName(event.target.value)}
              maxLength={255}
            />
            {actionError && (
              <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
                {actionError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                className={driveButton}
                type="button"
                disabled={busy}
                onClick={() => setRestoreItem(null)}
              >
                Cancel
              </button>
              <button
                className={primaryButton}
                type="button"
                disabled={busy || !restoreName.trim()}
                onClick={() => void restore(restoreItem, restoreName)}
              >
                {busy ? 'Restoring…' : 'Restore'}
              </button>
            </div>
          </>
        )}
      </Modal>
      <Modal
        open={Boolean(deleteItem)}
        title="Delete forever?"
        close={() => {
          if (!busy) {
            setDeleteItem(null)
            setActionError('')
          }
        }}
      >
        {deleteItem && (
          <>
            <p className="mt-0 text-sm text-slate-600 dark:text-neutral-300">
              “{deleteItem.name}”{deleteItem.kind === 'FOLDER' ? ' and everything inside it' : ''}{' '}
              will be permanently deleted. This cannot be undone.
            </p>
            {actionError && (
              <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
                {actionError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                className={driveButton}
                type="button"
                disabled={busy}
                onClick={() => setDeleteItem(null)}
              >
                Cancel
              </button>
              <button
                className={dangerButton}
                type="button"
                disabled={busy}
                onClick={() => void permanentlyDelete()}
              >
                {busy ? 'Deleting…' : 'Delete forever'}
              </button>
            </div>
          </>
        )}
      </Modal>
      <Modal
        open={emptyTrashConfirm}
        title="Empty Trash?"
        close={() => {
          if (!busy) setEmptyTrashConfirm(false)
        }}
      >
        {emptyTrashConfirm && (
          <>
            <p className="mt-0 text-sm text-slate-600 dark:text-neutral-300">
              This permanently deletes all {items.length} {items.length === 1 ? 'item' : 'items'}{' '}
              shown in Trash, including everything inside trashed folders. This cannot be undone.
            </p>
            {actionError && (
              <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
                {actionError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                className={driveButton}
                type="button"
                disabled={busy}
                onClick={() => setEmptyTrashConfirm(false)}
              >
                Cancel
              </button>
              <button
                className={dangerButton}
                type="button"
                disabled={busy || items.length === 0}
                onClick={() => void emptyTrash()}
              >
                {busy ? 'Emptying…' : 'Empty Trash'}
              </button>
            </div>
          </>
        )}
      </Modal>
    </section>
  )
}
