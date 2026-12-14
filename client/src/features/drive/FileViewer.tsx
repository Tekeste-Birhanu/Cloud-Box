import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { ArrowLeftIcon, DownloadIcon, PlusIcon } from '../../components/icons'
import type { DriveItem } from '../../types/cloudbox'

const previewTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'audio/mpeg',
  'video/mp4',
  'video/webm',
])

export function FileViewer({
  files,
  index,
  onChange,
  close,
}: {
  files: DriveItem[]
  index: number
  onChange: (index: number) => void
  close: () => void
}) {
  const file = files[index]!
  const previousFocus = useRef<HTMLElement | null>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(close)
  const changeRef = useRef(onChange)
  const filesRef = useRef(files)
  const indexRef = useRef(index)
  const [mediaError, setMediaError] = useState('')
  const src = `/api/files/${encodeURIComponent(file.id)}/content`
  const canPreview = previewTypes.has(file.mimeType ?? '')
  const isPdf = file.mimeType === 'application/pdf'

  useEffect(() => {
    closeRef.current = close
    changeRef.current = onChange
    filesRef.current = files
    indexRef.current = index
  }, [close, files, index, onChange])

  useEffect(() => {
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButton.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      const currentIndex = indexRef.current
      if (event.key === 'Escape') closeRef.current()
      if (event.key === 'ArrowLeft' && currentIndex > 0) changeRef.current(currentIndex - 1)
      if (event.key === 'ArrowRight' && currentIndex < filesRef.current.length - 1)
        changeRef.current(currentIndex + 1)
      if (event.key === 'Tab') {
        const root = closeButton.current?.closest('[role="dialog"]')
        const focusable = Array.from(
          root?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], iframe, video, audio',
          ) ?? [],
        )
        if (!focusable.length) return
        if (event.shiftKey && document.activeElement === focusable[0]) {
          event.preventDefault()
          focusable[focusable.length - 1]?.focus()
        } else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) {
          event.preventDefault()
          focusable[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus.current?.focus()
    }
  }, [])

  return (
    <section
      className="fixed inset-0 z-[80] flex flex-col bg-[#111111] text-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-viewer-title"
      aria-describedby="file-viewer-position"
    >
      {isPdf ? (
        <PdfViewer
          src={src}
          name={file.name}
          index={index}
          fileCount={files.length}
          onChange={onChange}
          close={close}
          closeButton={closeButton}
        />
      ) : (
        <PreviewShell
          name={file.name}
          close={close}
          closeButton={closeButton}
          downloadHref={`${src}?download=1`}
          index={index}
          fileCount={files.length}
          onChange={onChange}
          contentClassName="flex min-h-0 flex-1 flex-col"
        >
          <main className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-auto p-2 sm:p-5">
            {!canPreview ? (
              <div className="max-w-lg rounded-lg border border-neutral-700 p-6 text-center">
                <h2 className="mt-0 text-lg font-semibold">Preview unavailable</h2>
                <p className="text-sm text-neutral-300">
                  This file type cannot be displayed in CloudBox. Use Download to open it on your
                  device.
                </p>
              </div>
            ) : mediaError ? (
              <div
                className="max-w-lg rounded-lg border border-neutral-700 p-6 text-center"
                role="alert"
              >
                <h2 className="mt-0 text-lg font-semibold">Could not load this file</h2>
                <p className="text-sm text-neutral-300">{mediaError}</p>
              </div>
            ) : file.mimeType?.startsWith('image/') ? (
              <img
                className="max-h-full max-w-full object-contain"
                src={src}
                alt={file.name}
                onError={() =>
                  setMediaError(
                    'The image could not be opened. You can download it and try another app.',
                  )
                }
              />
            ) : file.mimeType === 'audio/mpeg' ? (
              <div className="w-full max-w-xl rounded-lg border border-neutral-700 p-6 text-center sm:p-10">
                <p className="mb-6 truncate text-base font-medium">{file.name}</p>
                <audio
                  className="w-full"
                  controls
                  preload="metadata"
                  src={src}
                  onError={() =>
                    setMediaError(
                      'Audio playback failed. You can download the file and try another app.',
                    )
                  }
                >
                  Your browser cannot play this audio file.
                </audio>
              </div>
            ) : (
              <video
                className="max-h-full max-w-full"
                controls
                playsInline
                preload="metadata"
                src={src}
                onError={() =>
                  setMediaError(
                    'Video playback failed. You can download the file and try another app.',
                  )
                }
              >
                Your browser cannot play this video file.
              </video>
            )}
          </main>
        </PreviewShell>
      )}
    </section>
  )
}

function PreviewShell({
  name,
  close,
  closeButton,
  downloadHref,
  index,
  fileCount,
  onChange,
  children,
  contentClassName,
  secondaryControls,
  leadingAction,
}: {
  name: string
  close: () => void
  closeButton: RefObject<HTMLButtonElement | null>
  downloadHref: string
  index: number
  fileCount: number
  onChange: (index: number) => void
  children: ReactNode
  contentClassName: string
  secondaryControls?: ReactNode
  leadingAction?: ReactNode
}) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#111111]">
      <header
        className={`grid min-h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-neutral-800 px-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-4 sm:px-4 ${secondaryControls ? 'grid-rows-[auto_auto] gap-y-0 py-1 sm:grid-rows-1 sm:py-0' : 'py-1 sm:py-0'}`}
        aria-label="File preview toolbar"
      >
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <button
            ref={closeButton}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            type="button"
            onClick={close}
            aria-label="Back"
            title="Back"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </button>
          <h1
            id="file-viewer-title"
            className="m-0 min-w-0 flex-1 truncate text-sm font-medium sm:text-base"
          >
            {name}
          </h1>
          {leadingAction}
        </div>
        {secondaryControls && (
          <div className="col-span-2 row-start-2 flex shrink-0 items-center justify-center gap-0.5 sm:col-span-1 sm:col-start-2 sm:row-start-1">
            {secondaryControls}
          </div>
        )}
        <div
          className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-0.5 sm:col-start-3 sm:row-start-1 sm:gap-1"
          aria-label="File navigation and download"
        >
          <button
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
            type="button"
            disabled={index === 0}
            onClick={() => onChange(index - 1)}
            aria-label="Previous file"
            title="Previous file"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </button>
          <span
            id="file-viewer-position"
            className="min-w-10 text-center text-xs tabular-nums sm:text-sm"
            aria-live="polite"
          >
            {index + 1} of {fileCount}
          </span>
          <button
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
            type="button"
            disabled={index === fileCount - 1}
            onClick={() => onChange(index + 1)}
            aria-label="Next file"
            title="Next file"
          >
            <ArrowLeftIcon className="h-5 w-5 rotate-180" />
          </button>
          <a
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-neutral-800 text-white no-underline hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            href={downloadHref}
            aria-label={`Download ${name}`}
            title="Download"
          >
            <DownloadIcon className="h-5 w-5" />
          </a>
        </div>
      </header>
      <div className={contentClassName}>{children}</div>
    </div>
  )
}

function PdfViewer({
  src,
  name,
  index,
  fileCount,
  onChange,
  close,
  closeButton,
}: {
  src: string
  name: string
  index: number
  fileCount: number
  onChange: (index: number) => void
  close: () => void
  closeButton: RefObject<HTMLButtonElement | null>
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [pageNumber, setPageNumber] = useState(1)
  const [showThumbnails, setShowThumbnails] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [error, setError] = useState('')
  const pageArea = useRef<HTMLDivElement>(null)
  const [pageAreaWidth, setPageAreaWidth] = useState(0)
  const [pageWidth, setPageWidth] = useState(0)

  useEffect(() => {
    let active = true
    let loadingTask: PDFDocumentLoadingTask | null = null
    void Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
      .then(([pdfjs, worker]) => {
        if (!active) return
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        loadingTask = pdfjs.getDocument({ url: src, withCredentials: true })
        return loadingTask.promise.then((document) => {
          if (active) setPdf(document)
        })
      })
      .catch(() => {
        if (active)
          setError('The PDF could not be opened. You can download it and try another app.')
      })
    return () => {
      active = false
      if (loadingTask) void loadingTask.destroy()
    }
  }, [src])

  const pageCount = pdf?.numPages ?? 0
  useEffect(() => {
    const element = pageArea.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setPageAreaWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let active = true
    if (!pdf) return
    void pdf.getPage(pageNumber).then((page) => {
      if (active) setPageWidth(page.getViewport({ scale: 1 }).width)
    })
    return () => {
      active = false
    }
  }, [pdf, pageNumber])

  const fitZoom = pageWidth > 0 && pageAreaWidth > 0
    ? Math.min(1, Math.max(0.01, (pageAreaWidth - 24) / pageWidth))
    : 1
  const currentZoom = zoom ?? fitZoom
  const changeZoom = (amount: number) => {
    setZoom(Math.min(4, Math.max(0.01, currentZoom + amount)))
  }

  const thumbnailToggle = (
    <button
      className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-neutral-200 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-40"
      type="button"
      disabled={!pdf}
      aria-label={showThumbnails ? 'Hide page thumbnails' : 'Show page thumbnails'}
      aria-expanded={showThumbnails}
      aria-controls="pdf-thumbnails"
      onClick={() => setShowThumbnails((open) => !open)}
      title={showThumbnails ? 'Hide page thumbnails' : 'Show page thumbnails'}
    >
      <span className="grid h-4 w-4 grid-cols-2 gap-0.5" aria-hidden="true">
        <span className="rounded-[1px] bg-current" />
        <span className="rounded-[1px] bg-current" />
        <span className="rounded-[1px] bg-current" />
        <span className="rounded-[1px] bg-current" />
      </span>
    </button>
  )
  const pdfControls = (
    <div className="flex items-center gap-0.5" aria-label="PDF zoom and page controls">
          {pageCount > 1 && (
            <>
              <button
                className="grid h-10 w-10 place-items-center rounded-md text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
                type="button"
                disabled={!pdf || pageNumber <= 1}
                onClick={() => setPageNumber((page) => Math.max(1, page - 1))}
                aria-label="Previous PDF page"
              >
                <ArrowLeftIcon className="h-4 w-4" />
              </button>
              <span
                className="min-w-10 text-center text-xs tabular-nums text-neutral-200"
                aria-live="polite"
              >
                {pageNumber} / {pageCount}
              </span>
              <button
                className="grid h-10 w-10 place-items-center rounded-md text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
                type="button"
                disabled={!pdf || pageNumber >= pageCount}
                onClick={() => setPageNumber((page) => Math.min(pageCount, page + 1))}
                aria-label="Next PDF page"
              >
                <ArrowLeftIcon className="h-4 w-4 rotate-180" />
              </button>
              <span className="mx-1 h-5 border-l border-neutral-700" aria-hidden="true" />
            </>
          )}
          <button
            className="grid h-10 w-10 place-items-center rounded-md text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
            type="button"
            disabled={!pdf || currentZoom <= 0.01}
            onClick={() => changeZoom(-0.1)}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <MinusIcon className="h-4 w-4" />
          </button>
          <span
            className="min-w-11 text-center text-xs tabular-nums text-neutral-200"
            aria-live="polite"
          >
            {Math.round(currentZoom * 100)}%
          </span>
          {zoom !== null && (
            <button
              className="h-10 rounded-md px-2 text-xs text-neutral-200 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-blue-400"
              type="button"
              onClick={() => setZoom(null)}
              aria-label="Fit page to viewer width"
              title="Fit page to viewer width"
            >
              Fit
            </button>
          )}
          <button
            className="grid h-10 w-10 place-items-center rounded-md text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-blue-400"
            type="button"
            disabled={!pdf || currentZoom >= 4}
            onClick={() => changeZoom(0.1)}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
    </div>
  )

  return (
    <PreviewShell
      name={name}
      close={close}
      closeButton={closeButton}
      downloadHref={`${src}?download=1`}
      index={index}
      fileCount={fileCount}
      onChange={onChange}
      secondaryControls={pdfControls}
      leadingAction={thumbnailToggle}
      contentClassName="flex min-h-0 flex-1 overflow-hidden"
    >
        {showThumbnails && pdf && (
          <aside
            id="pdf-thumbnails"
            className="w-48 shrink-0 overflow-y-auto border-r border-neutral-800 bg-[#111111] p-3 sm:w-56"
            aria-label="PDF page thumbnails"
          >
            <div className="grid justify-items-center gap-4">
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  className={`grid justify-items-center gap-2 rounded-md border-2 p-2 text-xs ${pageNumber === page ? 'border-blue-500 bg-neutral-900 text-white' : 'border-transparent text-neutral-300 hover:bg-neutral-900'}`}
                  type="button"
                  aria-label={`Go to page ${page}`}
                  aria-current={pageNumber === page ? 'page' : undefined}
                  onClick={() => setPageNumber(page)}
                >
                  <span className="block overflow-hidden bg-white shadow" aria-hidden="true">
                    <PdfPageCanvas pdf={pdf} pageNumber={page} maxWidth={132} maxHeight={176} />
                  </span>
                  <span>{page}</span>
                </button>
              ))}
            </div>
          </aside>
        )}
        <div ref={pageArea} className="min-h-0 min-w-0 flex-1 overflow-auto bg-[#1b1b1b]">
          {error ? (
            <p className="max-w-md text-center text-sm text-neutral-300" role="alert">
              {error}
            </p>
          ) : pdf ? (
            <div className="flex min-h-full min-w-full items-center justify-center p-3 sm:p-5">
              <PdfPageCanvas
                pdf={pdf}
                pageNumber={pageNumber}
                scale={currentZoom}
                onError={() =>
                  setError(
                    'The PDF page could not be rendered. You can download it and try another app.',
                  )
                }
              />
            </div>
          ) : (
            <p className="text-sm text-neutral-400" role="status">
              Opening PDF…
            </p>
          )}
        </div>
      </PreviewShell>
  )
}

function PdfPageCanvas({
  pdf,
  pageNumber,
  scale: requestedScale,
  maxWidth,
  maxHeight,
  onError,
}: {
  pdf: PDFDocumentProxy
  pageNumber: number
  scale?: number
  maxWidth?: number
  maxHeight?: number
  onError?: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (
      !canvas ||
      (requestedScale === undefined && ((maxWidth ?? 0) <= 0 || (maxHeight ?? 0) <= 0))
    )
      return
    let active = true
    let renderTask: RenderTask | null = null
    void pdf
      .getPage(pageNumber)
      .then(async (page) => {
        if (!active) return
        const naturalViewport = page.getViewport({ scale: 1 })
        const scale =
          requestedScale ??
          Math.min(
            (maxWidth ?? 132) / naturalViewport.width,
            (maxHeight ?? 176) / naturalViewport.height,
            1.5,
          )
        const outputScale = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale })
        canvas.width = Math.ceil(viewport.width * outputScale)
        canvas.height = Math.ceil(viewport.height * outputScale)
        canvas.style.width = `${naturalViewport.width * scale}px`
        canvas.style.height = `${naturalViewport.height * scale}px`
        renderTask = page.render({
          canvas,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        })
        await renderTask.promise
      })
      .catch((renderError: unknown) => {
        if (
          active &&
          !(renderError instanceof Error && renderError.name === 'RenderingCancelledException')
        )
          onError?.()
      })
    return () => {
      active = false
      renderTask?.cancel()
    }
  }, [pdf, pageNumber, requestedScale, maxWidth, maxHeight, onError])

  return (
    <canvas
      ref={canvasRef}
      className="block bg-white shadow-lg"
      role="img"
      aria-label={`PDF page ${pageNumber}`}
    />
  )
}

function MinusIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
    >
      <path d="M5 12h14" />
    </svg>
  )
}
