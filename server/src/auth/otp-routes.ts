import argon2 from 'argon2'
import { Router } from 'express'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { enqueueObjectCleanup } from '../storage/cleanup.js'
import { lockProjectQuota } from '../storage/quota-lock.js'
import { makeOneTimeCode, matchesOneTimeCode, sendVerificationCode } from './email.js'
import { requireAccount } from './middleware.js'
import {
  otpSendAccountLimiter,
  otpSendIpLimiter,
  otpVerifyAccountLimiter,
  otpVerifyIpLimiter,
} from './rate-limit.js'
import { destroySession, regenerateSession, saveSession } from './session.js'

export const otpRouter = Router()
const genericResetMessage =
  'If this email can be used to recover an account, we’ve sent a recovery code to your inbox.'

otpRouter.post(
  '/password-reset/request',
  otpSendAccountLimiter,
  otpSendIpLimiter,
  async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || email.length > 320) {
      return res.status(200).json({ message: genericResetMessage })
    }
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    })
    if (!user?.passwordHash) return res.status(200).json({ message: genericResetMessage })

    let recordId: string | undefined
    try {
      const { code, codeHash } = makeOneTimeCode()
      const now = new Date()
      await prisma.$transaction(async (tx) => {
        // Serialize code replacement so simultaneous requests cannot leave multiple active codes.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`
        await tx.oneTimeCode.updateMany({
          where: { userId: user.id, purpose: 'PASSWORD_RESET', status: 'PENDING' },
          data: { status: 'REVOKED' },
        })
        const record = await tx.oneTimeCode.create({
          data: {
            userId: user.id,
            purpose: 'PASSWORD_RESET',
            codeHash,
            createdAt: now,
            expiresAt: new Date(now.getTime() + 10 * 60_000),
          },
        })
        recordId = record.id
      })
      await sendVerificationCode(user.email, code, 'password reset')
    } catch {
      if (recordId)
        await prisma.oneTimeCode
          .updateMany({ where: { id: recordId, status: 'PENDING' }, data: { status: 'REVOKED' } })
          .catch(() => undefined)
      console.error('Password reset code delivery is unavailable')
    }
    res.json({ message: genericResetMessage })
  },
)

otpRouter.get('/password-reset/status', async (req, res) => {
  const authorization = req.session.passwordReset
  if (!authorization || authorization.expiresAt <= Date.now())
    return res.json({ authorized: false })
  const record = await prisma.oneTimeCode.findFirst({
    where: {
      id: authorization.codeId,
      userId: authorization.accountId,
      purpose: 'PASSWORD_RESET',
      status: 'PENDING',
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  })
  res.json({ authorized: Boolean(record) })
})

otpRouter.post(
  '/password-reset/verify',
  otpVerifyAccountLimiter,
  otpVerifyIpLimiter,
  async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const code = typeof req.body?.code === 'string' ? req.body.code : ''
    if (!/^\d{6}$/u.test(code)) {
      throw new HttpError(400, 'INVALID_RESET', 'That code is invalid or has expired.')
    }
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    })
    const record = user?.passwordHash
      ? await prisma.oneTimeCode.findFirst({
          where: { userId: user.id, purpose: 'PASSWORD_RESET', status: 'PENDING' },
        })
      : null
    if (!user?.passwordHash || !record || record.expiresAt <= new Date()) {
      if (record)
        await prisma.oneTimeCode.updateMany({
          where: { id: record.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        })
      throw new HttpError(
        400,
        'INVALID_RESET',
        'That code is invalid or has expired. Request a new code and try again.',
      )
    }
    let matches: boolean
    try {
      matches = matchesOneTimeCode(code, record.codeHash)
    } catch {
      throw new HttpError(503, 'OTP_NOT_CONFIGURED', 'Email verification is not configured yet.')
    }
    if (!matches) {
      await recordFailedCodeAttempt(record.id)
      throw new HttpError(
        400,
        'INVALID_RESET',
        'That code is invalid or has expired. Request a new code and try again.',
      )
    }
    req.session.passwordReset = {
      accountId: user.id,
      codeId: record.id,
      expiresAt: record.expiresAt.getTime(),
    }
    await saveSession(req)
    res.json({ verified: true })
  },
)

otpRouter.post('/password-reset/complete', async (req, res) => {
  const authorization = req.session.passwordReset
  if (!authorization || authorization.expiresAt <= Date.now())
    throw new HttpError(
      401,
      'RESET_AUTH_REQUIRED',
      'Verify a recovery code before setting a new password.',
    )
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 1024) {
    throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be at least 8 characters.')
  }
  const now = new Date()
  const record = await prisma.oneTimeCode.findFirst({
    where: {
      id: authorization.codeId,
      userId: authorization.accountId,
      purpose: 'PASSWORD_RESET',
      status: 'PENDING',
      expiresAt: { gt: now },
    },
    select: { id: true },
  })
  if (!record)
    throw new HttpError(
      400,
      'INVALID_RESET',
      'That code is invalid or has expired. Request a new code and try again.',
    )

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
  const completedAt = new Date()
  // Rotate the anonymous session before upgrading it, while preserving the short-lived grant.
  await regenerateSession(req)
  req.session.passwordReset = authorization
  await saveSession(req)

  const result = await prisma.$transaction(async (tx) => {
    const consumed = await tx.oneTimeCode.updateMany({
      where: {
        id: record.id,
        userId: authorization.accountId,
        purpose: 'PASSWORD_RESET',
        status: 'PENDING',
        expiresAt: { gt: completedAt },
      },
      data: { status: 'CONSUMED', consumedAt: completedAt },
    })
    if (consumed.count !== 1) return null
    return tx.user.update({
      where: { id: authorization.accountId },
      data: { passwordHash },
      select: { id: true, email: true },
    })
  })
  if (!result)
    throw new HttpError(
      400,
      'INVALID_RESET',
      'That code is invalid or has expired. Request a new code and try again.',
    )

  req.session.accountId = result.id
  delete req.session.passwordReset
  await saveSession(req)
  res.json({ user: { id: result.id, email: result.email } })
})

otpRouter.patch('/password', requireAccount, async (req, res) => {
  const accountId = req.session.accountId!
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : ''
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : ''
  if (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 1024)
    throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be at least 8 characters.')
  const user = await prisma.user.findUnique({
    where: { id: accountId },
    select: { passwordHash: true },
  })
  if (
    !user?.passwordHash ||
    !(await argon2.verify(user.passwordHash, currentPassword).catch(() => false))
  ) {
    throw new HttpError(401, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.')
  }
  await prisma.user.update({
    where: { id: accountId },
    data: { passwordHash: await argon2.hash(newPassword, { type: argon2.argon2id }) },
  })
  res.json({ message: 'Your password has been changed.' })
})

otpRouter.post(
  '/account-deletion/code',
  requireAccount,
  otpSendAccountLimiter,
  otpSendIpLimiter,
  async (req, res) => {
    const accountId = req.session.accountId!
    const user = await prisma.user.findUnique({
      where: { id: accountId },
      select: { id: true, email: true },
    })
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
    const { code, codeHash } = makeOneTimeCode()
    const now = new Date()
    const recordId = await prisma.$transaction(async (tx) => {
      // Serialize code replacement and prevent overlapping valid deletion codes.
      const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE
      `
      if (lockedUser.length === 0)
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
      await tx.oneTimeCode.updateMany({
        where: { userId: user.id, purpose: 'ACCOUNT_DELETION', status: 'PENDING' },
        data: { status: 'REVOKED' },
      })
      const record = await tx.oneTimeCode.create({
        data: {
          userId: user.id,
          purpose: 'ACCOUNT_DELETION',
          codeHash,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 10 * 60_000),
        },
        select: { id: true },
      })
      return record.id
    })
    try {
      await sendVerificationCode(user.email, code, 'account deletion')
    } catch {
      await prisma.oneTimeCode.updateMany({
        where: { id: recordId, status: 'PENDING' },
        data: { status: 'REVOKED' },
      })
      console.error('Account deletion code delivery is unavailable')
      throw new HttpError(
        503,
        'EMAIL_UNAVAILABLE',
        'We could not send the verification email. Please try again later.',
      )
    }
    res.json({ message: 'A confirmation code has been sent to your email.' })
  },
)

otpRouter.post(
  '/account-deletion/confirm',
  requireAccount,
  otpVerifyAccountLimiter,
  otpVerifyIpLimiter,
  async (req, res) => {
    const userId = req.session.accountId!
    const code = typeof req.body?.code === 'string' ? req.body.code : ''
    if (!/^\d{6}$/u.test(code))
      throw new HttpError(400, 'INVALID_CODE', 'Enter the six-digit email code.')
    const record = await prisma.oneTimeCode.findFirst({
      where: { userId, purpose: 'ACCOUNT_DELETION', status: 'PENDING' },
    })
    if (!record || record.expiresAt <= new Date()) {
      if (record)
        await prisma.oneTimeCode.updateMany({
          where: { id: record.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        })
      throw new HttpError(
        400,
        'INVALID_CODE',
        'That code is invalid or has expired. Request a new code and try again.',
      )
    }
    let matches: boolean
    try {
      matches = matchesOneTimeCode(code, record.codeHash)
    } catch {
      throw new HttpError(503, 'OTP_NOT_CONFIGURED', 'Email verification is not configured yet.')
    }
    if (!matches) {
      await recordFailedCodeAttempt(record.id)
      throw new HttpError(
        400,
        'INVALID_CODE',
        'That code is invalid or has expired. Request a new code and try again.',
      )
    }
    const now = new Date()
    const deleted = await prisma.$transaction(async (tx) => {
      await lockProjectQuota(tx)
      const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
      `
      if (!lockedUser.length) return false
      const consumed = await tx.oneTimeCode.updateMany({
        where: { id: record.id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'CONSUMED', consumedAt: now },
      })
      if (consumed.count !== 1) return false

      const contents = await tx.fileContent.findMany({
        where: { item: { ownerId: userId } },
        select: { objectKey: true, sizeBytes: true },
      })
      const reservations = await tx.uploadReservation.findMany({
        where: { userId, status: { not: 'COMPLETED' } },
        select: { stagingObjectKey: true, reservedBytes: true, status: true },
      })
      const activeUploadGraceEnd = new Date(now.getTime() + 3 * 60 * 60 * 1000)
      await enqueueObjectCleanup(tx, [
        ...contents.map(({ objectKey, sizeBytes }) => ({ objectKey, sizeBytes })),
        ...reservations.map(({ stagingObjectKey, reservedBytes, status }) => ({
          objectKey: stagingObjectKey,
          sizeBytes: reservedBytes,
          availableAt: ['ACTIVE', 'STREAMING', 'STAGED'].includes(status) ? activeUploadGraceEnd : now,
        })),
      ])
      await tx.$executeRaw`DELETE FROM "session" WHERE sess->>'accountId' = ${userId}`
      await tx.user.delete({ where: { id: userId } })
      return true
    })
    if (!deleted)
      throw new HttpError(
        400,
        'INVALID_CODE',
        'That code is invalid or has expired. Request a new code and try again.',
      )
    await destroySession(req)
    res.clearCookie('cloudbox.sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    })
    res.status(204).end()
  },
)

async function recordFailedCodeAttempt(recordId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.oneTimeCode.updateMany({
      where: { id: recordId, status: 'PENDING', failedAttempts: { lt: 5 } },
      data: { failedAttempts: { increment: 1 } },
    })
    await tx.oneTimeCode.updateMany({
      where: { id: recordId, status: 'PENDING', failedAttempts: { gte: 5 } },
      data: { status: 'REVOKED' },
    })
  })
}
