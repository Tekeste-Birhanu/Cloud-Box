import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router'
import {
  FolderIcon,
  MoveIcon,
  NewFolderIcon,
  PlusIcon,
  RenameIcon,
  TrashIcon,
  UploadIcon,
} from '../../components/icons'
import { Modal } from '../../components/Modal'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { ItemActionsMenu } from '../../components/ItemActionsMenu'
import { FolderDestinationPicker } from './FolderDestinationPicker'
import { UploadDialog, type UploadProgress } from './UploadDialog'
import { request } from '../../lib/api'
import { authError, dialogInput, driveButton, primaryButton } from '../../lib/ui'
import type { Dialog, DriveItem, Folder } from '../../types/cloudbox'
import { DriveActionContext } from './DriveActionContext'
import { DrivePageHeader, readDriveView, saveDriveView, type DriveView } from './DrivePageHeader'

const typeViews = [
  { name: 'Photos', label: 'Photo library' },
  { name: 'Documents', label: 'Document library' },
  { name: 'Videos', label: 'Video library' },
  { name: 'Audio', label: 'Audio library' },
  { name: 'Others', label: 'Other files' },
] as const

type UploadConflictChoice = 'replace' | 'keep-both' | 'cancel'
type UploadConflictPrompt = {
  name: string
  canReplace: boolean
  choice: 'replace' | 'keep-both'
  resolve: (choice: UploadConflictChoice) => void
}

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

export function FolderBrowser() {
  const { registerNewMenuHandler } = useContext(DriveActionContext)
  const navigate = useNavigate()
  const { folderId } = useParams()
  const [itemsByLocation, setItemsByLocation] = useState<Map<string, DriveItem[]>>(() => new Map())
  const [folders, setFolders] = useState<Folder[]>([])
  const [typeViewCounts, setTypeViewCounts] = useState<Record<string, number>>({})
  const [reloadKey, setReloadKey] = useState(0)
  const [loadError, setLoadError] = useState<{ locationId: string | null; message: string } | null>(
    null,
  )
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadConflict, setUploadConflict] = useState<UploadConflictPrompt | null>(null)
  const [selectedUploadFiles, setSelectedUploadFiles] = useState<File[]>([])
  const [uploadProgress, setUploadProgress] = useState<UploadProgress[]>([])
  const [uploadPanelCollapsed, setUploadPanelCollapsed] = useState(false)
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [addMenuPlacement, setAddMenuPlacement] = useState<'floating' | 'sidebar'>('floating')
  const [value, setValue] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [moveName, setMoveName] = useState('')
  const [moveNameVisible, setMoveNameVisible] = useState(false)
  const [actionError, setActionError] = useState('')
  const [trashNotice, setTrashNotice] = useState<{ message: string; role: 'status' | 'alert' } | null>(null)
  const [busy, setBusy] = useState(false)
  const saveInFlight = useRef(false)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const addMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const [typeView, setTypeView] = useState<string | null>(null)
  const [folderView, setFolderView] = useState<DriveView>(readDriveView)

  useEffect(() => {
    if (!typeView) {
      registerNewMenuHandler(() => {
        setAddMenuPlacement('sidebar')
        setAddMenuOpen((open) => !open)
      })
    } else {
      registerNewMenuHandler(null)
    }
    return () => registerNewMenuHandler(null)
  }, [registerNewMenuHandler, typeView])

  useEffect(() => {
    if (!addMenuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !addMenuRef.current?.contains(event.target) &&
        !document.querySelector('[aria-label="New"]')?.contains(event.target)
      ) {
        setAddMenuOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAddMenuOpen(false)
        if (addMenuPlacement === 'sidebar') {
          document.querySelector<HTMLButtonElement>('[aria-label="New"]')?.focus()
        } else {
          addMenuTriggerRef.current?.focus()
        }
      }
    }
    const closeWhenHidden = () => {
      if (document.hidden) setAddMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('visibilitychange', closeWhenHidden)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('visibilitychange', closeWhenHidden)
    }
  }, [addMenuOpen, addMenuPlacement])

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
  function changeFolderView(view: DriveView) {
    setFolderView(view)
    saveDriveView(view)
  }

  function openDialog(next: Dialog) {
    setDialog(next)
    setActionError('')
    if (next.type === 'rename') setValue(next.item.name)
    else setValue('')
    if (next.type === 'move') {
      setDestinationId('')
      setMoveName('')
      setMoveNameVisible(false)
    }
  }

  async function moveToTrash(item: DriveItem) {
    if (busy) return
    setBusy(true)
    setActionError('')
    try {
      await request(`/api/items/${item.id}/trash`, { method: 'POST', body: '{}' })
      setTrashNotice({ message: `Moved “${item.name}” to Trash.`, role: 'status' })
      refresh()
    } catch (requestError) {
      setTrashNotice({
        message: requestError instanceof Error ? requestError.message : 'Could not move this item to Trash.',
        role: 'alert',
      })
    } finally {
      setBusy(false)
    }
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
        await request(`/api/items/${dialog.item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: value }),
        })
      } else if (dialog?.type === 'move') {
        await request(`/api/items/${dialog.item.id}/move`, {
          method: 'POST',
          body: JSON.stringify({
            parentId: destinationId || null,
            ...(moveName.trim() ? { name: moveName } : {}),
          }),
        })
      }
      setDialog(null)
      refresh()
    } catch (requestError) {
      if (dialog?.type === 'move') setMoveNameVisible(true)
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : dialog?.type === 'create'
            ? 'We couldn’t create this folder. Please try again.'
            : dialog?.type === 'rename'
              ? 'We couldn’t rename this item. Please try again.'
              : 'We couldn’t move this item. Please try again.',
      )
    } finally {
      saveInFlight.current = false
      setBusy(false)
    }
  }

  const showViewToggle = !typeView && !loading && !error && currentItems.length > 0

  return (
    <section className="relative flex h-full min-h-0 flex-col" aria-labelledby="folder-heading">
      {!folderId && !typeView && (
        <nav
          className="mt-3 mb-4 grid grid-cols-5 gap-3 max-[1100px]:grid-cols-3 max-[760px]:mt-2 max-[760px]:grid-cols-3 max-[760px]:gap-2"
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
                <span className="mt-1 block whitespace-nowrap text-xs text-slate-500 dark:text-neutral-400 max-[760px]:mt-0.5">
                  {typeViewCounts[view.name] ?? 0}{' '}
                  {typeViewCounts[view.name] === 1 ? 'file' : 'files'}
                </span>
              </span>
            </button>
          ))}
        </nav>
      )}
      <DrivePageHeader
        title={typeView ?? current?.name ?? 'My Files'}
        titleId="folder-heading"
        backHref={folderId ? (parentFolder ? `/my-files/${parentFolder.id}` : '/my-files') : undefined}
        view={folderView}
        onViewChange={changeFolderView}
        showViewToggle={showViewToggle}
      />
      {typeView && (
        <div className="mt-7 grid justify-items-center gap-[14px] rounded-xl border border-dashed border-slate-300 px-5 py-9 text-center text-slate-500 dark:border-neutral-700 dark:text-neutral-400">
          <p className="m-0 text-sm">Files in {typeView} will appear here.</p>
          <button className={driveButton} onClick={() => setTypeView(null)}>
            Back to My Files
          </button>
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
            className={`drive-folder-list mt-0 min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain ${folderView === 'list' ? '' : 'grid content-start grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2.5 min-[761px]:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]'}`}
            role="list"
          >
            {[...folderRows, ...fileRows].map((item) => (
              <div
                className={`relative flex min-h-[66px] min-w-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0 hover:bg-slate-50 dark:border-neutral-800 dark:hover:bg-neutral-900 ${folderView === 'grid' ? 'h-28 rounded-xl border border-slate-200 p-4 dark:border-neutral-800' : 'max-[480px]:items-start max-[480px]:px-2.5 max-[480px]:py-[9px]'}`}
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
                    <span className="min-w-0 max-w-full overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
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
                    <span className="min-w-0 max-w-full overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
                      {item.name}
                    </span>
                  </div>
                )}
                <div className={folderView === 'grid' ? 'absolute top-4 right-4' : 'shrink-0'}>
                  <ItemActionsMenu
                    itemName={item.name}
                    actions={[
                      { label: 'Rename', icon: <RenameIcon className="h-5 w-5 shrink-0" />, onSelect: () => openDialog({ type: 'rename', item }) },
                      { label: 'Move', icon: <MoveIcon className="h-5 w-5 shrink-0" />, onSelect: () => openDialog({ type: 'move', item }) },
                      { label: 'Move to Trash', icon: <TrashIcon className="h-5 w-5 shrink-0" />, tone: 'danger', onSelect: () => {
                      setActionError('')
                      void moveToTrash(item)
                      } },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        )
      )}
      {!typeView && (
        createPortal(
          <div
            ref={addMenuRef}
            className={`fixed z-[45] ${addMenuPlacement === 'sidebar' ? 'left-[18px] top-[128px] z-[70] max-[760px]:right-[18px] max-[760px]:bottom-[calc(68px+16px+env(safe-area-inset-bottom))] max-[760px]:left-auto max-[760px]:top-auto' : 'right-[18px] bottom-[calc(68px+16px+env(safe-area-inset-bottom))] min-[761px]:right-[max(44px,calc(50vw-680px))] min-[761px]:bottom-7'}`}
          >
            {addMenuOpen && (
              <div
                className={`absolute ${addMenuPlacement === 'sidebar' ? 'left-0 top-[calc(100%+8px)] max-[760px]:right-0 max-[760px]:bottom-[calc(100%+10px)] max-[760px]:left-auto max-[760px]:top-auto' : 'right-0 bottom-[calc(100%+10px)]'} grid w-[210px] gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.16)] dark:border-neutral-700 dark:bg-neutral-900`}
                aria-label="Add to this folder"
              >
                <button
                  className="flex min-h-10 items-center gap-2.5 rounded-lg border-0 bg-transparent px-3 text-left text-sm hover:bg-slate-100 dark:hover:bg-neutral-800"
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false)
                    uploadInputRef.current?.click()
                  }}
                >
                  <UploadIcon className="h-5 w-5 shrink-0 text-slate-500 dark:text-neutral-400" />
                  Upload files
                </button>
                <button
                  className="flex min-h-10 items-center gap-2.5 rounded-lg border-0 bg-transparent px-3 text-left text-sm hover:bg-slate-100 dark:hover:bg-neutral-800"
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false)
                    openDialog({ type: 'create' })
                  }}
                >
                  <NewFolderIcon className="h-5 w-5 shrink-0 text-slate-500 dark:text-neutral-400" />
                  New folder
                </button>
              </div>
            )}
            <button
              ref={addMenuTriggerRef}
              className="grid h-14 w-14 place-items-center rounded-full border-0 bg-blue-600 text-white shadow-[0_6px_18px_rgba(15,23,42,0.24)] transition-[background-color,box-shadow,transform] hover:bg-blue-700 hover:shadow-[0_8px_22px_rgba(15,23,42,0.28)] active:scale-[0.96] active:bg-blue-800 min-[761px]:hidden"
              type="button"
              aria-label="Add to this folder"
              aria-expanded={addMenuOpen}
              aria-haspopup="menu"
              title="Add to this folder"
              onClick={() => {
                setAddMenuPlacement('floating')
                setAddMenuOpen((open) => !open)
              }}
            >
              <PlusIcon className="h-[26px] w-[26px]" />
            </button>
          </div>,
          document.body,
        )
      )}
      {uploadProgress.length > 0 && (
        <section className="absolute right-0 bottom-4 z-50 flex max-h-[38vh] w-[min(320px,100%)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900 sm:max-h-[50vh] sm:w-[min(380px,100%)]" aria-label="Upload activity" aria-live="polite" data-popup-obstacle>
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-950 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200">
                <UploadIcon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Upload activity</span>
                <span className="block text-xs text-slate-500 dark:text-neutral-400">{uploadProgress.length} {uploadProgress.length === 1 ? 'file' : 'files'}</span>
              </span>
            </div>
            <button className="grid h-8 w-8 shrink-0 place-items-center rounded-md border-0 bg-transparent text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100" type="button" aria-label={uploadPanelCollapsed ? 'Expand upload activity' : 'Collapse upload activity'} title={uploadPanelCollapsed ? 'Expand upload activity' : 'Collapse upload activity'} aria-expanded={!uploadPanelCollapsed} onClick={() => setUploadPanelCollapsed((collapsed) => !collapsed)}>
              <svg aria-hidden="true" className={`h-5 w-5 transition-transform ${uploadPanelCollapsed ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </header>
          {!uploadPanelCollapsed && <ul className="drive-folder-list upload-progress-list m-0 list-none space-y-0 overflow-y-auto p-0">
            {uploadProgress.map((upload) => {
              const isInProgress = !['Queued', 'Uploaded', 'Failed', 'Cancelled'].includes(upload.status)
              return (
              <li key={upload.id} className="group border-b border-slate-100 px-3 py-2.5 last:border-0 dark:border-neutral-800 sm:px-4 sm:py-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">{upload.name}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    {upload.status === 'Uploaded' ? (
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" role="img" aria-label="Uploaded" title="Uploaded">
                        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
                          <path d="m5 10.2 3.2 3.2L15.5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    ) : isInProgress ? (
                      <button className="relative grid h-6 w-6 place-items-center rounded-full border-0 bg-blue-100 text-blue-700 transition-colors group-hover:bg-slate-200 group-hover:text-slate-700 dark:bg-blue-950 dark:text-blue-200 dark:group-hover:bg-neutral-700 dark:group-hover:text-neutral-100" type="button" onClick={upload.cancel} aria-label={`Cancel upload of ${upload.name}`} title={`Uploading ${upload.name}; hover and click to cancel`}>
                        <svg aria-hidden="true" className="h-4 w-4 animate-spin transition-opacity group-hover:opacity-0 group-focus-within:opacity-0" viewBox="0 0 20 20" fill="none">
                          <circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
                          <path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                        <svg aria-hidden="true" className="absolute h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" viewBox="0 0 16 16" fill="none">
                          <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                        </svg>
                      </button>
                    ) : upload.status === 'Queued' ? (
                      <div className="relative grid h-6 w-[58px] shrink-0 place-items-center">
                        <span className="text-xs text-blue-700 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 dark:text-blue-200">Queued</span>
                        <button className="absolute right-0 grid h-6 w-6 place-items-center rounded-full border-0 bg-transparent text-slate-500 opacity-0 transition-colors group-hover:bg-slate-200 group-hover:text-slate-700 group-hover:opacity-100 group-focus-within:bg-slate-200 group-focus-within:text-slate-700 group-focus-within:opacity-100 dark:text-neutral-400 dark:group-hover:bg-neutral-700 dark:group-hover:text-neutral-100 dark:group-focus-within:bg-neutral-700 dark:group-focus-within:text-neutral-100" type="button" onClick={upload.cancel} aria-label={`Cancel upload of ${upload.name}`} title={`Cancel ${upload.name}`}>
                          <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none">
                            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`text-xs ${upload.status === 'Failed' ? 'text-red-600 dark:text-red-300' : upload.status === 'Cancelled' ? 'text-slate-500 dark:text-neutral-400' : 'text-blue-700 dark:text-blue-300'}`}>
                        {upload.status}
                      </span>
                      {upload.status === 'Failed' && (
                        <div className="relative grid min-h-6 min-w-[54px] shrink-0 place-items-center">
                          <span className="text-xs text-red-600 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 dark:text-red-300">Failed</span>
                          <button className="absolute right-0 rounded-md border-0 bg-transparent px-2 py-1 text-xs font-medium text-blue-700 opacity-0 transition-colors hover:bg-blue-50 hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 dark:text-blue-300 dark:hover:bg-neutral-800" type="button" onClick={upload.retry} aria-label={`Retry upload of ${upload.name}`} title={`Retry ${upload.name}`}>
                            Retry
                          </button>
                        </div>
                      )}
                    </div>
                    )}
                  </div>
                </div>
                {upload.message && <p className="mb-0 mt-1 text-xs text-red-600 dark:text-red-300">{upload.message}</p>}
              </li>
              )
            })}
          </ul>}
        </section>
      )}
      <input
        ref={uploadInputRef}
        className="hidden"
        type="file"
        multiple
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          if (files.length) {
            setSelectedUploadFiles(files)
            setUploadOpen(true)
          }
          event.currentTarget.value = ''
        }}
      />
      {uploadOpen && (
        <UploadDialog
          parentId={folderId}
          files={selectedUploadFiles}
          close={() => setUploadOpen(false)}
          onComplete={() => {
            refresh()
            window.dispatchEvent(new Event('cloudbox:storage-changed'))
          }}
          onError={setActionError}
          onDestination={(targetId) => navigate(targetId ? `/my-files/${targetId}` : '/my-files')}
          onConflict={(conflict) =>
            new Promise((resolve) => {
              setUploadConflict({
                ...conflict,
                choice: conflict.canReplace ? 'replace' : 'keep-both',
                resolve,
              })
            })
          }
          onProgress={(row) => {
            setUploadProgress((current) => {
              const existingIndex = current.findIndex((item) => item.id === row.id)
              if (existingIndex < 0) return [...current, row]
              return current.map((item, index) => index === existingIndex ? row : item)
            })
            if (row.status === 'Uploaded') window.setTimeout(() => setUploadProgress((current) => current.filter((item) => item.id !== row.id)), 3000)
          }}
        />
      )}
      {uploadConflict && (
        <Modal
          title="Upload options"
          close={() => {
            uploadConflict.resolve('cancel')
            setUploadConflict(null)
          }}
        >
          <p className="mb-4 mt-0 text-sm leading-6 text-slate-600 dark:text-neutral-300">
            <span className="font-medium text-slate-800 dark:text-neutral-100">{uploadConflict.name}</span>{' '}
            already exists in this folder. Choose what to do.
          </p>
          <div className="grid gap-2">
            {uploadConflict.canReplace && (
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
                <input
                  className="mt-1 accent-blue-600"
                  type="radio"
                  name="upload-conflict-choice"
                  checked={uploadConflict.choice === 'replace'}
                  onChange={() => setUploadConflict((current) => current ? { ...current, choice: 'replace' } : current)}
                />
                <span>
                  <span className="block text-sm font-medium">Replace file</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-neutral-400">
                    Replace the existing file with this upload.
                  </span>
                </span>
              </label>
            )}
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
              <input
                className="mt-1 accent-blue-600"
                type="radio"
                name="upload-conflict-choice"
                checked={uploadConflict.choice === 'keep-both'}
                onChange={() => setUploadConflict((current) => current ? { ...current, choice: 'keep-both' } : current)}
              />
              <span>
                <span className="block text-sm font-medium">Keep both</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-neutral-400">
                  CloudBox adds a number to the new file’s name.
                </span>
              </span>
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              className={driveButton}
              onClick={() => {
                uploadConflict.resolve('cancel')
                setUploadConflict(null)
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                uploadConflict.resolve(uploadConflict.choice)
                setUploadConflict(null)
              }}
            >
              Upload
            </button>
          </div>
        </Modal>
      )}
      {trashNotice && (
        <AutoDismissStatus
          message={trashNotice.message}
          role={trashNotice.role}
          durationMs={7000}
          onDismiss={() => setTrashNotice(null)}
          className={`absolute right-0 bottom-4 z-[80] m-0 w-[min(320px,100%)] rounded-lg border px-4 py-3 text-sm shadow-lg sm:w-[min(360px,100%)] ${trashNotice.role === 'alert' ? 'border-red-200 bg-white text-red-700 dark:border-red-900 dark:bg-neutral-900 dark:text-red-300' : 'border-slate-200 bg-white text-slate-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'}`}
        />
      )}
      {dialog && dialog.type !== 'delete-account' && (
        <Modal
          title={
            dialog.type === 'create'
              ? 'New folder'
              : dialog.type === 'rename'
                ? dialog.item.kind === 'FILE'
                  ? 'Rename file'
                  : 'Rename folder'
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
              {moveNameVisible && (
                <label className="block shrink-0 text-[13px] font-medium text-slate-700 dark:text-neutral-200">
                  New name (optional)
                  <input
                    className={`${dialogInput} mt-1.5`}
                    value={moveName}
                    maxLength={255}
                    autoComplete="off"
                    onChange={(event) => setMoveName(event.currentTarget.value)}
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-neutral-400">
                    Choose a different name if the destination already has this item.
                  </span>
                </label>
              )}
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
                id={dialog.type === 'rename' ? 'item-name' : 'folder-name'}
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
