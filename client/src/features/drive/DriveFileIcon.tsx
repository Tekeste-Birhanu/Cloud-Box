import { MusicNoteIcon } from '../../components/icons'

type DriveFileIconProps = {
  name: string
  mimeType?: string | null
  className?: string
}

export function DriveFileIcon({ name, mimeType, className = 'h-[21px] w-[21px]' }: DriveFileIconProps) {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  const type = mimeType?.split('/')[0]
  const isImage = type === 'image' || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(extension)
  const isVideo = type === 'video' || ['mp4', 'webm', 'mov', 'm4v'].includes(extension)
  const isAudio = type === 'audio' || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(extension)

  if (isAudio) return <MusicNoteIcon className={className} />

  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {isImage ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9" r="1.5" />
          <path d="m21 15-5-5L5 20" />
        </>
      ) : isVideo ? (
        <>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m10 9 5 3-5 3z" />
        </>
      ) : (
        <>
          <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
          <path d="M14 3v5h5M9 13h6m-6 4h7" />
        </>
      )}
    </svg>
  )
}
