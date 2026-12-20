import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

export function useMotionMounted(open: boolean, duration = 180) {
  const [mounted, setMounted] = useState(open)

  useEffect(() => {
    if (open) {
      // Opening must mount the surface before its CSS enter transition can run.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true)
      return
    }
    if (!mounted) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setMounted(false), reducedMotion ? 0 : duration)
    return () => window.clearTimeout(timer)
  }, [duration, mounted, open])

  return mounted
}

export function MotionSurface({
  open,
  className,
  panelClassName,
  style,
  collapse = false,
  children,
}: {
  open: boolean
  className: string
  panelClassName?: string
  style?: CSSProperties
  collapse?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={className}
      style={style}
      data-motion-surface
      data-motion-collapse={collapse || undefined}
      data-open={open}
      aria-hidden={open ? undefined : true}
      inert={!open}
    >
      <div className={panelClassName} data-motion-panel>
        {children}
      </div>
    </div>
  )
}
