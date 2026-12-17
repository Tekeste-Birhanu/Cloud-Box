import { useEffect, useState } from 'react'

export function RateLimitStatus({
  retryAt,
  className,
}: {
  retryAt: number | null
  className: string
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (retryAt === null || retryAt <= Date.now()) return
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(intervalId)
  }, [retryAt])

  const remainingSeconds = retryAt === null ? null : Math.max(0, Math.ceil((retryAt - now) / 1000))
  const message =
    remainingSeconds === null
      ? 'Too many attempts. Please wait before trying again.'
      : remainingSeconds === 0
        ? 'The wait has ended. You can try again now.'
        : `Too many attempts. Try again in ${formatDuration(remainingSeconds)}.`

  return (
    <p className={className} role="alert" aria-live="assertive">
      {message}
    </p>
  )
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
  if (seconds < 60 * 60) {
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.ceil((seconds % 3600) / 60)
  if (hours < 24) {
    return minutes === 0
      ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
      : `${hours} ${hours === 1 ? 'hour' : 'hours'} and ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }

  const days = Math.floor(hours / 24)
  const remainingHours = hours % 24
  return remainingHours === 0
    ? `${days} ${days === 1 ? 'day' : 'days'}`
    : `${days} ${days === 1 ? 'day' : 'days'} and ${remainingHours} ${remainingHours === 1 ? 'hour' : 'hours'}`
}
