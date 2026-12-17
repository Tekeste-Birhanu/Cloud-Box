import { useMemo } from 'react'
import { ArrowLeftIcon, FolderIcon } from '../../components/icons'
import { driveScrollbarClasses } from '../../lib/ui'
import type { Folder } from '../../types/cloudbox'

export function FolderDestinationPicker({
  folders,
  destinationId,
  excludedFolderIds,
  onNavigate,
}: {
  folders: Folder[]
  destinationId: string
  excludedFolderIds: ReadonlySet<string>
  onNavigate: (folderId: string) => void
}) {
  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders])
  const currentDestination = destinationId ? folderMap.get(destinationId) : undefined
  const children = folders.filter(
    (folder) => folder.parentId === (destinationId || null) && !excludedFolderIds.has(folder.id),
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0">
      {currentDestination && (
        <div className="mb-2 flex min-w-0 shrink-0 items-center gap-2 border-b border-slate-200 pb-2 dark:border-neutral-700">
          <button
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-slate-600 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            type="button"
            aria-label="Go to parent folder"
            onClick={() => onNavigate(currentDestination.parentId ?? '')}
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </button>
          <span className="min-w-0 truncate text-sm font-medium text-slate-800 dark:text-neutral-100">
            {currentDestination.name}
          </span>
        </div>
      )}
      <div
        className={`${driveScrollbarClasses} folder-destination-list flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain`}
        role="list"
        aria-label={`Folders inside ${currentDestination?.name ?? 'My Files'}`}
      >
        {children.length ? (
          children.map((folder) => (
            <div
              className="border-b border-slate-200 last:border-b-0 dark:border-neutral-800"
              role="listitem"
              key={folder.id}
            >
              <button
                className="flex min-h-12 w-full items-center gap-3 border-0 bg-transparent px-2 text-left text-sm text-slate-800 hover:bg-slate-50 dark:text-neutral-100 dark:hover:bg-neutral-900"
                type="button"
                aria-label={`Open folder ${folder.name}`}
                onClick={() => onNavigate(folder.id)}
              >
                <FolderIcon className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" />
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                  {folder.name}
                </span>
              </button>
            </div>
          ))
        ) : (
          <p className="m-0 flex flex-1 items-center justify-center py-5 text-center text-[13px] text-slate-500 dark:text-neutral-400">
            No folders in this location.
          </p>
        )}
      </div>
    </div>
  )
}
