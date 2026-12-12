import { Link } from 'react-router'
import { ArrowLeftIcon, GridViewIcon, ListViewIcon } from '../../components/icons'

export type DriveView = 'list' | 'grid'

export function readDriveView(): DriveView {
  try {
    return window.localStorage.getItem('cloudbox-folder-view') === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

export function saveDriveView(view: DriveView) {
  try {
    window.localStorage.setItem('cloudbox-folder-view', view)
  } catch {
    // Keep the selected view for this visit if browser storage is unavailable.
  }
}

export function DrivePageHeader({
  title,
  titleId,
  backHref,
  titleVisible = true,
  view,
  onViewChange,
  showViewToggle = false,
}: {
  title: string
  titleId: string
  backHref?: string
  titleVisible?: boolean
  view: DriveView
  onViewChange: (view: DriveView) => void
  showViewToggle?: boolean
}) {
  return (
    <div className="mb-3 mt-1 flex min-h-10 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        {backHref && (
          <Link
            className="inline-grid h-10 w-10 shrink-0 place-items-center rounded-md text-slate-600 no-underline hover:bg-slate-100 hover:text-blue-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
            to={backHref}
            aria-label="Back to parent folder"
          >
            <ArrowLeftIcon className="h-[18px] w-[18px]" />
          </Link>
        )}
        <h1
          id={titleId}
          className={`${titleVisible ? 'm-0 text-[28px] font-semibold tracking-[-0.6px] max-[480px]:text-2xl' : 'sr-only'}`}
        >
          {title}
        </h1>
      </div>
      {showViewToggle && (
        <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
          <div
            className="inline-flex shrink-0 gap-0.5 rounded-[9px] border border-slate-300 bg-slate-50 px-[3px] py-px dark:border-neutral-700 dark:bg-neutral-900"
            role="group"
            aria-label="File view"
          >
            <button
              className={`grid h-10 w-11 place-items-center rounded-md border-0 transition-colors ${view === 'list' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
              type="button"
              aria-label="List view"
              aria-pressed={view === 'list'}
              title="List view"
              onClick={() => onViewChange('list')}
            >
              <ListViewIcon className="h-[19px] w-[19px]" />
            </button>
            <button
              className={`grid h-10 w-11 place-items-center rounded-md border-0 transition-colors ${view === 'grid' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
              type="button"
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              title="Grid view"
              onClick={() => onViewChange('grid')}
            >
              <GridViewIcon className="h-[19px] w-[19px]" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
