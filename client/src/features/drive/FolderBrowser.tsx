import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import {
  ArrowLeftIcon,
  FolderIcon,
  GridViewIcon,
  ListViewIcon,
  MoveIcon,
  MoreVerticalIcon,
  PlusIcon,
  RenameIcon,
} from '../../components/icons'
import { Modal } from '../../components/Modal'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { FolderDestinationPicker } from './FolderDestinationPicker'
import { request } from '../../lib/api'
import { authError, dialogInput, driveButton, primaryButton } from '../../lib/ui'
import type { Dialog, DriveItem, Folder } from '../../types/cloudbox'

const typeViews = [
  { name: 'Photos', label: 'Photo library' },
  { name: 'Documents', label: 'Document library' },
  { name: 'Videos', label: 'Video library' },
  { name: 'Audio', label: 'Audio library' },
  { name: 'Others', label: 'Other files' },
] as const

function TypeViewIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {name === 'Photos' ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="8.5" cy="9" r="1.5" />
          <path d="m21 15-5-5L5 20" />
        </>
      ) : name === 'Documents' ? (
        <>
          <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
          <path d="M14 3v5h5M9 13h6m-6 4h7" />
        </>
      ) : name === 'Videos' ? (
        <>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m10 9 5 3-5 3z" />
        </>
      ) : name === 'Audio' ? (
        <>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </>
      ) : (
        <>
          <circle cx="5" cy="12" r="1" />
          <circle cx="12" cy="12" r="1" />
          <circle cx="19" cy="12" r="1" />
        </>
      )}
    </svg>
  )
}

function ItemActionsMenu({
  item,
  onRename,
  onMove,
}: {
  item: DriveItem
  onRename?: (folder: Folder) => void
  onMove: (item: DriveItem) => void
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="relative flex-none" ref={menuRef}>
      <button
        ref={triggerRef}
        className="grid min-h-9 w-[38px] place-items-center rounded-[7px] border-0 bg-transparent p-0 text-slate-600 hover:bg-blue-50 hover:text-blue-700 aria-expanded:bg-blue-50 aria-expanded:text-blue-700 dark:text-neutral-300 dark:hover:bg-blue-950 dark:hover:text-blue-200 dark:aria-expanded:bg-blue-950 dark:aria-expanded:text-blue-200"
        type="button"
        aria-label={`Actions for ${item.name}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVerticalIcon className="h-5 w-5" />
      </button>
      {open && (
        <div
          className="absolute top-[calc(100%+4px)] right-0 z-[25] grid w-[152px] gap-0.5 rounded-[9px] border border-slate-200 bg-white p-[5px] shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-neutral-700 dark:bg-neutral-900 dark:shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
          aria-label={`${item.name} actions`}
        >
          {item.kind === 'FOLDER' && onRename && (
            <button
              className="flex min-h-9 items-center gap-2 rounded-md border-0 bg-transparent px-2.5 text-left text-[13px] text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
              type="button"
              onClick={() => {
                setOpen(false)
                onRename(item as Folder)
              }}
            >
              <RenameIcon className="h-5 w-5 shrink-0" />
              Rename
            </button>
          )}
          <button
            className="flex min-h-9 items-center gap-2 rounded-md border-0 bg-transparent px-2.5 text-left text-[13px] text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
            type="button"
            onClick={() => {
              setOpen(false)
              onMove(item)
            }}
          >
            <MoveIcon className="h-5 w-5 shrink-0" />
            Move
          </button>
        </div>
      )}
    </div>
  )
}

export function FolderBrowser() {
  const { folderId } = useParams()
  const [itemsByLocation, setItemsByLocation] = useState<Map<string, DriveItem[]>>(() => new Map())
  const [folders, setFolders] = useState<Folder[]>([])
  const [typeViewCounts, setTypeViewCounts] = useState<Record<string, number>>({})
  const [reloadKey, setReloadKey] = useState(0)
  const [loadError, setLoadError] = useState<{ locationId: string | null; message: string } | null>(
    null,
  )
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [value, setValue] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const saveInFlight = useRef(false)
  const [typeView, setTypeView] = useState<string | null>(null)
  const [folderView, setFolderView] = useState<'list' | 'grid'>(() => {
    try {
      return window.localStorage.getItem('cloudbox-folder-view') === 'grid' ? 'grid' : 'list'
    } catch {
      return 'list'
    }
  })

  useEffect(() => {
    let active = true
    void Promise.all([
      request<{ folders: Folder[] }>('/api/folders'),
      request<{ counts: Record<string, number> }>('/api/type-view-counts'),
    ])
      .then(([folderResult, countResult]) => {
        if (active) {
          setFolders(folderResult.folders)
          setTypeViewCounts(countResult.counts)
          setLoadError((current) => (current?.locationId === null ? null : current))
        }
      })
      .catch((requestError) => {
        if (active)
          setLoadError({
            locationId: null,
            message:
              requestError instanceof Error ? requestError.message : 'Could not load this folder.',
          })
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    let active = true
    const locationId = folderId ?? ''
    void request<{ items: DriveItem[] }>(
      `/api/items${folderId ? `?parentId=${encodeURIComponent(folderId)}` : ''}`,
    )
      .then(({ items: nextItems }) => {
        if (active) {
          setItemsByLocation((current) => new Map(current).set(locationId, nextItems))
          setLoadError((current) => (current?.locationId === locationId ? null : current))
        }
      })
      .catch((requestError) => {
        if (active)
          setLoadError({
            locationId,
            message:
              requestError instanceof Error ? requestError.message : 'Could not load this folder.',
          })
      })
    return () => {
      active = false
    }
  }, [folderId, reloadKey])

  function refresh() {
    setItemsByLocation(new Map())
    setLoadError(null)
    setReloadKey((value) => value + 1)
  }

  const locationId = folderId ?? ''
  const currentItems = itemsByLocation.get(locationId) ?? []
  const error =
    loadError && (loadError.locationId === null || loadError.locationId === locationId)
      ? loadError.message
      : ''
  const loading = !itemsByLocation.has(locationId) && !error

  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders])
  const current = folderId ? folderMap.get(folderId) : undefined
  const breadcrumbs = useMemo(() => {
    const result: Folder[] = []
    let parent = current
    while (parent) {
      result.unshift(parent)
      parent = parent.parentId ? folderMap.get(parent.parentId) : undefined
    }
    return result
  }, [current, folderMap])
  const parentFolder = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : undefined
  const folderRows = currentItems.filter((item) => item.kind === 'FOLDER')
  const fileRows = currentItems.filter((item) => item.kind === 'FILE')
  const folderListHeight = folderId
    ? 'max-h-[min(65vh,calc(100%_-_60px))] max-[760px]:max-h-[min(55vh,calc(100%_-_60px))]'
    : 'max-h-[min(65vh,calc(100%_-_160px))] max-[760px]:max-h-[min(55vh,calc(100%_-_200px))]'

  function changeFolderView(view: 'list' | 'grid') {
    setFolderView(view)
    try {
      window.localStorage.setItem('cloudbox-folder-view', view)
    } catch {
      // Keep the selected view for this visit if browser storage is unavailable.
    }
  }

  function openDialog(next: Dialog) {
    setDialog(next)
    setActionError('')
    if (next.type === 'rename') setValue(next.folder.name)
    else setValue('')
    if (next.type === 'move') setDestinationId('')
  }

  const descendants = useMemo(() => {
    if (!dialog || dialog.type !== 'move' || dialog.item.kind !== 'FOLDER') return new Set<string>()
    const result = new Set<string>([dialog.item.id])
    let changed = true
    while (changed) {
      changed = false
      folders.forEach((folder) => {
        if (folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
          result.add(folder.id)
          changed = true
        }
      })
    }
    return result
  }, [dialog, folders])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveInFlight.current) return
    saveInFlight.current = true
    setActionError('')
    setBusy(true)
    try {
      if (dialog?.type === 'create') {
        await request('/api/folders', {
          method: 'POST',
          body: JSON.stringify({ name: value, parentId: folderId ?? null }),
        })
      } else if (dialog?.type === 'rename') {
        await request(`/api/items/${dialog.folder.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: value }),
        })
      } else if (dialog?.type === 'move') {
        await request(`/api/items/${dialog.item.id}/move`, {
          method: 'POST',
          body: JSON.stringify({ parentId: destinationId || null }),
        })
      }
      setDialog(null)
      refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Could not save this change.',
      )
    } finally {
      saveInFlight.current = false
      setBusy(false)
    }
  }

  const showViewToggle = !typeView && !loading && !error && currentItems.length > 0

  return (
    <section className="flex h-full min-h-0 flex-col" aria-labelledby="folder-heading">
      <div className="flex items-center justify-between gap-5">
        <div>
          <h1
            id="folder-heading"
            className={`mt-[5px] text-[28px] font-semibold tracking-[-0.6px] max-[480px]:text-2xl ${!typeView ? 'sr-only' : ''}`}
          >
            {typeView ?? current?.name ?? 'My Files'}
          </h1>
        </div>
      </div>
      {!folderId && !typeView && (
        <nav
          className="mt-3 grid grid-cols-5 gap-3 max-[1100px]:grid-cols-3 max-[760px]:mt-2 max-[760px]:grid-cols-3 max-[760px]:gap-2"
          aria-label="File type views"
        >
          {typeViews.map((view) => (
            <button
              className="flex min-h-[92px] min-w-0 cursor-pointer items-center gap-3 rounded-[11px] border border-slate-200 bg-white p-3.5 text-left text-slate-800 transition-colors hover:border-blue-200 hover:bg-slate-50 dark:border-neutral-800 dark:bg-[#101010] dark:text-neutral-200 dark:hover:border-[#3b4c70] dark:hover:bg-neutral-900 max-[760px]:min-h-[78px] max-[760px]:flex-col max-[760px]:justify-center max-[760px]:gap-[5px] max-[760px]:p-[7px_4px] max-[760px]:text-center"
              type="button"
              key={view.name}
              aria-label={view.label}
              onClick={() => setTypeView(view.name)}
            >
              <span
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-slate-300 max-[760px]:h-7 max-[760px]:w-7 max-[760px]:rounded-lg"
                aria-hidden="true"
              >
                <TypeViewIcon
                  name={view.name}
                  className="h-[22px] w-[22px] max-[760px]:h-[17px] max-[760px]:w-[17px]"
                />
              </span>
              <span className="block min-w-0 max-[760px]:w-full">
                <span className="block min-w-0 break-words text-sm font-medium leading-[1.3] max-[760px]:text-xs">
                  {view.name}
                </span>
                <span className="mt-1 block whitespace-nowrap text-xs text-slate-500 dark:text-neutral-400 max-[760px]:mt-0.5 max-[760px]:text-[11px]">
                  {typeViewCounts[view.name] ?? 0}{' '}
                  {typeViewCounts[view.name] === 1 ? 'file' : 'files'}
                </span>
              </span>
            </button>
          ))}
        </nav>
      )}
      {typeView && (
        <div className="mt-7 grid justify-items-center gap-[14px] rounded-xl border border-dashed border-slate-300 px-5 py-9 text-center text-slate-500 dark:border-neutral-700 dark:text-neutral-400">
          <p className="m-0 text-sm">Files in {typeView} will appear here.</p>
          <button className={driveButton} onClick={() => setTypeView(null)}>
            Back to My Files
          </button>
        </div>
      )}
      {(folderId || showViewToggle) && (
        <div
          className={`flex min-h-10 items-center justify-between gap-3 ${folderId ? 'mb-[6px]' : 'mt-4'}`}
        >
          {folderId ? (
            <Link
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-2 text-sm text-slate-600 no-underline hover:bg-slate-100 hover:text-blue-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
              to={parentFolder ? `/my-files/${parentFolder.id}` : '/my-files'}
              aria-label="Back to parent folder"
            >
              <ArrowLeftIcon className="h-[18px] w-[18px]" />
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}
          {showViewToggle && (
            <div className="shrink-0">
              <div
                className="inline-flex gap-0.5 rounded-[9px] border border-slate-300 bg-slate-50 px-[3px] py-px dark:border-neutral-700 dark:bg-neutral-900"
                role="group"
                aria-label="Folder view"
              >
                <button
                  className={`grid h-10 w-11 place-items-center rounded-md border-0 transition-colors ${folderView === 'list' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
                  type="button"
                  aria-label="List view"
                  aria-pressed={folderView === 'list'}
                  title="List view"
                  onClick={() => changeFolderView('list')}
                >
                  <ListViewIcon className="h-[19px] w-[19px]" />
                </button>
                <button
                  className={`grid h-10 w-11 place-items-center rounded-md border-0 transition-colors ${folderView === 'grid' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={folderView === 'grid'}
                  title="Grid view"
                  onClick={() => changeFolderView('grid')}
                >
                  <GridViewIcon className="h-[19px] w-[19px]" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          className="mt-[22px] flex items-center justify-between gap-4 rounded-[9px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-800"
          role="alert"
        >
          {error}
          <button onClick={() => void refresh()}>Retry</button>
        </div>
      )}
      {!typeView && loading ? (
        <div
          className="mt-[26px] rounded-xl border border-dashed border-slate-300 px-5 py-[50px] text-center text-slate-800 dark:border-neutral-700 dark:text-neutral-200"
          role="status"
        >
          Loading folders…
        </div>
      ) : !typeView && !error && currentItems.length === 0 ? (
        <div className="mt-[26px] rounded-xl border border-dashed border-slate-300 px-5 py-[50px] text-center text-slate-800 dark:border-neutral-700 dark:text-neutral-200">
          <h2 className="mb-[7px] mt-0 text-base font-semibold">This folder is empty</h2>
          <p className="m-0 text-[13px] text-slate-500 dark:text-neutral-400">
            {folderId
              ? 'Create a subfolder to organize this space.'
              : 'Create a folder to start organizing your files.'}
          </p>
        </div>
      ) : (
        !typeView &&
        !error && (
          <div
            className={`drive-folder-list mt-3 min-h-0 flex-none overflow-y-auto overscroll-contain ${folderListHeight} ${folderView === 'list' ? '' : 'grid content-start grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2.5 min-[761px]:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]'}`}
            role="list"
          >
            {[...folderRows, ...fileRows].map((item) => (
              <div
                className={`relative flex min-h-[66px] items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0 hover:bg-slate-50 dark:border-neutral-800 dark:hover:bg-neutral-900 ${folderView === 'grid' ? 'min-h-28 rounded-xl border border-slate-200 p-4 dark:border-neutral-800 max-[760px]:min-h-28' : 'max-[480px]:items-start max-[480px]:px-2.5 max-[480px]:py-[9px]'}`}
                role="listitem"
                key={item.id}
              >
                {item.kind === 'FOLDER' ? (
                  <Link
                    className={`flex min-h-12 min-w-0 flex-1 items-center gap-[13px] text-inherit no-underline ${folderView === 'grid' ? 'flex-col items-start justify-center gap-2.5 pr-[34px]' : ''}`}
                    to={`/my-files/${item.id}`}
                  >
                    <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[9px] bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                      <FolderIcon className="h-[21px] w-[21px]" />
                    </span>
                    <span className="overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
                      {item.name}
                    </span>
                  </Link>
                ) : (
                  <div
                    className={`flex min-h-12 min-w-0 flex-1 items-center gap-[13px] text-slate-700 dark:text-neutral-200 ${folderView === 'grid' ? 'flex-col items-start justify-center gap-2.5 pr-[34px]' : ''}`}
                  >
                    <span
                      className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[9px] bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300"
                      aria-hidden="true"
                    >
                      <svg
                        className="h-[21px] w-[21px]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                        <path d="M14 3v5h5M9 13h6m-6 4h7" />
                      </svg>
                    </span>
                    <span className="overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
                      {item.name}
                    </span>
                  </div>
                )}
                <ItemActionsMenu
                  item={item}
                  onRename={
                    item.kind === 'FOLDER'
                      ? (folder) => openDialog({ type: 'rename', folder })
                      : undefined
                  }
                  onMove={(selectedItem) => openDialog({ type: 'move', item: selectedItem })}
                />
              </div>
            ))}
          </div>
        )
      )}
      {!typeView && (
        <button
          className="fixed right-[18px] bottom-[calc(68px+16px+env(safe-area-inset-bottom))] z-[45] grid h-14 w-14 place-items-center rounded-full border-0 bg-blue-600 text-white shadow-[0_6px_18px_rgba(15,23,42,0.24)] transition-[background-color,box-shadow,transform] hover:bg-blue-700 hover:shadow-[0_8px_22px_rgba(15,23,42,0.28)] active:scale-[0.96] active:bg-blue-800 min-[761px]:right-[max(44px,calc(50vw-680px))] min-[761px]:bottom-7"
          type="button"
          aria-label="Create folder"
          title="Create folder"
          onClick={() => openDialog({ type: 'create' })}
        >
          <PlusIcon className="h-[26px] w-[26px]" />
        </button>
      )}
      {dialog && dialog.type !== 'delete-account' && (
        <Modal
          title={
            dialog.type === 'create'
              ? 'New folder'
              : dialog.type === 'rename'
                ? 'Rename folder'
                : `Move '${dialog.item.name}'`
          }
          close={() => setDialog(null)}
          size={dialog.type === 'move' ? 'wide' : 'default'}
        >
          {dialog.type === 'move' ? (
            <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={save}>
              <FolderDestinationPicker
                folders={folders}
                destinationId={destinationId}
                excludedFolderIds={descendants}
                onNavigate={setDestinationId}
              />
              {actionError && (
                <AutoDismissStatus
                  message={actionError}
                  className={authError}
                  role="alert"
                  onDismiss={() => setActionError('')}
                />
              )}
              <div className="mt-auto flex shrink-0 justify-end gap-[9px] pt-2">
                <button type="button" className={driveButton} onClick={() => setDialog(null)}>
                  Cancel
                </button>
                <button
                  className={primaryButton}
                  disabled={busy || destinationId === (dialog.item.parentId ?? '')}
                >
                  {busy ? 'Moving…' : 'Move here'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={save}>
              <input
                id="folder-name"
                className={dialogInput}
                required
                maxLength={255}
                autoComplete="off"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                autoFocus
              />
              {actionError && (
                <AutoDismissStatus
                  message={actionError}
                  className={authError}
                  role="alert"
                  onDismiss={() => setActionError('')}
                />
              )}
              <div className="mt-[22px] flex justify-end gap-[9px]">
                <button type="button" className={driveButton} onClick={() => setDialog(null)}>
                  Cancel
                </button>
                <button className={primaryButton} disabled={busy}>
                  {busy ? 'Saving…' : dialog.type === 'create' ? 'Create folder' : 'Save'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  )
}
