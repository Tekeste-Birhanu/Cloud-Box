import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import {
  FolderIcon,
  DownloadIcon,
  EyeIcon,
  MoveIcon,
  NewFolderIcon,
  PlusIcon,
  RenameIcon,
  SearchIcon,
  StarIcon,
  SortDirectionIcon,
  TrashIcon,
  UploadIcon,
} from '../../components/icons'
import { Modal } from '../../components/Modal'
import { MotionSurface } from '../../components/MotionSurface'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import { ItemActionsMenu } from '../../components/ItemActionsMenu'
import { FolderDestinationPicker } from './FolderDestinationPicker'
import { FileViewer } from './FileViewer'
import { UploadDialog, type UploadProgress } from './UploadDialog'
import { request } from '../../lib/api'
import { authError, dialogInput, driveButton, driveScrollbarClasses, primaryButton } from '../../lib/ui'
import type { Dialog, DriveItem, Folder, ItemDetails } from '../../types/cloudbox'
import { DriveActionContext } from './DriveActionContext'
import { DrivePageHeader, readDriveView, saveDriveView, type DriveView } from './DrivePageHeader'
import { DriveFileIcon } from './DriveFileIcon'

const typeViews = [
  { name: 'Photos', label: 'Photo library' },
  { name: 'Documents', label: 'Document library' },
  { name: 'Videos', label: 'Video library' },
  { name: 'Audio', label: 'Audio library' },
  { name: 'Others', label: 'Other files' },
] as const

type SortField = 'name' | 'date' | 'size' | 'type'
type SortDirection = 'asc' | 'desc'
const sortFieldLabels: Record<SortField, string> = {
  name: 'Name',
  date: 'Date',
  size: 'Size',
  type: 'Type',
}

function readSortPreference(): { sort: SortField; direction: SortDirection } {
  try {
    const value = JSON.parse(window.localStorage.getItem('cloudbox-drive-sort') ?? 'null') as {
      sort?: string
      direction?: string
    } | null
    return {
      sort:
        value?.sort === 'date' || value?.sort === 'size' || value?.sort === 'type'
          ? value.sort
          : 'name',
      direction: value?.direction === 'desc' ? 'desc' : 'asc',
    }
  } catch {
    return { sort: 'name', direction: 'asc' }
  }
}

type UploadConflictChoice = 'replace' | 'keep-both' | 'cancel'
type UploadConflictPrompt = {
  name: string
  canReplace: boolean
  choice: 'replace' | 'keep-both'
  resolve: (choice: UploadConflictChoice) => void
}

function formatFileSize(value: string) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(bytes < 10_000 ? 1 : 0)} KB`
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`
}

function formatFileType(mimeType: string | null | undefined, name: string) {
  const knownTypes: Record<string, string> = {
    'image/jpeg': 'JPEG image',
    'image/png': 'PNG image',
    'image/webp': 'WebP image',
    'application/pdf': 'PDF document',
    'audio/mpeg': 'MP3 audio',
    'video/mp4': 'MP4 video',
    'video/webm': 'WebM video',
  }
  if (mimeType && knownTypes[mimeType]) return knownTypes[mimeType]
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType
  return name.includes('.') ? `${name.split('.').pop()?.toUpperCase()} file` : 'File'
}

function getDetailsItemCount(details: ItemDetails) {
  return details.itemCount ?? (details.fileCount ?? 0) + (details.folderCount ?? 0)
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
  const location = useLocation()
  const { folderId } = useParams()
  const [itemsByQuery, setItemsByQuery] = useState<Map<string, DriveItem[]>>(() => new Map())
  const [folders, setFolders] = useState<Folder[]>([])
  const [typeViewCounts, setTypeViewCounts] = useState<Record<string, number>>({})
  const [reloadKey, setReloadKey] = useState(0)
  const [loadError, setLoadError] = useState<{ locationId: string | null; message: string } | null>(
    null,
  )
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [detailsState, setDetailsState] = useState<{
    item: DriveItem
    details?: ItemDetails
    error?: string
  } | null>(null)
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
  const [trashNotice, setTrashNotice] = useState<{
    message: string
    role: 'status' | 'alert'
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const saveInFlight = useRef(false)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const addMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const sortControlRef = useRef<HTMLDivElement>(null)
  const sortMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const sortMenuItemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const [typeView, setTypeView] = useState<string | null>(null)
  const [folderView, setFolderView] = useState<DriveView>(readDriveView)
  const [sort, setSort] = useState<SortField>(() => readSortPreference().sort)
  const [sortDirection, setSortDirection] = useState<SortDirection>(
    () => readSortPreference().direction,
  )
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [documentTab, setDocumentTab] = useState<
    'all' | 'word' | 'pdf' | 'spreadsheets' | 'presentations'
  >('all')
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const activeTypeView = location.pathname === '/my-files' ? typeView : null
  const virtualListing = Boolean(
    activeTypeView ||
    location.pathname === '/search' ||
    location.pathname === '/recent' ||
    location.pathname === '/favorites',
  )
  const queryKey = [
    folderId ?? '',
    location.pathname,
    location.search,
    activeTypeView ?? '',
    documentTab,
    sort,
    sortDirection,
  ].join('|')

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'cloudbox-drive-sort',
        JSON.stringify({ sort, direction: sortDirection }),
      )
    } catch {
      // Keep the selection for this visit if browser storage is unavailable.
    }
  }, [sort, sortDirection])

  useLayoutEffect(() => {
    if (!virtualListing) {
      registerNewMenuHandler(() => {
        setAddMenuPlacement('sidebar')
        setAddMenuOpen((open) => !open)
      })
    } else {
      registerNewMenuHandler(null)
    }
    return () => registerNewMenuHandler(null)
  }, [registerNewMenuHandler, virtualListing])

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
    if (!sortMenuOpen) return
    const routeIsFileView = Boolean(
      activeTypeView ||
      location.pathname === '/search' ||
      location.pathname === '/recent' ||
      location.pathname === '/favorites',
    )
    const listingHasFiles = (itemsByQuery.get(queryKey) ?? []).some((item) => item.kind === 'FILE')
    const fields: readonly SortField[] =
      routeIsFileView || listingHasFiles ? ['name', 'date', 'size', 'type'] : ['name', 'date']
    const selectedField = fields.includes(sort) ? sort : 'name'
    sortMenuItemRefs.current[fields.indexOf(selectedField)]?.focus()
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !sortControlRef.current?.contains(event.target)) {
        setSortMenuOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSortMenuOpen(false)
        sortMenuTriggerRef.current?.focus()
      }
    }
    const closeWhenHidden = () => {
      if (document.hidden) setSortMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('visibilitychange', closeWhenHidden)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('visibilitychange', closeWhenHidden)
    }
  }, [sortMenuOpen, sort, activeTypeView, location.pathname, itemsByQuery, folderId, queryKey])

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
    const params = new URLSearchParams()
    if (folderId) params.set('parentId', folderId)
    const search = new URLSearchParams(location.search).get('q')
    if (location.pathname === '/search' && search) params.set('q', search)
    if (activeTypeView) {
      params.set('type', activeTypeView)
      if (activeTypeView === 'Documents') params.set('tab', documentTab)
    }
    if (location.pathname === '/recent') params.set('view', 'recent')
    if (location.pathname === '/favorites') params.set('view', 'favorites')
    params.set('sort', sort)
    params.set('direction', sortDirection)
    void request<{ items: DriveItem[] }>(`/api/items?${params}`)
      .then(({ items: nextItems }) => {
        if (active) {
          setItemsByQuery((current) => new Map(current).set(queryKey, nextItems))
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
  }, [
    folderId,
    reloadKey,
    activeTypeView,
    location.pathname,
    location.search,
    sort,
    sortDirection,
    documentTab,
    queryKey,
  ])

  function refresh() {
    setItemsByQuery(new Map())
    setLoadError(null)
    setReloadKey((value) => value + 1)
  }

  const locationId = folderId ?? ''
  const currentItems = itemsByQuery.get(queryKey) ?? []
  const error =
    loadError && (loadError.locationId === null || loadError.locationId === locationId)
      ? loadError.message
      : ''
  const loading = !itemsByQuery.has(queryKey) && !error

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
  const fileRows = currentItems.filter((item) => item.kind === 'FILE')
  const closeViewer = useCallback(() => setViewerIndex(null), [])
  const changeViewerIndex = useCallback((index: number) => setViewerIndex(index), [])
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

  async function openDetails(item: DriveItem) {
    setDetailsState({ item })
    try {
      const response = await request<{ item: ItemDetails }>(
        `/api/items/${encodeURIComponent(item.id)}/details`,
      )
      setDetailsState((current) =>
        current?.item.id === item.id ? { item, details: response.item } : current,
      )
    } catch (detailsError) {
      setDetailsState((current) =>
        current?.item.id === item.id
          ? {
              item,
              error:
                detailsError instanceof Error
                  ? detailsError.message
                  : 'Could not load item details.',
            }
          : current,
      )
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
        message:
          requestError instanceof Error
            ? requestError.message
            : 'Could not move this item to Trash.',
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

  const showViewToggle = !loading && !error
  const sortFields: SortField[] =
    virtualListing || fileRows.length > 0 || loading || Boolean(error)
      ? ['name', 'date', 'size', 'type']
      : ['name', 'date']
  const visibleSort = sortFields.includes(sort) ? sort : 'name'
  const pageTitle =
    activeTypeView ??
    (location.pathname === '/search'
      ? 'Search results'
      : location.pathname === '/recent'
        ? 'Recent'
        : location.pathname === '/favorites'
          ? 'Favorites'
          : (current?.name ?? 'My Files'))
  const sortMenuOptions: Array<{ label: string; checked: boolean; select: () => void }> = [
    ...sortFields.map((field) => ({
      label: sortFieldLabels[field],
      checked: visibleSort === field,
      select: () => setSort(field),
    })),
    { label: 'Ascending', checked: sortDirection === 'asc', select: () => setSortDirection('asc') },
    {
      label: 'Descending',
      checked: sortDirection === 'desc',
      select: () => setSortDirection('desc'),
    },
  ]
  const sortControl = (
    <div ref={sortControlRef} className="relative shrink-0">
      <button
        ref={sortMenuTriggerRef}
        className="inline-flex h-10 min-w-[92px] max-[760px]:h-11 max-[760px]:min-w-[56px] max-[760px]:gap-1 max-[760px]:px-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border-0 bg-transparent px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-neutral-200 dark:hover:bg-neutral-800"
        type="button"
        aria-label={`Sort by ${sortFieldLabels[visibleSort]}, ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
        aria-haspopup="menu"
        aria-expanded={sortMenuOpen}
        aria-controls="drive-sort-menu"
        title={`Sort by ${sortFieldLabels[visibleSort]}, ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
        onClick={() => setSortMenuOpen((open) => !open)}
      >
        <span className="inline-flex items-center gap-2 whitespace-nowrap max-[760px]:h-9 max-[760px]:justify-center max-[760px]:rounded-md max-[760px]:px-2">
          {sortFieldLabels[visibleSort]}
          <SortDirectionIcon
            className="h-5 w-5 shrink-0 max-[760px]:h-4 max-[760px]:w-4"
            direction={sortDirection}
          />
        </span>
      </button>
      <MotionSurface
        open={sortMenuOpen}
        className="absolute top-full left-0 z-50 mt-2 max-[760px]:right-0 max-[760px]:left-auto max-[760px]:max-w-[calc(100vw-2rem)] min-[761px]:right-0 min-[761px]:left-auto"
        panelClassName=""
      >
        <div
          id="drive-sort-menu"
          className="grid w-52 max-w-full gap-1 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
          role="menu"
          aria-label="Sort options"
          onKeyDown={(event) => {
            const options = sortMenuItemRefs.current.filter(
              (item): item is HTMLButtonElement => item !== null,
            )
            const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement)
            let nextIndex: number | null = null
            if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % options.length
            else if (event.key === 'ArrowUp')
              nextIndex = (currentIndex - 1 + options.length) % options.length
            else if (event.key === 'Home') nextIndex = 0
            else if (event.key === 'End') nextIndex = options.length - 1
            if (nextIndex !== null) {
              event.preventDefault()
              options[nextIndex]?.focus()
            } else if (event.key === 'Tab') {
              setSortMenuOpen(false)
            }
          }}
        >
          <div role="group" aria-label="Sort by">
            <p className="m-0 px-2 py-1 text-xs font-semibold text-slate-500 dark:text-neutral-400">
              Sort by
            </p>
            {sortMenuOptions.slice(0, sortFields.length).map((option, index) => (
              <button
                key={option.label}
                ref={(element) => {
                  sortMenuItemRefs.current[index] = element
                }}
                className={`flex min-h-9 w-full items-center justify-between rounded-md px-2 text-left text-sm ${option.checked ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-50 dark:text-neutral-200 dark:hover:bg-neutral-800'}`}
                type="button"
                role="menuitemradio"
                aria-checked={option.checked}
                tabIndex={-1}
                onClick={() => {
                  option.select()
                  setSortMenuOpen(false)
                  sortMenuTriggerRef.current?.focus()
                }}
              >
                {option.label}
                {option.checked && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
          <div
            className="my-1 border-t border-slate-200 dark:border-neutral-700"
            role="separator"
          />
          <div role="group" aria-label="Order">
            <p className="m-0 px-2 py-1 text-xs font-semibold text-slate-500 dark:text-neutral-400">
              Order
            </p>
            {sortMenuOptions.slice(sortFields.length).map((option, index) => (
              <button
                key={option.label}
                ref={(element) => {
                  sortMenuItemRefs.current[index + sortFields.length] = element
                }}
                className={`flex min-h-9 w-full items-center justify-between rounded-md px-2 text-left text-sm ${option.checked ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-50 dark:text-neutral-200 dark:hover:bg-neutral-800'}`}
                type="button"
                role="menuitemradio"
                aria-checked={option.checked}
                tabIndex={-1}
                onClick={() => {
                  option.select()
                  setSortMenuOpen(false)
                  sortMenuTriggerRef.current?.focus()
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <SortDirectionIcon className="h-4 w-4" direction={index === 0 ? 'asc' : 'desc'} />
                  {option.label}
                </span>
                {option.checked && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </div>
      </MotionSurface>
    </div>
  )
  async function toggleFavorite(item: DriveItem) {
    try {
      await request(`/api/items/${item.id}/quick-access`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !item.isFavorite }),
      })
      refresh()
    } catch (error) {
      setLoadError({
        locationId: folderId ?? '',
        message: error instanceof Error ? error.message : 'Could not update this item.',
      })
    }
  }

  return (
    <section className="relative flex h-full min-h-0 flex-col" aria-labelledby="folder-heading">
      {!folderId && !activeTypeView && location.pathname === '/my-files' && (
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
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300 max-[760px]:h-7 max-[760px]:w-7 max-[760px]:rounded-lg"
                aria-hidden="true"
              >
                <TypeViewIcon
                  name={view.name}
                  className="h-[22px] w-[22px] max-[760px]:h-[17px] max-[760px]:w-[17px]"
                />
              </span>
              <span className="block min-w-0 max-[760px]:w-full">
                <span className="block min-w-0 break-words text-sm font-medium leading-[1.3]">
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
        title={pageTitle}
        titleId="folder-heading"
        backHref={
          folderId ? (parentFolder ? `/my-files/${parentFolder.id}` : '/my-files') : undefined
        }
        onBack={activeTypeView ? () => setTypeView(null) : undefined}
        view={folderView}
        onViewChange={changeFolderView}
        showViewToggle={showViewToggle}
        sortControl={location.pathname === '/recent' ? undefined : sortControl}
      />
      {activeTypeView === 'Documents' && (
        <div
          className="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden mb-3 ml-5 flex flex-wrap gap-1.5 max-[760px]:mb-2 max-[760px]:ml-0 max-[760px]:flex-nowrap max-[760px]:gap-1 max-[760px]:overflow-x-auto max-[760px]:overscroll-x-contain"
          role="tablist"
          aria-label="Document formats"
        >
          {(['all', 'word', 'pdf', 'spreadsheets', 'presentations'] as const).map((tab) => (
            <button
              key={tab}
              id={`document-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={documentTab === tab}
              aria-controls="document-tabpanel"
              tabIndex={documentTab === tab ? 0 : -1}
              aria-label={
                {
                  all: 'All documents',
                  word: 'Word documents',
                  pdf: 'PDFs',
                  spreadsheets: 'Spreadsheets',
                  presentations: 'Presentations',
                }[tab]
              }
              title={
                {
                  all: 'All documents',
                  word: 'Word documents',
                  pdf: 'PDFs',
                  spreadsheets: 'Spreadsheets',
                  presentations: 'Presentations',
                }[tab]
              }
              className="inline-flex min-h-8 max-[760px]:min-h-11 shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
              onClick={() => setDocumentTab(tab)}
              onKeyDown={(event) => {
                const tabs = ['all', 'word', 'pdf', 'spreadsheets', 'presentations'] as const
                const currentIndex = tabs.indexOf(tab)
                const nextIndex =
                  event.key === 'ArrowRight'
                    ? (currentIndex + 1) % tabs.length
                    : event.key === 'ArrowLeft'
                      ? (currentIndex - 1 + tabs.length) % tabs.length
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? tabs.length - 1
                          : -1
                if (nextIndex >= 0) {
                  event.preventDefault()
                  const nextTab = tabs[nextIndex]!
                  setDocumentTab(nextTab)
                  document.getElementById(`document-tab-${nextTab}`)?.focus()
                }
              }}
            >
              <span
                className={`inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-md border px-2.5 transition-colors max-[760px]:h-9 max-[760px]:min-h-9 max-[760px]:px-2 ${
                  documentTab === tab
                    ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-600'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                <span className="max-[760px]:hidden">
                  {
                    {
                      all: 'All',
                      word: 'Word documents',
                      pdf: 'PDFs',
                      spreadsheets: 'Spreadsheets',
                      presentations: 'Presentations',
                    }[tab]
                  }
                </span>
                <span className="hidden max-[760px]:inline">
                  {
                    {
                      all: 'All',
                      word: 'Word',
                      pdf: 'PDF',
                      spreadsheets: 'Sheets',
                      presentations: 'Slides',
                    }[tab]
                  }
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div
        className="flex min-h-0 flex-1 flex-col"
        role={activeTypeView === 'Documents' ? 'tabpanel' : undefined}
        id={activeTypeView === 'Documents' ? 'document-tabpanel' : undefined}
        aria-labelledby={activeTypeView === 'Documents' ? `document-tab-${documentTab}` : undefined}
        tabIndex={activeTypeView === 'Documents' ? 0 : undefined}
      >
        {error && (
          <div
            className="mt-[22px] flex items-center justify-between gap-4 rounded-[9px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-800"
            role="alert"
          >
            {error}
            <button onClick={() => void refresh()}>Retry</button>
          </div>
        )}
        {loading ? (
          <div
            className="mt-[26px] rounded-xl border border-dashed border-slate-300 px-5 py-[50px] text-center text-slate-800 dark:border-neutral-700 dark:text-neutral-200"
            role="status"
          >
            {virtualListing ? 'Loading files…' : 'Loading folders…'}
          </div>
        ) : !error && currentItems.length === 0 ? (
          <div className="mt-5 grid justify-items-center gap-2 rounded-xl border border-dashed border-slate-300 px-5 py-8 text-center text-slate-800 dark:border-neutral-700 dark:text-neutral-200">
            <span
              className="mb-1 grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400"
              aria-hidden="true"
            >
              {location.pathname === '/search' ? (
                <SearchIcon className="h-5 w-5" />
              ) : location.pathname === '/favorites' ? (
                <StarIcon className="h-5 w-5" />
              ) : activeTypeView ? (
                <TypeViewIcon name={activeTypeView} className="h-5 w-5" />
              ) : (
                <FolderIcon className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 className="mb-1 mt-0 text-base font-semibold">
                {location.pathname === '/search'
                  ? 'No results found'
                  : location.pathname === '/favorites'
                    ? 'No favorites yet'
                    : activeTypeView
                      ? `No ${activeTypeView.toLowerCase()} files`
                      : virtualListing
                        ? `No ${pageTitle.toLowerCase()} files`
                        : 'This folder is empty'}
              </h2>
              <p className="m-0 text-[13px] text-slate-500 dark:text-neutral-400">
                {location.pathname === '/search'
                  ? 'No matching files or folders were found.'
                  : location.pathname === '/favorites'
                    ? 'Star a file to keep it here.'
                    : activeTypeView
                      ? `No ${activeTypeView.toLowerCase()} files yet.`
                      : virtualListing
                        ? 'Nothing here yet.'
                        : folderId
                          ? 'Create a subfolder to organize this space.'
                          : 'Create a folder to start organizing your files.'}
              </p>
            </div>
          </div>
        ) : (
          !error && (
            <div
              className={`${driveScrollbarClasses} drive-folder-list mt-0 min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain ${folderView === 'list' ? '' : 'grid content-start grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2.5 min-[761px]:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]'}`}
              role="list"
            >
              {currentItems.map((item) => (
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
                      <span className="flex min-w-0 flex-col">
                        <span className="max-w-full overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
                          {item.name}
                        </span>
                        {virtualListing && item.parentName && (
                          <span className="truncate text-xs text-slate-500 dark:text-neutral-400">
                            in {item.parentName}
                          </span>
                        )}
                      </span>
                    </Link>
                  ) : (
                    <button
                      className={`flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-[13px] border-0 bg-transparent p-0 text-left text-slate-700 dark:text-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${folderView === 'grid' ? 'flex-col items-start justify-center gap-2.5 pr-[34px]' : ''}`}
                      type="button"
                      onClick={() =>
                        setViewerIndex(fileRows.findIndex((file) => file.id === item.id))
                      }
                      aria-label={`Open ${item.name}`}
                    >
                      <span
                        className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[9px] bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300"
                        aria-hidden="true"
                      >
                        <DriveFileIcon name={item.name} mimeType={item.mimeType} />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="max-w-full overflow-hidden text-sm font-medium text-ellipsis whitespace-nowrap">
                          {item.name}
                        </span>
                        {virtualListing && (
                          <span className="truncate text-xs text-slate-500 dark:text-neutral-400">
                            {item.parentName ?? 'My Files'}
                            {item.sizeBytes ? ` · ${formatFileSize(item.sizeBytes)}` : ''}
                          </span>
                        )}
                      </span>
                    </button>
                  )}
                  <div className={folderView === 'grid' ? 'absolute top-4 right-4' : 'shrink-0'}>
                    <ItemActionsMenu
                      itemName={item.name}
                      actions={[
                        {
                          label: 'Details',
                          icon: (
                            <svg
                              className="h-5 w-5 shrink-0"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <path d="M12 11v5m0-8h.01" strokeLinecap="round" />
                            </svg>
                          ),
                          onSelect: () => void openDetails(item),
                        },
                        ...(item.kind === 'FILE'
                          ? [
                              {
                                label: 'Preview',
                                icon: <EyeIcon className="h-5 w-5 shrink-0" />,
                                onSelect: () =>
                                  setViewerIndex(fileRows.findIndex((file) => file.id === item.id)),
                              },
                              {
                                label: 'Download',
                                icon: <DownloadIcon className="h-5 w-5 shrink-0" />,
                                onSelect: () => {
                                  window.location.assign(
                                    `/api/files/${encodeURIComponent(item.id)}/content?download=1`,
                                  )
                                },
                              },
                            ]
                          : []),
                        ...(item.kind === 'FILE'
                          ? [
                              {
                                label: item.isFavorite
                                  ? 'Remove from Favorites'
                                  : 'Add to Favorites',
                                icon: <StarIcon className="h-5 w-5 shrink-0" />,
                                onSelect: () => void toggleFavorite(item),
                              },
                            ]
                          : []),
                        {
                          label: 'Rename',
                          icon: <RenameIcon className="h-5 w-5 shrink-0" />,
                          onSelect: () => openDialog({ type: 'rename', item }),
                        },
                        {
                          label: 'Move',
                          icon: <MoveIcon className="h-5 w-5 shrink-0" />,
                          onSelect: () => openDialog({ type: 'move', item }),
                        },
                        {
                          label: 'Move to Trash',
                          icon: <TrashIcon className="h-5 w-5 shrink-0" />,
                          tone: 'danger',
                          onSelect: () => {
                            setActionError('')
                            void moveToTrash(item)
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
      {!virtualListing &&
        createPortal(
          <div
            ref={addMenuRef}
            className={`fixed z-[45] ${addMenuPlacement === 'sidebar' ? 'left-[18px] top-[128px] z-[70] max-[760px]:right-[18px] max-[760px]:bottom-[calc(68px+16px+env(safe-area-inset-bottom))] max-[760px]:left-auto max-[760px]:top-auto' : 'right-[18px] bottom-[calc(68px+16px+env(safe-area-inset-bottom))] min-[761px]:right-[max(44px,calc(50vw-680px))] min-[761px]:bottom-7'}`}
          >
            <MotionSurface
              open={addMenuOpen}
              className={`absolute ${addMenuPlacement === 'sidebar' ? 'left-0 top-[calc(100%+8px)] max-[760px]:right-0 max-[760px]:bottom-[calc(100%+10px)] max-[760px]:left-auto max-[760px]:top-auto' : 'right-0 bottom-[calc(100%+10px)]'} w-[210px]`}
              panelClassName={
                addMenuPlacement === 'sidebar' ? 'motion-origin-left' : 'motion-origin-bottom-right'
              }
            >
              <div
                className="grid w-full gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.16)] dark:border-neutral-700 dark:bg-neutral-900"
                aria-label="Add to this folder"
                role="menu"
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
            </MotionSurface>
            <button
              ref={addMenuTriggerRef}
              className="grid h-12 w-12 place-items-center rounded-full border-0 bg-blue-600 text-white shadow-[0_4px_12px_rgba(15,23,42,0.2)] transition-[background-color,box-shadow,transform] hover:bg-blue-700 active:scale-[0.96] active:bg-blue-800 min-[761px]:hidden"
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
        )}
      <MotionSurface
        open={uploadProgress.length > 0}
        className="absolute right-0 bottom-4 z-50 w-[min(320px,100%)] sm:w-[min(380px,100%)]"
        panelClassName="motion-no-transform"
      >
        <section
          className="flex max-h-[38vh] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900 sm:max-h-[50vh]"
          aria-label="Upload activity"
          aria-live="polite"
          data-popup-obstacle
        >
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-950 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200">
                <UploadIcon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Upload activity</span>
                <span className="block text-xs text-slate-500 dark:text-neutral-400">
                  {uploadProgress.length} {uploadProgress.length === 1 ? 'file' : 'files'}
                </span>
              </span>
            </div>
            <button
              className="grid h-8 w-8 shrink-0 place-items-center rounded-md border-0 bg-transparent text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              type="button"
              aria-label={
                uploadPanelCollapsed ? 'Expand upload activity' : 'Collapse upload activity'
              }
              title={uploadPanelCollapsed ? 'Expand upload activity' : 'Collapse upload activity'}
              aria-expanded={!uploadPanelCollapsed}
              onClick={() => setUploadPanelCollapsed((collapsed) => !collapsed)}
            >
              <svg
                aria-hidden="true"
                className={`h-5 w-5 transition-transform ${uploadPanelCollapsed ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </header>
          <div
            className={`overflow-hidden transition-[max-height,opacity] duration-150 ${uploadPanelCollapsed ? 'max-h-0 opacity-0' : 'max-h-[38vh] opacity-100 sm:max-h-[50vh]'}`}
            aria-hidden={uploadPanelCollapsed || undefined}
            inert={uploadPanelCollapsed}
          >
            <ul className={`${driveScrollbarClasses} drive-folder-list upload-progress-list m-0 max-h-[38vh] list-none space-y-0 overflow-y-auto p-0 sm:max-h-[50vh]`}>
              {uploadProgress.map((upload) => {
                const isInProgress = !['Queued', 'Uploaded', 'Failed', 'Cancelled'].includes(
                  upload.status,
                )
                return (
                  <li
                    key={upload.id}
                    className="group motion-status-in border-b border-slate-100 px-3 py-2.5 last:border-0 dark:border-neutral-800 sm:px-4 sm:py-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-medium">{upload.name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        {upload.status === 'Uploaded' ? (
                          <span
                            className="motion-status-in grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            role="img"
                            aria-label="Uploaded"
                            title="Uploaded"
                          >
                            <svg
                              aria-hidden="true"
                              className="h-4 w-4"
                              viewBox="0 0 20 20"
                              fill="none"
                            >
                              <path
                                d="m5 10.2 3.2 3.2L15.5 6"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                        ) : isInProgress ? (
                          <button
                            className="relative grid h-6 w-6 place-items-center rounded-full border-0 bg-blue-100 text-blue-700 transition-colors group-hover:bg-slate-200 group-hover:text-slate-700 dark:bg-blue-950 dark:text-blue-200 dark:group-hover:bg-neutral-700 dark:group-hover:text-neutral-100"
                            type="button"
                            onClick={upload.cancel}
                            aria-label={`Cancel upload of ${upload.name}`}
                            title={`Uploading ${upload.name}; hover and click to cancel`}
                          >
                            <svg
                              aria-hidden="true"
                              className="h-4 w-4 animate-spin transition-opacity group-hover:opacity-0 group-focus-within:opacity-0"
                              viewBox="0 0 20 20"
                              fill="none"
                            >
                              <circle
                                cx="10"
                                cy="10"
                                r="7"
                                stroke="currentColor"
                                strokeOpacity="0.3"
                                strokeWidth="2.5"
                              />
                              <path
                                d="M17 10a7 7 0 0 0-7-7"
                                stroke="currentColor"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                              />
                            </svg>
                            <svg
                              aria-hidden="true"
                              className="absolute h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                              viewBox="0 0 16 16"
                              fill="none"
                            >
                              <path
                                d="m4 4 8 8M12 4l-8 8"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                              />
                            </svg>
                          </button>
                        ) : upload.status === 'Queued' ? (
                          <div className="relative grid h-6 w-[58px] shrink-0 place-items-center">
                            <span
                              key={upload.status}
                              className="motion-status-in text-xs text-blue-700 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 dark:text-blue-200"
                            >
                              Queued
                            </span>
                            <button
                              className="absolute right-0 grid h-6 w-6 place-items-center rounded-full border-0 bg-transparent text-slate-500 opacity-0 transition-colors group-hover:bg-slate-200 group-hover:text-slate-700 group-hover:opacity-100 group-focus-within:bg-slate-200 group-focus-within:text-slate-700 group-focus-within:opacity-100 dark:text-neutral-400 dark:group-hover:bg-neutral-700 dark:group-hover:text-neutral-100 dark:group-focus-within:bg-neutral-700 dark:group-focus-within:text-neutral-100"
                              type="button"
                              onClick={upload.cancel}
                              aria-label={`Cancel upload of ${upload.name}`}
                              title={`Cancel ${upload.name}`}
                            >
                              <svg
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                viewBox="0 0 16 16"
                                fill="none"
                              >
                                <path
                                  d="m4 4 8 8M12 4l-8 8"
                                  stroke="currentColor"
                                  strokeWidth="1.7"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              key={upload.status}
                              className={`motion-status-in text-xs ${upload.status === 'Failed' ? 'text-red-600 dark:text-red-300' : upload.status === 'Cancelled' ? 'text-slate-500 dark:text-neutral-400' : 'text-blue-700 dark:text-blue-300'}`}
                            >
                              {upload.status}
                            </span>
                            {upload.status === 'Failed' && (
                              <div className="relative grid min-h-6 min-w-[54px] shrink-0 place-items-center">
                                <span className="text-xs text-red-600 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 dark:text-red-300">
                                  Failed
                                </span>
                                <button
                                  className="absolute right-0 rounded-md border-0 bg-transparent px-2 py-1 text-xs font-medium text-blue-700 opacity-0 transition-colors hover:bg-blue-50 hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 dark:text-blue-300 dark:hover:bg-neutral-800"
                                  type="button"
                                  onClick={upload.retry}
                                  aria-label={`Retry upload of ${upload.name}`}
                                  title={`Retry ${upload.name}`}
                                >
                                  Retry
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {upload.message && (
                      <p className="mb-0 mt-1 text-xs text-red-600 dark:text-red-300">
                        {upload.message}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      </MotionSurface>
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
              return current.map((item, index) => (index === existingIndex ? row : item))
            })
            if (row.status === 'Uploaded')
              window.setTimeout(
                () => setUploadProgress((current) => current.filter((item) => item.id !== row.id)),
                3000,
              )
          }}
        />
      )}
      <Modal
        open={Boolean(uploadConflict)}
        title="Upload options"
        close={() => {
          uploadConflict?.resolve('cancel')
          setUploadConflict(null)
        }}
      >
        {uploadConflict && (
          <>
            <p className="mb-4 mt-0 text-sm leading-6 text-slate-600 dark:text-neutral-300">
              <span className="font-medium text-slate-800 dark:text-neutral-100">
                {uploadConflict.name}
              </span>{' '}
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
                    onChange={() =>
                      setUploadConflict((current) =>
                        current ? { ...current, choice: 'replace' } : current,
                      )
                    }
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
                  onChange={() =>
                    setUploadConflict((current) =>
                      current ? { ...current, choice: 'keep-both' } : current,
                    )
                  }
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
                  uploadConflict?.resolve('cancel')
                  setUploadConflict(null)
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => {
                  uploadConflict?.resolve(uploadConflict.choice)
                  setUploadConflict(null)
                }}
              >
                Upload
              </button>
            </div>
          </>
        )}
      </Modal>
      <Modal
        open={Boolean(detailsState)}
        title="Details"
        close={() => setDetailsState(null)}
      >
        {detailsState && (
          <div className="min-w-0">
            <h3 className="mb-4 mt-0 break-words text-base font-semibold">
              {detailsState.item.name}
            </h3>
            {detailsState.error ? (
              <AutoDismissStatus
                message={detailsState.error}
                className={authError}
                role="alert"
                onDismiss={() => setDetailsState(null)}
              />
            ) : !detailsState.details ? (
              <p className="text-sm text-slate-500 dark:text-neutral-400" role="status">
                Loading details…
              </p>
            ) : (
              <dl className="m-0 grid grid-cols-[minmax(90px,0.8fr)_minmax(0,1.4fr)] gap-x-4 gap-y-3 text-sm">
                {detailsState.details.kind === 'FILE' ? (
                  <>
                    <dt className="text-slate-500 dark:text-neutral-400">Type</dt>
                    <dd className="m-0 break-words">
                      {formatFileType(detailsState.details.mimeType, detailsState.details.name)}
                    </dd>
                    <dt className="text-slate-500 dark:text-neutral-400">Size</dt>
                    <dd className="m-0">
                      {detailsState.details.sizeBytes
                        ? formatFileSize(detailsState.details.sizeBytes)
                        : '0 KB'}
                    </dd>
                  </>
                ) : (
                  <>
                    <dt className="text-slate-500 dark:text-neutral-400">Items</dt>
                    <dd className="m-0">
                      {getDetailsItemCount(detailsState.details)}{' '}
                      {getDetailsItemCount(detailsState.details) === 1 ? 'item' : 'items'}
                    </dd>
                  </>
                )}
                <dt className="text-slate-500 dark:text-neutral-400">Location</dt>
                <dd className="m-0 break-words">{detailsState.details.location.join(' / ')}</dd>
                <dt className="text-slate-500 dark:text-neutral-400">Modified</dt>
                <dd className="m-0">
                  {new Date(detailsState.details.updatedAt).toLocaleString()}
                </dd>
                <dt className="text-slate-500 dark:text-neutral-400">Created</dt>
                <dd className="m-0">
                  {new Date(detailsState.details.createdAt).toLocaleString()}
                </dd>
              </dl>
            )}
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                className={driveButton}
                onClick={() => setDetailsState(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
      {trashNotice && (
        <AutoDismissStatus
          message={trashNotice.message}
          role={trashNotice.role}
          durationMs={7000}
          onDismiss={() => setTrashNotice(null)}
          className={`absolute right-0 bottom-4 z-[80] m-0 w-[min(320px,100%)] rounded-lg border px-4 py-3 text-sm shadow-lg sm:w-[min(360px,100%)] ${trashNotice.role === 'alert' ? 'border-red-200 bg-white text-red-700 dark:border-red-900 dark:bg-neutral-900 dark:text-red-300' : 'border-slate-200 bg-white text-slate-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'}`}
        />
      )}
      <Modal
        open={Boolean(dialog && dialog.type !== 'delete-account')}
        title={
          dialog?.type === 'create'
            ? 'New folder'
            : dialog?.type === 'rename'
              ? dialog.item.kind === 'FILE'
                ? 'Rename file'
                : 'Rename folder'
              : dialog?.type === 'move'
                ? `Move '${dialog.item.name}'`
                : 'Folder action'
        }
        close={() => setDialog(null)}
        size={dialog?.type === 'move' ? 'wide' : 'default'}
      >
        {dialog &&
          dialog.type !== 'delete-account' &&
          (dialog.type === 'move' ? (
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
          ))}
      </Modal>
      {viewerIndex !== null && fileRows[viewerIndex] && (
        <FileViewer
          key={fileRows[viewerIndex].id}
          files={fileRows}
          index={viewerIndex}
          onChange={changeViewerIndex}
          close={closeViewer}
        />
      )}
    </section>
  )
}
