import { randomBytes } from 'node:crypto'
import type { Request } from 'express'

export function regenerateSession(req: Request, accountId?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error)
      req.session.csrfToken = randomBytes(32).toString('hex')
      if (accountId) req.session.accountId = accountId
      saveSession(req).then(resolve, reject)
    })
  })
}

export function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) =>
    req.session.save((error) => (error ? reject(error) : resolve())),
  )
}

export function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) =>
    req.session.destroy((error) => (error ? reject(error) : resolve())),
  )
}
