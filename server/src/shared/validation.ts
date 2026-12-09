import { HttpError } from './http-error.js'

export function validateItemName(value: unknown): { name: string; nameKey: string } {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_NAME', 'Enter a valid name.')
  }
  const name = value.trim()
  const invalidCharacter = [...name].some((character) => {
    const codePoint = character.codePointAt(0)!
    return character === '/' || character === '\\' || codePoint < 32 || codePoint === 127
  })
  if (!name || [...name].length > 255 || invalidCharacter) {
    throw new HttpError(
      400,
      'INVALID_NAME',
      'Names must be 1–255 characters and cannot contain slashes or control characters.',
    )
  }
  return { name, nameKey: name.toLowerCase() }
}

export function parseUuid(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)
  ) {
    throw new HttpError(400, `INVALID_${field.toUpperCase()}`, `Enter a valid ${field}.`)
  }
  return value
}
