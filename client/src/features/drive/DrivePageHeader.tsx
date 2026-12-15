import type { ReactNode } from 'react'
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
  onBack,
  titleVisible = true,
  view,
  onViewChange,
  showViewToggle = false,
  sortControl,
}: {
  title: string
  titleId: string
  backHref?: string
  onBack?: () => void
  titleVisible?: boolean
  view: DriveView
  onViewChange: (view: DriveView) => void
  showViewToggle?: boolean
  sortControl?: ReactNode
}) {
  return (
    <div className="mb-3 mt-1 flex min-h-10 flex-wrap items-center justify-between gap-3 max-[760px]:flex-nowrap max-[760px]:gap-1.5">
      <div className="flex min-w-0 items-center gap-2 max-[760px]:flex-1 max-[760px]:gap-0">
        {onBack ? (
          <button
            className="inline-grid h-10 w-10 max-[760px]:h-11 max-[760px]:w-11 shrink-0 place-items-center rounded-md border-0 bg-transparent text-slate-600 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
            type="button"
            onClick={onBack}
            aria-label="Back to My Files"
          >
            <ArrowLeftIcon className="h-[18px] w-[18px]" />
          </button>
        ) : backHref ? (
          <Link
            className="inline-grid h-10 w-10 max-[760px]:h-11 max-[760px]:w-11 shrink-0 place-items-center rounded-md text-slate-600 no-underline hover:bg-slate-100 hover:text-blue-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-blue-200"
            to={backHref}
            aria-label="Back to parent folder"
          >
            <ArrowLeftIcon className="h-[18px] w-[18px]" />
          </Link>
        ) : null}
        <h1
          id={titleId}
          className={`${titleVisible ? 'm-0 min-w-0 truncate text-[28px] font-semibold tracking-[-0.6px] max-[760px]:text-xl' : 'sr-only'}`}
        >
          {title}
        </h1>
      </div>
      {(sortControl || showViewToggle) && (
        <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center justify-end gap-2 max-[760px]:flex-nowrap max-[760px]:gap-1">
          {sortControl}
          {showViewToggle && (
            <div
              className="inline-flex shrink-0 gap-0.5"
              role="group"
              aria-label="File view"
            >
              <button
                className={`grid h-10 w-11 max-[760px]:h-11 max-[760px]:-mx-1 max-[760px]:bg-transparent place-items-center rounded-md border-0 transition-colors ${view === 'list' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
                type="button"
                aria-label="List view"
                aria-pressed={view === 'list'}
                title="List view"
                onClick={() => onViewChange('list')}
              >
                <span className={`grid h-full w-full place-items-center rounded-md max-[760px]:h-9 max-[760px]:w-9 ${view === 'list' ? 'max-[760px]:bg-blue-100 dark:max-[760px]:bg-blue-950' : ''}`}>
                  <ListViewIcon className="h-[19px] w-[19px]" />
                </span>
              </button>
              <button
                className={`grid h-10 w-11 max-[760px]:h-11 max-[760px]:-mx-1 max-[760px]:bg-transparent place-items-center rounded-md border-0 transition-colors ${view === 'grid' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200' : 'bg-transparent text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
                type="button"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                title="Grid view"
                onClick={() => onViewChange('grid')}
              >
                <span className={`grid h-full w-full place-items-center rounded-md max-[760px]:h-9 max-[760px]:w-9 ${view === 'grid' ? 'max-[760px]:bg-blue-100 dark:max-[760px]:bg-blue-950' : ''}`}>
                  <GridViewIcon className="h-[19px] w-[19px]" />
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
