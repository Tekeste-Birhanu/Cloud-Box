import { timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../shared/http-error.js'

export function requireAccount(req: Request, _res: Response, next: NextFunction) {
  if (!req.session.accountId)
    return next(new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.'))
  next()
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next()
  const expected = req.session.csrfToken
  const provided = req.get('X-CSRF-Token')
  if (!expected || !provided)
    return next(new HttpError(403, 'CSRF_INVALID', 'Refresh the page and try again.'))
  const expectedBytes = Buffer.from(expected)
  const providedBytes = Buffer.from(provided)
  if (
    expectedBytes.length !== providedBytes.length ||
    !timingSafeEqual(expectedBytes, providedBytes)
  ) {
    return next(new HttpError(403, 'CSRF_INVALID', 'Refresh the page and try again.'))
  }
  next()
}
