import { useEffect, useRef, useState } from 'react'
import { request } from '../../lib/api'

type UploadRow = {
  id: string
  file: File
  parentId: string | null
  status:
    | 'waiting'
    | 'reserving'
    | 'uploading'
    | 'finalizing'
    | 'conflict'
    | 'complete'
    | 'failed'
    | 'cancelled'
    | 'cancelling'
  progress: number
  message?: string
  uploadId?: string
  uploadUrl?: string
  uploadToken?: string
  staged?: boolean
  uploadName?: string
  keepBothAttempt?: number
  conflictItemId?: string
  conflictItemKind?: 'FILE' | 'FOLDER'
}

export type UploadProgress = Pick<UploadRow, 'id' | 'parentId' | 'progress' | 'message'> & { name: string; status: string; cancel: () => void; retry: () => void }

type ReservationResult = {
  index: number
  fileName: string | null
  status: 'ready' | 'error'
  uploadId?: string
  uploadUrl?: string
  uploadToken?: string
  error?: { code: string; message: string }
  conflictItemId?: string
  conflictItemKind?: 'FILE' | 'FOLDER'
}

type ReservationInput = { name: string; replaceItemId?: string }
type ConflictChoice = 'replace' | 'keep-both' | 'cancel'

export function UploadDialog({
  parentId,
  files,
  close,
  onComplete,
  onError,
  onDestination,
  onProgress,
  onConflict,
}: {
  parentId: string | undefined
  files: File[]
  close: () => void
  onComplete: () => void
  onError: (message: string) => void
  onDestination: (folderId: string | null) => void
  onProgress: (row: UploadProgress) => void
  onConflict: (conflict: { name: string; canReplace: boolean }) => Promise<ConflictChoice>
}) {
  const rowsRef = useRef<UploadRow[]>([])
  const startedRef = useRef(false)
  const cancelledRowsRef = useRef(new Set<string>())
  const activeRequestsRef = useRef(new Map<string, XMLHttpRequest>())
  const [destinationId, setDestinationId] = useState(parentId ?? '')

  async function cancelUpload(id: string) {
    const row = rowsRef.current.find((item) => item.id === id)
    if (!row || ['complete', 'cancelled'].includes(row.status)) return
    const activeRequest = activeRequestsRef.current.get(id)
    cancelledRowsRef.current.add(id)
    updateRow(id, { status: 'cancelling', message: undefined })
    activeRequest?.abort()
    if (row.uploadId) {
      try {
        const result = await request<{ status: string }>(`/api/uploads/${row.uploadId}`, { method: 'DELETE' })
        if (result.status === 'completed') updateRow(id, { status: 'complete', progress: 100, message: undefined })
        else updateRow(id, { status: 'cancelled', message: undefined })
      } catch {
        if (activeRequest) updateRow(id, { status: 'cancelled', message: undefined })
        else updateRow(id, { status: 'failed', message: 'Cancellation couldn’t be confirmed. Please try again.' })
      }
    }
  }

  async function retryUpload(id: string) {
    const row = rowsRef.current.find((item) => item.id === id)
    if (!row || row.status !== 'failed') return

    cancelledRowsRef.current.delete(id)
    if (row.uploadId) {
      try {
        const result = await request<{ status: string }>(`/api/uploads/${row.uploadId}`, { method: 'DELETE' })
        if (result.status === 'completed') {
          updateRow(id, { status: 'complete', progress: 100, message: undefined, staged: false })
          onComplete()
          return
        }
      } catch {
        updateRow(id, { message: 'We couldn’t restart this upload. Please try again.' })
        return
      }
    }

    const uploadName = row.uploadName ?? row.file.name
    updateRow(id, { status: 'waiting', message: undefined, progress: 0, staged: false })
    void requestReservations(
      [row],
      new Map([[row.id, { name: uploadName }]]),
      row.parentId,
    )
  }

  function updateRow(id: string, update: Partial<UploadRow>) {
    if (cancelledRowsRef.current.has(id) && !['cancelling', 'cancelled', 'complete', 'failed'].includes(update.status ?? '')) return
    const row = rowsRef.current.find((item) => item.id === id)
    if (row) {
      const next = { ...row, ...update }
      rowsRef.current = rowsRef.current.map((item) => item.id === id ? next : item)
      onProgress({ id, parentId: next.parentId, name: next.uploadName ?? next.file.name, status: statusLabel(next), progress: next.progress, message: next.message, cancel: () => void cancelUpload(id), retry: () => void retryUpload(id) })
    }
  }

  function addFiles(selectedFiles: File[], targetId = destinationId) {
    if (!selectedFiles.length) return
    const next = selectedFiles.map<UploadRow>((file) => ({
      id: crypto.randomUUID(),
      file,
      parentId: targetId || null,
      status: 'waiting',
      progress: 0,
    }))
    rowsRef.current = [...rowsRef.current, ...next]
    next.forEach((row) => onProgress({ id: row.id, parentId: row.parentId, name: row.file.name, status: 'Queued', progress: 0, cancel: () => void cancelUpload(row.id), retry: () => void retryUpload(row.id) }))
    setDestinationId(targetId)
    onDestination(targetId || null)
    close()
    void requestReservations(next, new Map(), targetId || null)
  }

  async function sendFile(
    row: UploadRow,
    upload: Pick<UploadRow, 'uploadId' | 'uploadUrl' | 'uploadToken' | 'staged'>,
  ): Promise<boolean> {
    let staged = Boolean(upload.staged)
    try {
      if (!staged) {
        if (!upload.uploadUrl || !upload.uploadToken || !upload.uploadId) {
          throw new Error('We couldn’t prepare this file for upload. Please try again.')
        }
        updateRow(row.id, { status: 'uploading', progress: 0, message: undefined, ...upload })
        await streamFile(row.id, row.file, upload.uploadUrl, upload.uploadToken, (progress) =>
          updateRow(row.id, { progress }),
        )
        staged = true
      }
      updateRow(row.id, { status: 'finalizing', progress: 100, staged: true, ...upload })
      await request(`/api/uploads/${upload.uploadId}/complete`, { method: 'POST' })
      updateRow(row.id, { status: 'complete', progress: 100, staged: false, message: undefined })
      return true
    } catch (requestError) {
      if (cancelledRowsRef.current.has(row.id)) return false
      if (upload.uploadId) {
        try {
          await request(`/api/uploads/${upload.uploadId}`, { method: 'DELETE' })
        } catch {
          // Keep the original upload error visible; the reservation will expire if cancellation fails.
        }
      }
      updateRow(row.id, {
        status: 'failed',
        staged,
        message:
          requestError instanceof Error ? requestError.message : 'This file could not be uploaded.',
      })
      return false
    }
  }

  function streamFile(
    rowId: string,
    file: File,
    uploadUrl: string,
    uploadToken: string,
    onProgress: (value: number) => void,
  ) {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      activeRequestsRef.current.set(rowId, xhr)
      xhr.open('PUT', uploadUrl)
      xhr.withCredentials = false
      xhr.setRequestHeader('Authorization', `Bearer ${uploadToken}`)
      xhr.setRequestHeader('Content-Type', 'application/octet-stream')
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.min(99, Math.floor((event.loaded / event.total) * 100)))
        }
      }
      const finish = (callback: () => void) => {
        activeRequestsRef.current.delete(rowId)
        callback()
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) finish(resolve)
        else {
          const payload = safeJson(xhr.responseText)
        finish(() => reject(new Error(payload?.error?.message ?? 'The upload didn’t finish. Please try this file again.')))
        }
      }
      xhr.onerror = () => {
        finish(() => reject(
          new Error('We couldn’t connect to CloudBox to upload this file. Check your connection and try again.'),
        ))
      }
      xhr.onabort = () => {
        finish(() => reject(new Error('Upload cancelled.')))
      }
      xhr.send(file)
    })
  }

  async function requestReservations(
    selected: UploadRow[],
    inputs: Map<string, ReservationInput> = new Map(),
    targetId: string | null = destinationId || null,
    keepBoth = false,
  ) {
    selected.forEach((row) => {
      updateRow(row.id, {
        status: 'reserving',
        progress: 0,
        message: undefined,
        conflictItemId: undefined,
        conflictItemKind: undefined,
        uploadId: undefined,
        uploadUrl: undefined,
        uploadToken: undefined,
        staged: false,
      })
    })
    try {
      const result = await request<{ results: ReservationResult[] }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({
          parentId: targetId,
          files: selected.map(({ id, file, uploadName }) => {
            const input = inputs.get(id)
            return {
              name: input?.name ?? uploadName ?? file.name,
              sizeBytes: file.size,
              declaredMimeType: file.type || undefined,
              replaceItemId: input?.replaceItemId,
            }
          }),
        }),
      })
      let completedAny = false
      for (const entry of result.results) {
        const row = selected[entry.index]
        if (!row) continue
        if (cancelledRowsRef.current.has(row.id)) {
          if (entry.status === 'ready' && entry.uploadId) {
            try {
              const result = await request<{ status: string }>(`/api/uploads/${entry.uploadId}`, { method: 'DELETE' })
              updateRow(row.id, { status: result.status === 'completed' ? 'complete' : 'cancelled', progress: result.status === 'completed' ? 100 : row.progress })
            } catch {
              updateRow(row.id, { status: 'failed', message: 'Cancellation couldn’t be confirmed. Please try again.' })
            }
          } else {
            updateRow(row.id, { status: 'cancelled', message: undefined })
          }
          continue
        }
        if (entry.status === 'error') {
          const isConflict = entry.error?.code === 'NAME_IN_USE'
          updateRow(row.id, {
            status: isConflict ? 'conflict' : 'failed',
            message: isConflict ? undefined : entry.error?.message ?? 'We couldn’t start this file’s upload. Please try again.',
            conflictItemId: entry.conflictItemId,
            conflictItemKind: entry.conflictItemKind,
            uploadName: inputs.get(row.id)?.name ?? row.uploadName,
          })
          if (isConflict) {
            const currentName = inputs.get(row.id)?.name ?? row.uploadName ?? row.file.name
            if (keepBoth) {
              const attempt =
                rowsRef.current.find((item) => item.id === row.id)?.keepBothAttempt ??
                row.keepBothAttempt ??
                1
              const numberedName = addNumberToName(row.file.name, attempt)
              updateRow(row.id, { uploadName: numberedName, keepBothAttempt: attempt + 1 })
              await requestReservations(
                [row],
                new Map([[row.id, { name: numberedName }]]),
                targetId,
                true,
              )
            } else {
              const choice = await onConflict({
                name: currentName,
                canReplace: entry.conflictItemKind === 'FILE' && Boolean(entry.conflictItemId),
              })
              if (choice === 'cancel') {
                updateRow(row.id, { status: 'cancelled', message: undefined })
              } else if (choice === 'replace' && entry.conflictItemId) {
                await requestReservations(
                  [row],
                  new Map([[row.id, { name: currentName, replaceItemId: entry.conflictItemId }]]),
                  targetId,
                )
              } else {
                const numberedName = addNumberToName(row.file.name, 1)
                updateRow(row.id, { uploadName: numberedName, keepBothAttempt: 2 })
                await requestReservations(
                  [row],
                  new Map([[row.id, { name: numberedName }]]),
                  targetId,
                  true,
                )
              }
            }
          }
          continue
        }
        updateRow(row.id, {
          uploadId: entry.uploadId,
          uploadUrl: entry.uploadUrl,
          uploadToken: entry.uploadToken,
          uploadName: entry.fileName ?? row.file.name,
        })
        completedAny = (await sendFile(row, entry)) || completedAny
      }
      if (completedAny) onComplete()
    } catch (requestError) {
      const message =
        requestError instanceof Error ? requestError.message : 'We couldn’t start these uploads. Please try again.'
      for (const row of selected) {
        if (cancelledRowsRef.current.has(row.id)) updateRow(row.id, { status: 'cancelled', message: undefined })
        else updateRow(row.id, { status: 'failed', message })
      }
      onError(message)
    }
  }

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    queueMicrotask(() => addFiles(files, parentId ?? ''))
    // Prevent React Strict Mode's development effect replay from uploading twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}

function statusLabel(row: UploadRow) {
  switch (row.status) {
    case 'waiting':
      return 'Ready to upload'
    case 'reserving':
      return 'Queued'
    case 'uploading':
      return 'Uploading'
    case 'finalizing':
      return 'Saving to CloudBox…'
    case 'conflict':
      return 'Choose an option'
    case 'complete':
      return 'Uploaded'
    case 'cancelled':
      return 'Cancelled'
    case 'cancelling':
      return 'Cancelling…'
    case 'failed':
      return 'Failed'
  }
}

function addNumberToName(name: string, number: number) {
  const dot = name.lastIndexOf('.')
  const hasExtension = dot > 0
  const base = hasExtension ? name.slice(0, dot) : name
  const extension = hasExtension ? name.slice(dot) : ''
  return `${base} ${String(number).padStart(2, '0')}${extension}`
}

function safeJson(value: string): { error?: { message?: string } } | null {
  try {
    return JSON.parse(value) as { error?: { message?: string } }
  } catch {
    return null
  }
}
