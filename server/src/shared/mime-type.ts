export const inlineMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'audio/mpeg',
  'video/mp4',
  'video/webm',
])

export function detectMimeType(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'image/png'
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP')
    return 'image/webp'
  if (ascii(bytes, 0, 5) === '%PDF-') return 'application/pdf'
  if (isMp3(bytes)) return 'audio/mpeg'
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') return 'video/mp4'
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return 'video/webm'
  return 'application/octet-stream'
}

function isMp3(bytes: Uint8Array) {
  if (bytes.length >= 10 && ascii(bytes, 0, 3) === 'ID3') {
    const version = bytes[3]
    const sizeBytes = bytes.subarray(6, 10)
    const validHeader =
      version !== undefined &&
      version >= 2 &&
      version <= 4 &&
      sizeBytes.every((value) => (value & 0x80) === 0)
    if (validHeader) return true
  }

  return (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    (bytes[1]! & 0xe0) === 0xe0 &&
    ((bytes[1]! >> 3) & 0x03) !== 0x01 &&
    ((bytes[1]! >> 1) & 0x03) !== 0 &&
    ((bytes[2]! >> 4) & 0x0f) !== 0 &&
    ((bytes[2]! >> 4) & 0x0f) !== 0x0f &&
    ((bytes[2]! >> 2) & 0x03) !== 0x03
  )
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}
