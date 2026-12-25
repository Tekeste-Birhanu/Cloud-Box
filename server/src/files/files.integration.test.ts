import { Readable } from 'node:stream'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

let app: Express
let prisma: (typeof import('../config/database.js'))['prisma']
const createdUserIds: string[] = []

async function signedInAgent(email: string) {
  const agent = request.agent(app)
  const csrf = await agent.get('/api/auth/csrf').expect(200)
  const account = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', csrf.body.csrfToken as string)
    .send({ email, password: 'correct-horse-battery' })
    .expect(201)
  const userId = account.body.user.id as string
  createdUserIds.push(userId)
  return { agent, userId }
}

async function createFile(userId: string, name: string, mimeType: string, key: string) {
  return prisma.driveItem.create({
    data: {
      ownerId: userId,
      name,
      nameKey: name.toLowerCase(),
      kind: 'FILE',
      content: { create: { mimeType, objectKey: key, sizeBytes: 5n } },
    },
  })
}

describe('private file content preview safety', () => {
  beforeAll(async () => {
    const server = await import('../app.js')
    const database = await import('../config/database.js')
    app = server.app
    prisma = database.prisma
  })

  afterEach(() => vi.restoreAllMocks())

  afterAll(async () => {
    for (const userId of createdUserIds)
      await prisma.$executeRaw`DELETE FROM "session" WHERE sess->>'accountId' = ${userId}`
    if (createdUserIds.length)
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    if (prisma) await prisma.$disconnect()
  })

  it('forces unknown content to download even when its filename looks active', async () => {
    const { agent, userId } = await signedInAgent(`preview-${crypto.randomUUID()}@example.test`)
    const file = await createFile(userId, 'payload.html', 'application/octet-stream', 'test/unknown')
    const send = vi.spyOn((await import('../storage/client.js')).objectStorageClient, 'send')
    send.mockResolvedValue({ Body: Readable.from([Buffer.from('hello')]) } as never)

    const response = await agent.get(`/api/files/${file.id}/content`).expect(200)
    expect(response.headers['content-type']).toMatch(/^application\/octet-stream/)
    expect(response.headers['content-disposition']).toMatch(/^attachment;/)
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.body.toString()).toBe('hello')
  })

  it('does not preview an MP3-named file unless its stored bytes verify as MP3', async () => {
    const { agent, userId } = await signedInAgent(`mp3-${crypto.randomUUID()}@example.test`)
    const file = await createFile(userId, 'audio.mp3', 'application/octet-stream', 'test/not-mp3')
    const send = vi.spyOn((await import('../storage/client.js')).objectStorageClient, 'send')
    send.mockImplementation(
      (async (command: { input?: { Range?: string } }) => {
        if (command.input?.Range) {
          return { Body: { transformToByteArray: async () => Buffer.from('<html') } }
        }
        return { Body: Readable.from([Buffer.from('<html')]) }
      }) as never,
    )

    const response = await agent.get(`/api/files/${file.id}/content`).expect(200)
    expect(response.headers['content-type']).toMatch(/^application\/octet-stream/)
    expect(response.headers['content-disposition']).toMatch(/^attachment;/)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('stores a misleading declared image type as unknown and serves it only as a download', async () => {
    const { agent, userId } = await signedInAgent(`upload-type-${crypto.randomUUID()}@example.test`)
    const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const reservationResponse = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .send({
        parentId: null,
        files: [{ name: 'payload.png', sizeBytes: 5, declaredMimeType: 'image/png' }],
      })
      .expect(201)
    const reservationId = reservationResponse.body.results[0].uploadId as string
    await prisma.uploadReservation.update({
      where: { id: reservationId },
      data: { status: 'STAGED', actualBytes: 5n },
    })

    const send = vi.spyOn((await import('../storage/client.js')).objectStorageClient, 'send')
    send.mockImplementation(
      (async (command: { constructor: { name: string }; input?: { Range?: string } }) => {
        if (command.constructor.name === 'HeadObjectCommand') return { ContentLength: 5 }
        if (command.input?.Range) {
          return { Body: { transformToByteArray: async () => Buffer.from('<html') } }
        }
        return { Body: Readable.from([Buffer.from('<html')]) }
      }) as never,
    )

    const completed = await agent
      .post(`/api/uploads/${reservationId}/complete`)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(200)
    expect(completed.body.item).toMatchObject({ mimeType: 'application/octet-stream' })
    const stored = await prisma.fileContent.findFirst({ where: { item: { ownerId: userId } } })
    expect(stored?.mimeType).toBe('application/octet-stream')

    const response = await agent.get(`/api/files/${completed.body.item.id}/content`).expect(200)
    expect(response.headers['content-type']).toMatch(/^application\/octet-stream/)
    expect(response.headers['content-disposition']).toMatch(/^attachment;/)
  })

  it('serializes concurrent upload reservations against the account quota', async () => {
    const { agent } = await signedInAgent(`quota-race-${crypto.randomUUID()}@example.test`)
    const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const reserve = (name: string) =>
      agent
        .post('/api/uploads')
        .set('X-CSRF-Token', csrf)
        .send({
          parentId: null,
          files: [{ name, sizeBytes: 600_000_000, declaredMimeType: null }],
        })

    const responses = await Promise.all([reserve('large-a.bin'), reserve('large-b.bin')])
    const results = responses.map((response) => response.body.results[0])
    expect(results.filter((result) => result.status === 'ready')).toHaveLength(1)
    expect(results.filter((result) => result.error?.code === 'QUOTA_EXCEEDED')).toHaveLength(1)
  })

  it('expires abandoned upload reservations and queues their staging objects for cleanup', async () => {
    const { agent } = await signedInAgent(`expired-upload-${crypto.randomUUID()}@example.test`)
    const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const reserved = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .send({
        parentId: null,
        files: [{ name: 'abandoned.bin', sizeBytes: 1234, declaredMimeType: null }],
      })
      .expect(201)
    const reservationId = reserved.body.results[0].uploadId as string
    const stagingObjectKey = `test-expired/${crypto.randomUUID()}`
    const createdAt = new Date(Date.now() - 60 * 60 * 1000)
    await prisma.uploadReservation.update({
      where: { id: reservationId },
      data: {
        stagingObjectKey,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 30 * 60 * 1000),
      },
    })

    const cleanup = await import('../uploads/service.js')
    await expect(cleanup.cleanupExpiredUploadReservations()).resolves.toMatchObject({
      expiredReservations: 1,
    })
    expect(await prisma.uploadReservation.findUnique({ where: { id: reservationId } })).toMatchObject({
      status: 'EXPIRED',
    })
    expect(await prisma.storageCleanup.findUnique({ where: { objectKey: stagingObjectKey } })).toMatchObject({
      sizeBytes: 1234n,
      availableAt: expect.any(Date),
    })
    await prisma.storageCleanup.delete({ where: { objectKey: stagingObjectKey } })
  })

  it('rejects another account from every active file action', async () => {
    const owner = await signedInAgent(`file-owner-${crypto.randomUUID()}@example.test`)
    const other = await signedInAgent(`file-other-${crypto.randomUUID()}@example.test`)
    const file = await createFile(owner.userId, 'private.txt', 'text/plain', 'test/private')
    const trashedFile = await createFile(
      owner.userId,
      'private-trashed.txt',
      'text/plain',
      'test/private-trashed',
    )
    await prisma.driveItem.update({
      where: { id: trashedFile.id },
      data: { trashedAt: new Date() },
    })
    const csrf = (await other.agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const ownerCsrf = (await owner.agent.get('/api/auth/csrf').expect(200)).body
      .csrfToken as string
    const storageSend = vi.spyOn(
      (await import('../storage/client.js')).objectStorageClient,
      'send',
    )

    await other.agent.get(`/api/items/${file.id}/details`).expect(404)
    await other.agent
      .patch(`/api/items/${file.id}/quick-access`)
      .set('X-CSRF-Token', csrf)
      .send({ isFavorite: true })
      .expect(404)
    await other.agent
      .patch(`/api/items/${file.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'stolen.txt' })
      .expect(404)
    await other.agent
      .post(`/api/items/${file.id}/move`)
      .set('X-CSRF-Token', csrf)
      .send({ parentId: null })
      .expect(404)
    await other.agent
      .post(`/api/items/${file.id}/trash`)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(404)
    await other.agent.get(`/api/files/${file.id}/content`).expect(404)
    await other.agent
      .post(`/api/trash/${trashedFile.id}/restore`)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(404)
    await other.agent
      .delete(`/api/trash/${trashedFile.id}`)
      .set('X-CSRF-Token', csrf)
      .expect(404)
    const reserved = await owner.agent
      .post('/api/uploads')
      .set('X-CSRF-Token', ownerCsrf)
      .send({
        parentId: null,
        files: [{ name: 'reserved.bin', sizeBytes: 10, declaredMimeType: null }],
      })
      .expect(201)
    const reservationId = reserved.body.results[0].uploadId as string
    await other.agent
      .post(`/api/uploads/${reservationId}/complete`)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(404)
    await other.agent
      .delete(`/api/uploads/${reservationId}`)
      .set('X-CSRF-Token', csrf)
      .expect(404)
    expect(await prisma.uploadReservation.findUnique({ where: { id: reservationId } })).toMatchObject({
      userId: owner.userId,
      status: 'ACTIVE',
    })
    expect(await prisma.driveItem.findUnique({ where: { id: trashedFile.id } })).toMatchObject({
      ownerId: owner.userId,
      trashedAt: expect.any(Date),
    })
    expect(storageSend).not.toHaveBeenCalled()
  })
})
