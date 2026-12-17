import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export function Modal({
  title,
  close,
  open = true,
  children,
  size = 'default',
}: {
  title: string
  close: () => void
  open?: boolean
  children: ReactNode
  size?: 'default' | 'wide'
}) {
  const dialogRef = useRef<HTMLElement>(null)
  const titleId = useId()
  const closeRef = useRef(close)
  const lastChildrenRef = useRef<ReactNode>(children)
  const lastTitleRef = useRef(title)
  const [clearClosedContent, setClearClosedContent] = useState(!open)
  useEffect(() => {
    closeRef.current = close
  }, [close])
  useEffect(() => {
    if (open) {
      lastChildrenRef.current = children
      lastTitleRef.current = title
      setClearClosedContent(false)
      return
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setClearClosedContent(true), reducedMotion ? 0 : 180)
    return () => window.clearTimeout(timer)
  }, [children, open, title])
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const root = dialogRef.current
    const focusable = () =>
      Array.from(
        root?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]',
        ) ?? [],
      )
    focusable()[0]?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
      if (event.key === 'Tab') {
        const elements = focusable()
        if (!elements.length) return
        if (event.shiftKey && document.activeElement === elements[0]) {
          event.preventDefault()
          elements[elements.length - 1]?.focus()
        } else if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) {
          event.preventDefault()
          elements[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [open])
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-[18px] backdrop-blur-[3px]"
      data-motion-surface
      data-open={open}
      aria-hidden={open ? undefined : true}
      inert={!open}
      onMouseDown={(event) => {
        if (open && event.target === event.currentTarget) close()
      }}
    >
      <section
        ref={dialogRef}
        className={`motion-origin-center w-full rounded-[14px] border border-slate-200 bg-white p-[22px] text-slate-800 shadow-[0_20px_50px_rgba(15,23,42,0.22)] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 ${size === 'wide' ? 'flex h-[min(560px,calc(100svh-36px))] max-h-[min(560px,calc(100svh-36px))] max-w-[720px] flex-col overflow-hidden' : 'max-h-[min(90svh,640px)] max-w-[440px] overflow-auto'}`}
        data-motion-panel
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="mb-5 shrink-0">
          <h2 id={titleId} className="m-0 text-lg font-semibold">
            {open || !clearClosedContent ? title : lastTitleRef.current}
          </h2>
        </div>
        {open || !clearClosedContent ? (children ?? lastChildrenRef.current) : null}
      </section>
    </div>
  )
}
