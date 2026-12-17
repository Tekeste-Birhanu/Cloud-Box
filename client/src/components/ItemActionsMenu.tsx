import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MoreVerticalIcon } from './icons'
import { MotionSurface, useMotionMounted } from './MotionSurface'

export type ItemMenuAction = {
  label: string
  icon: ReactNode
  onSelect: () => void
  tone?: 'danger'
}

export function ItemActionsMenu({
  itemName,
  actions,
}: {
  itemName: string
  actions: ItemMenuAction[]
}) {
  const [open, setOpen] = useState(false)
  const delayedMenuMounted = useMotionMounted(open)
  const menuMounted = open || delayedMenuMounted
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, dark: false })

  useLayoutEffect(() => {
    if (!open) return
    const positionMenu = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      const menu = menuRef.current
      if (!trigger || !menu) return
      const margin = 8
      const gap = 4
      const menuRect = menu.getBoundingClientRect()
      const left = Math.max(
        margin,
        Math.min(trigger.right - menuRect.width, window.innerWidth - menuRect.width - margin),
      )
      const below = trigger.bottom + gap
      const above = trigger.top - menuRect.height - gap
      const fitsBelow = below + menuRect.height <= window.innerHeight - margin
      const fitsAbove = above >= margin
      const overlapsOverlay = (top: number) => {
        const menuBounds = {
          top,
          bottom: top + menuRect.height,
          left,
          right: left + menuRect.width,
        }
        return Array.from(
          document.querySelectorAll<HTMLElement>(
            '[role="status"], [role="alert"], [data-popup-obstacle]',
          ),
        )
          .filter(
            (element) =>
              element !== menu &&
              element.getClientRects().length > 0 &&
              getComputedStyle(element).visibility !== 'hidden',
          )
          .some((element) => {
            const bounds = element.getBoundingClientRect()
            return (
              menuBounds.left < bounds.right &&
              menuBounds.right > bounds.left &&
              menuBounds.top < bounds.bottom &&
              menuBounds.bottom > bounds.top
            )
          })
      }
      const top =
        fitsBelow && !overlapsOverlay(below)
          ? below
          : fitsAbove && !overlapsOverlay(above)
            ? above
            : fitsBelow
              ? below
              : Math.max(margin, above)
      const dark = Boolean(triggerRef.current?.closest('.dark'))
      setMenuPosition((current) =>
        current.top === top && current.left === left && current.dark === dark
          ? current
          : { top, left, dark },
      )
    }
    positionMenu()
    window.addEventListener('resize', positionMenu)
    window.addEventListener('scroll', positionMenu, true)
    return () => {
      window.removeEventListener('resize', positionMenu)
      window.removeEventListener('scroll', positionMenu, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const closeWhenHidden = () => {
      if (document.hidden) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('visibilitychange', closeWhenHidden)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('visibilitychange', closeWhenHidden)
    }
  }, [open])

  return (
    <div className="relative flex-none">
      <button
        ref={triggerRef}
        className="grid min-h-9 w-[38px] place-items-center rounded-[7px] border-0 bg-transparent p-0 text-slate-600 hover:bg-blue-50 hover:text-blue-700 aria-expanded:bg-blue-50 aria-expanded:text-blue-700 dark:text-neutral-300 dark:hover:bg-blue-950 dark:hover:text-blue-200 dark:aria-expanded:bg-blue-950 dark:aria-expanded:text-blue-200"
        type="button"
        aria-label={`Actions for ${itemName}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVerticalIcon className="h-5 w-5" />
      </button>
      {menuMounted &&
        createPortal(
          <MotionSurface
            open={open}
            className="fixed z-[60]"
            style={{ top: menuPosition.top, left: menuPosition.left }}
          >
            <div
              ref={menuRef}
              className={`grid w-[240px] gap-0.5 rounded-md border border-slate-200 bg-white p-[5px] shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-neutral-700 dark:bg-neutral-900 dark:shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${menuPosition.dark ? 'dark' : ''}`}
              style={{ visibility: menuPosition.top === 0 ? 'hidden' : 'visible' }}
              aria-label={`${itemName} actions`}
              role="menu"
            >
              {actions.map((action) => (
                <button
                  key={action.label}
                  className={`flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md border-0 bg-transparent px-2.5 text-left text-[13px] ${action.tone === 'danger' ? 'text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40' : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-blue-200'}`}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    action.onSelect()
                  }}
                >
                  {action.icon}
                  {action.label}
                </button>
              ))}
            </div>
          </MotionSurface>,
          document.body,
        )}
    </div>
  )
}
