import { randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import { Router } from 'express'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { createAccountWithStarterFolder } from '../accounts/create-account.js'
import { requireAccount } from './middleware.js'
import { destroySession, regenerateSession } from './session.js'
import { beginGoogle, completeGoogle } from './oauth.js'
import { loginIdentityLimiter, loginIpLimiter } from './rate-limit.js'

export const authRouter = Router()

authRouter.get('/csrf', async (req, res) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString('hex')
    await new Promise<void>((resolve, reject) =>
      req.session.save((error) => (error ? reject(error) : resolve())),
    )
  }
  res.json({ csrfToken: req.session.csrfToken })
})

authRouter.post('/register', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const requestedAppearance = req.body?.appearance
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || email.length > 320) {
    throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 1024) {
    throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be at least 8 characters.')
  }
  if (
    requestedAppearance !== undefined &&
    requestedAppearance !== 'light' &&
    requestedAppearance !== 'dark'
  ) {
    throw new HttpError(400, 'INVALID_APPEARANCE', 'Choose light or dark appearance.')
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
  try {
    const { user } = await createAccountWithStarterFolder(prisma, {
      email,
      passwordHash,
      appearance: requestedAppearance === 'dark' ? 'DARK' : 'LIGHT',
    })
    await regenerateSession(req, user.id)
    res.status(201).json({ user: { id: user.id, email: user.email } })
  } catch (error) {
    if (isUniqueConflict(error))
      throw new HttpError(409, 'EMAIL_IN_USE', 'An account with this email already exists.')
    throw error
  }
})

authRouter.post('/login', loginIdentityLimiter, loginIpLimiter, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const user =
    email.length <= 320 && Buffer.byteLength(password, 'utf8') <= 1024
      ? await prisma.user.findUnique({ where: { email } })
      : null
  const valid = user?.passwordHash
    ? await argon2.verify(user.passwordHash, password).catch(() => false)
    : false
  if (!user || !valid)
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
  await regenerateSession(req, user.id)
  res.json({ user: { id: user.id, email: user.email } })
})

authRouter.get('/google', async (req, res) => beginGoogle(req, res, 'login'))
authRouter.get('/google/callback', completeGoogle)

authRouter.post('/google/link', requireAccount, async (req, res) => {
  const accountId = req.session.accountId!
  const user = await prisma.user.findUnique({
    where: { id: accountId },
    select: { id: true, googleSubject: true },
  })
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
  if (user.googleSubject)
    throw new HttpError(
      409,
      'GOOGLE_ALREADY_LINKED',
      'A Google account is already linked. Contact support before making a change.',
    )
  await beginGoogle(req, res, 'link', user.id)
})

authRouter.get('/session', async (req, res) => {
  if (!req.session.accountId) return res.json({ authenticated: false })
  const user = await prisma.user.findUnique({
    where: { id: req.session.accountId },
    select: { id: true, email: true, googleEmail: true, googleSubject: true, appearance: true },
  })
  if (!user) {
    await destroySession(req)
    return res.json({ authenticated: false })
  }
  res.json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      googleConnected: Boolean(user.googleSubject),
      googleEmail: user.googleEmail,
      appearance: user.appearance === 'DARK' ? 'dark' : 'light',
    },
  })
})

authRouter.patch('/appearance', requireAccount, async (req, res) => {
  const appearance = req.body?.appearance
  if (appearance !== 'light' && appearance !== 'dark') {
    throw new HttpError(400, 'INVALID_APPEARANCE', 'Choose light or dark appearance.')
  }
  const user = await prisma.user.update({
    where: { id: req.session.accountId! },
    data: { appearance: appearance === 'dark' ? 'DARK' : 'LIGHT' },
    select: { appearance: true },
  })
  res.json({ appearance: user.appearance === 'DARK' ? 'dark' : 'light' })
})

authRouter.post('/logout', requireAccount, async (req, res) => {
  await destroySession(req)
  res.clearCookie('cloudbox.sid', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
  res.status(204).end()
})

function isUniqueConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}
