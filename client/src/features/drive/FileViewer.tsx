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
  const isMp3 = file.name.toLowerCase().endsWith('.mp3')
  const isAudio = file.mimeType === 'audio/mpeg' || isMp3
  const canPreview = previewTypes.has(file.mimeType ?? '') || isMp3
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
      const targetIsControl =
        event.target instanceof Element &&
        Boolean(event.target.closest('input, textarea, select, button, [contenteditable="true"]'))
      if (!targetIsControl && event.key === 'ArrowLeft' && currentIndex > 0)
        changeRef.current(currentIndex - 1)
      if (
        !targetIsControl &&
        event.key === 'ArrowRight' &&
        currentIndex < filesRef.current.length - 1
      )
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
            ) : isAudio ? (
              <AudioPreview
                src={src}
                name={file.name}
                sizeBytes={file.sizeBytes}
                onError={() =>
                  setMediaError(
                    'Audio playback failed. You can download the file and try another app.',
                  )
                }
              />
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

function formatAudioTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const minutes = Math.floor(seconds / 60)
  const remainder = Math.floor(seconds % 60)
  return `${minutes}:${remainder.toString().padStart(2, '0')}`
}

function formatAudioSize(sizeBytes?: string | null) {
  if (sizeBytes == null || sizeBytes.trim() === '') return 'MP3 audio'
  const bytes = Number(sizeBytes)
  if (!Number.isFinite(bytes) || bytes < 0) return 'MP3 audio'
  if (bytes < 1_000_000) return `MP3 audio · ${(bytes / 1_000).toFixed(1)} KB`
  return `MP3 audio · ${(bytes / 1_000_000).toFixed(1)} MB`
}

function AudioPreview({
  src,
  name,
  sizeBytes,
  onError,
}: {
  src: string
  name: string
  sizeBytes?: string | null
  onError: () => void
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [metadataLoaded, setMetadataLoaded] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [volume, setVolume] = useState(0.72)
  const [lastAudibleVolume, setLastAudibleVolume] = useState(0.72)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = volume
    audio.muted = muted
  }, [volume, muted])

  async function togglePlayback() {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      try {
        if (audio.ended) audio.currentTime = 0
        await audio.play()
      } catch {
        onError()
      }
    } else {
      audio.pause()
    }
  }

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-4 py-8 sm:px-8 sm:py-12">
      <article className="w-full max-w-[720px] rounded-2xl border border-neutral-800 bg-neutral-900 px-5 py-7 shadow-[0_24px_70px_rgba(0,0,0,0.24)] sm:px-10 sm:py-10">
        <audio
          ref={audioRef}
          className="sr-only"
          aria-hidden="true"
          preload="metadata"
          src={src}
          onLoadedMetadata={(event) => {
            const audio = event.currentTarget
            setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
            setCurrentTime(audio.currentTime)
            setMetadataLoaded(true)
          }}
          onDurationChange={(event) => {
            const nextDuration = event.currentTarget.duration
            if (Number.isFinite(nextDuration)) setDuration(nextDuration)
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={onError}
        >
          Your browser cannot play this audio file.
        </audio>

        <div className="flex flex-col items-center text-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-blue-950 text-blue-300 shadow-[0_14px_32px_rgba(0,0,0,0.24)] sm:h-28 sm:w-28">
            <svg className="h-12 w-12 sm:h-14 sm:w-14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 18V6.8L18 5v10.5M9 18c0 1.1-1.1 2-2.5 2S4 19.1 4 18s1.1-2 2.5-2S9 16.9 9 18Zm9-2.5c0 1.1-1.1 2-2.5 2s-2.5-.9-2.5-2 1.1-2 2.5-2 2.5.9 2.5 2Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h2 className="mt-6 max-w-full truncate text-xl font-semibold tracking-[-0.01em] sm:text-2xl">
            {name.replace(/\.[^/.]+$/, '')}
          </h2>
          <p className="mt-1.5 text-sm text-neutral-400">{formatAudioSize(sizeBytes)}</p>
        </div>

        <div className="mt-8 sm:mt-10">
          <label className="sr-only" htmlFor="audio-seek">Audio seek position</label>
          <input
            id="audio-seek"
            className="h-11 w-full cursor-pointer accent-blue-500 disabled:cursor-wait"
            type="range"
            min="0"
            max={duration || 0}
            step="0.1"
            value={Math.min(currentTime, duration)}
            disabled={!metadataLoaded || duration <= 0}
            onChange={(event) => {
              const nextTime = Number(event.currentTarget.value)
              if (audioRef.current) audioRef.current.currentTime = nextTime
              setCurrentTime(nextTime)
            }}
            aria-valuetext={`${formatAudioTime(currentTime)} of ${formatAudioTime(duration)}`}
          />
          <div className="mt-1 flex justify-between text-xs tabular-nums text-neutral-400 sm:text-sm">
            <span>{formatAudioTime(currentTime)}</span>
            <span>{formatAudioTime(duration)}</span>
          </div>

          <div className="relative mt-5 flex items-center justify-between sm:mt-7">
            <div className="hidden w-24 sm:block sm:w-36" aria-hidden="true" />
            <button
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition-colors hover:bg-blue-500 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 max-[639px]:absolute max-[639px]:left-1/2 max-[639px]:-translate-x-1/2 sm:h-16 sm:w-16"
              type="button"
              onClick={() => void togglePlayback()}
              aria-label={playing ? 'Pause audio' : 'Play audio'}
              title={playing ? 'Pause' : 'Play'}
              disabled={!metadataLoaded}
            >
              {playing ? (
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 6v12M15 6v12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              ) : (
                <svg className="ml-0.5 h-7 w-7" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m8.5 6.5 9 5.5-9 5.5v-11Z" fill="currentColor" stroke="currentColor" strokeLinejoin="round" />
                </svg>
              )}
            </button>

            <div className="flex w-24 items-center justify-end gap-1 sm:w-36 sm:gap-2">
              <button
                className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-neutral-300 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-blue-400"
                type="button"
                onClick={() => {
                  if (muted && volume === 0) setVolume(lastAudibleVolume)
                  setMuted((current) => !current)
                }}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute' : 'Mute'}
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 10v4h3l4 3V7L8 10H5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  {muted ? (
                    <path d="m16 10 4 4m0-4-4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  ) : (
                    <path d="M16 9.5a4 4 0 0 1 0 5M18.5 7a7.4 7.4 0 0 1 0 10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  )}
                </svg>
              </button>
              <label className="sr-only" htmlFor="audio-volume">Volume</label>
              <input
                id="audio-volume"
                className="h-11 w-11 cursor-pointer accent-blue-500 sm:w-20"
                type="range"
                min="0"
                max="100"
                value={muted ? 0 : Math.round(volume * 100)}
                onChange={(event) => {
                  const nextVolume = Number(event.currentTarget.value) / 100
                  setVolume(nextVolume)
                  if (nextVolume > 0) setLastAudibleVolume(nextVolume)
                  setMuted(nextVolume === 0)
                }}
                aria-valuetext={`${muted ? 0 : Math.round(volume * 100)} percent`}
              />
            </div>
          </div>
        </div>
      </article>
    </div>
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
  const touchStart = useRef<{ x: number; y: number } | null>(null)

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
      <div
        className={contentClassName}
        onPointerDown={(event) => {
          if (event.pointerType !== 'touch') return
          const target = event.target
          if (
            target instanceof Element &&
            target.closest('button, a, input, audio, video, [contenteditable="true"]')
          ) {
            touchStart.current = null
            return
          }
          touchStart.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerUp={(event) => {
          const start = touchStart.current
          touchStart.current = null
          if (!start || event.pointerType !== 'touch') return
          const deltaX = event.clientX - start.x
          const deltaY = event.clientY - start.y
          if (Math.abs(deltaX) < 64 || Math.abs(deltaX) < Math.abs(deltaY) * 1.3) return
          if (deltaX < 0 && index < fileCount - 1) onChange(index + 1)
          if (deltaX > 0 && index > 0) onChange(index - 1)
        }}
        onPointerCancel={() => {
          touchStart.current = null
        }}
      >
        {children}
      </div>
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
