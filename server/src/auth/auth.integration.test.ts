import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

let app: Express
let prisma: (typeof import('../config/database.js'))['prisma']
const userIds: string[] = []

async function anonymousAgent() {
  const agent = request.agent(app)
  const csrf = await agent.get('/api/auth/csrf').expect(200)
  return { agent, csrfToken: csrf.body.csrfToken as string }
}

describe('authentication API', () => {
  beforeAll(async () => {
    const server = await import('../app.js')
    const database = await import('../config/database.js')
    app = server.app
    prisma = database.prisma
  })

  afterAll(async () => {
    for (const userId of userIds)
      await prisma.$executeRaw`DELETE FROM "session" WHERE sess->>'accountId' = ${userId}`
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.$disconnect()
  })

  it('registers a password-hashed account with its starter folder and session', async () => {
    const { agent, csrfToken } = await anonymousAgent()
    const email = `register-${crypto.randomUUID()}@example.test`
    const result = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(result.body.user.id)

    const user = await prisma.user.findUnique({
      where: { id: result.body.user.id },
      include: { driveItems: true },
    })
    expect(user?.passwordHash).not.toBe('correct-horse-battery')
    expect(user?.driveItems).toHaveLength(1)
    expect(user?.driveItems[0]).toMatchObject({ name: 'My Folder', kind: 'FOLDER', parentId: null })
    await agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ authenticated: true, user: { appearance: 'light' } }),
      )
  })

  it('persists appearance on the account and restores it in other sessions', async () => {
    const email = `appearance-${crypto.randomUUID()}@example.test`
    const first = await anonymousAgent()
    const registered = await first.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', first.csrfToken)
      .send({ email, password: 'correct-horse-battery', appearance: 'dark' })
      .expect(201)
    userIds.push(registered.body.user.id)
    await first.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.user.appearance).toBe('dark'))

    const second = await anonymousAgent()
    await second.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', second.csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(200)
    const csrfToken = (await second.agent.get('/api/auth/csrf').expect(200)).body
      .csrfToken as string
    await second.agent
      .patch('/api/auth/appearance')
      .set('X-CSRF-Token', csrfToken)
      .send({ appearance: 'light' })
      .expect(200)
      .expect(({ body }) => expect(body.appearance).toBe('light'))
    await second.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.user.appearance).toBe('light'))
    await first.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.user.appearance).toBe('light'))
    await second.agent
      .patch('/api/auth/appearance')
      .set('X-CSRF-Token', csrfToken)
      .send({ appearance: 'sepia' })
      .expect(400)
  })

  it('allows only one pending one-time code per account and purpose', async () => {
    const { agent, csrfToken } = await anonymousAgent()
    const email = `one-pending-code-${crypto.randomUUID()}@example.test`
    const registered = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(registered.body.user.id)
    const now = new Date()
    const createPendingCode = () =>
      prisma.oneTimeCode.create({
        data: {
          userId: registered.body.user.id,
          purpose: 'PASSWORD_RESET',
          codeHash: createHmac('sha256', process.env.OTP_HMAC_KEY!).update('123456').digest('hex'),
          createdAt: now,
          expiresAt: new Date(now.getTime() + 10 * 60_000),
        },
      })

    const attempts = await Promise.allSettled([createPendingCode(), createPendingCode()])
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1)
    expect(
      await prisma.oneTimeCode.count({
        where: { userId: registered.body.user.id, purpose: 'PASSWORD_RESET', status: 'PENDING' },
      }),
    ).toBe(1)
  })

  it('rejects missing CSRF, duplicate email registration, and invalid credentials safely', async () => {
    const { agent, csrfToken } = await anonymousAgent()
    const email = `duplicate-${crypto.randomUUID()}@example.test`
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct-horse-battery' })
      .expect(403)
    const created = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(created.body.user.id)
    const rotatedToken = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', rotatedToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(409)
    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', rotatedToken)
      .send({ email, password: 'incorrect-password' })
      .expect(401)
      .expect(({ body }) => expect(body.error.message).toBe('Email or password is incorrect.'))
  })

  it('rate-limits repeated failed password sign-in attempts and returns Retry-After', async () => {
    const { agent, csrfToken } = await anonymousAgent()
    const email = `throttle-${crypto.randomUUID()}@example.test`
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrfToken)
        .send({ email, password: 'incorrect-password' })
        .expect(401)
    }
    const limited = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'incorrect-password' })
      .expect(429)
    expect(limited.headers['retry-after']).toBeTruthy()
  })

  it('keeps other signed-in sessions active when the current device signs out', async () => {
    const email = `session-${crypto.randomUUID()}@example.test`
    const first = await anonymousAgent()
    const registered = await first.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', first.csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(registered.body.user.id)

    const second = await anonymousAgent()
    await second.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', second.csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(200)
    const firstCsrf = (await first.agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    await first.agent.post('/api/auth/logout').set('X-CSRF-Token', firstCsrf).send({}).expect(204)
    await first.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.authenticated).toBe(false))
    await second.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.authenticated).toBe(true))
  })

  it('verifies a six-digit password reset code, changes the password, and signs in automatically', async () => {
    const email = `reset-${crypto.randomUUID()}@example.test`
    const { agent, csrfToken } = await anonymousAgent()
    const registered = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(registered.body.user.id)
    const code = '123456'
    const codeHash = createHmac('sha256', process.env.OTP_HMAC_KEY!).update(code).digest('hex')
    const now = new Date()
    const otp = await prisma.oneTimeCode.create({
      data: {
        userId: registered.body.user.id,
        purpose: 'PASSWORD_RESET',
        codeHash,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    })
    const resetAgent = await anonymousAgent()

    await resetAgent.agent
      .post('/api/auth/password-reset/verify')
      .set('X-CSRF-Token', resetAgent.csrfToken)
      .send({ email, code })
      .expect(200)
    await resetAgent.agent
      .get('/api/auth/password-reset/status')
      .expect(200)
      .expect(({ body }) => expect(body.authorized).toBe(true))
    const completed = await resetAgent.agent
      .post('/api/auth/password-reset/complete')
      .set('X-CSRF-Token', resetAgent.csrfToken)
      .send({ password: 'a-new-correct-password' })
      .expect(200)
    expect(completed.body.user).toMatchObject({ id: registered.body.user.id, email })
    expect((await prisma.oneTimeCode.findUnique({ where: { id: otp.id } }))?.status).toBe(
      'CONSUMED',
    )
    await resetAgent.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ authenticated: true, user: { id: registered.body.user.id } }),
      )
    const second = await anonymousAgent()
    await second.agent
      .post('/api/auth/password-reset/verify')
      .set('X-CSRF-Token', second.csrfToken)
      .send({ email, code })
      .expect(400)
  })

  it('revokes a one-time code after five failed verification attempts', async () => {
    const email = `otp-attempts-${crypto.randomUUID()}@example.test`
    const { agent, csrfToken } = await anonymousAgent()
    const registered = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(registered.body.user.id)
    const codeHash = createHmac('sha256', process.env.OTP_HMAC_KEY!).update('123456').digest('hex')
    const now = new Date()
    const otp = await prisma.oneTimeCode.create({
      data: {
        userId: registered.body.user.id,
        purpose: 'PASSWORD_RESET',
        codeHash,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    })
    const reset = await anonymousAgent()

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await reset.agent
        .post('/api/auth/password-reset/verify')
        .set('X-CSRF-Token', reset.csrfToken)
        .send({ email, code: '000000' })
        .expect(400)
    }
    const updated = await prisma.oneTimeCode.findUnique({ where: { id: otp.id } })
    expect(updated).toMatchObject({ status: 'REVOKED', failedAttempts: 5 })
  })

  it('deletes all sessions only after a valid account-deletion code', async () => {
    const email = `delete-${crypto.randomUUID()}@example.test`
    const first = await anonymousAgent()
    const registered = await first.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', first.csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(201)
    userIds.push(registered.body.user.id)
    const second = await anonymousAgent()
    await second.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', second.csrfToken)
      .send({ email, password: 'correct-horse-battery' })
      .expect(200)

    const code = '876543'
    const codeHash = createHmac('sha256', process.env.OTP_HMAC_KEY!).update(code).digest('hex')
    const now = new Date()
    await prisma.oneTimeCode.create({
      data: {
        userId: registered.body.user.id,
        purpose: 'ACCOUNT_DELETION',
        codeHash,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    })
    const file = await prisma.driveItem.create({
      data: {
        ownerId: registered.body.user.id,
        name: 'account-data.bin',
        nameKey: 'account-data.bin',
        kind: 'FILE',
        content: {
          create: {
            mimeType: 'application/octet-stream',
            objectKey: `files/${registered.body.user.id}/account-data.bin`,
            sizeBytes: 42n,
          },
        },
      },
    })
    const stagingObjectKey = `staging/${registered.body.user.id}/unfinished-upload`
    const uploadFolder = await prisma.driveItem.findFirst({
      where: { ownerId: registered.body.user.id, kind: 'FOLDER' },
      select: { id: true },
    })
    expect(uploadFolder).toBeTruthy()
    await prisma.uploadReservation.create({
      data: {
        userId: registered.body.user.id,
        parentId: uploadFolder!.id,
        fileName: 'unfinished.bin',
        nameKey: 'unfinished.bin',
        reservedBytes: 128n,
        stagingObjectKey,
        uploadTokenHash: createHmac('sha256', 'integration-test-upload-hmac-key')
          .update(crypto.randomUUID())
          .digest('hex'),
        status: 'STREAMING',
        expiresAt: new Date(now.getTime() + 60 * 60_000),
      },
    })
    const firstCsrf = (await first.agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const secondCsrf = (await second.agent.get('/api/auth/csrf').expect(200)).body
      .csrfToken as string

    await first.agent
      .post('/api/auth/account-deletion/confirm')
      .set('X-CSRF-Token', firstCsrf)
      .send({ code: '00000000' })
      .expect(400)
    await first.agent
      .post('/api/auth/account-deletion/confirm')
      .set('X-CSRF-Token', firstCsrf)
      .send({ code: '0000000' })
      .expect(400)
    await first.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.authenticated).toBe(true))
    const concurrentConfirmations = await Promise.all([
      first.agent
        .post('/api/auth/account-deletion/confirm')
        .set('X-CSRF-Token', firstCsrf)
        .send({ code }),
      second.agent
        .post('/api/auth/account-deletion/confirm')
        .set('X-CSRF-Token', secondCsrf)
        .send({ code }),
    ])
    const statuses = concurrentConfirmations.map((response) => response.status)
    expect(statuses.filter((status) => status === 204)).toHaveLength(1)
    expect(statuses.every((status) => status === 204 || status === 400 || status === 401)).toBe(
      true,
    )
    await first.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.authenticated).toBe(false))
    await second.agent
      .get('/api/auth/session')
      .expect(200)
      .expect(({ body }) => expect(body.authenticated).toBe(false))
    expect(await prisma.user.findUnique({ where: { id: registered.body.user.id } })).toBeNull()
    const queuedCleanup = await prisma.storageCleanup.findMany({
      where: { objectKey: { in: [`files/${registered.body.user.id}/account-data.bin`, stagingObjectKey] } },
    })
    expect(queuedCleanup).toHaveLength(2)
    expect(queuedCleanup.find((job) => job.objectKey === `files/${registered.body.user.id}/account-data.bin`))
      .toMatchObject({ sizeBytes: 42n })
    const stagingCleanup = queuedCleanup.find((job) => job.objectKey === stagingObjectKey)
    expect(stagingCleanup?.sizeBytes).toBe(128n)
    expect(stagingCleanup!.availableAt.getTime()).toBeGreaterThan(Date.now())
    expect(await prisma.driveItem.findUnique({ where: { id: file.id } })).toBeNull()
  })
})
