import { useEffect, useRef } from 'react'

export function AutoDismissStatus({
  message,
  className,
  onDismiss,
  durationMs = 7000,
  role = 'status',
}: {
  message: string
  className: string
  onDismiss: () => void
  durationMs?: number
  role?: 'status' | 'alert'
}) {
  const onDismissRef = useRef(onDismiss)

  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])

  useEffect(() => {
    if (!message) return
    const timeoutId = window.setTimeout(() => onDismissRef.current(), durationMs)
    return () => window.clearTimeout(timeoutId)
  }, [message, durationMs])

  if (!message) return null
  return (
    <p className={className} role={role} aria-live={role === 'alert' ? 'assertive' : 'polite'}>
      {message}
    </p>
  )
}
