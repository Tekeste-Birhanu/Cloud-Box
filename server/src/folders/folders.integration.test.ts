import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

let app: Express
let prisma: (typeof import('../config/database.js'))['prisma']
const agents: Awaited<ReturnType<typeof request.agent>>[] = []
const createdUserIds: string[] = []

async function signedInAgent(email: string) {
  const agent = request.agent(app)
  agents.push(agent)
  const csrfResponse = await agent.get('/api/auth/csrf').expect(200)
  const csrfToken = csrfResponse.body.csrfToken as string
  const account = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password: 'correct-horse-battery' })
    .expect(201)
  createdUserIds.push(account.body.user.id as string)
  return { agent, csrfToken, accountId: account.body.user.id as string }
}

describe('folder API', () => {
  beforeAll(async () => {
    const server = await import('../app.js')
    const database = await import('../config/database.js')
    app = server.app
    prisma = database.prisma
  })

  afterAll(async () => {
    for (const userId of createdUserIds)
      await prisma.$executeRaw`DELETE FROM "session" WHERE sess->>'accountId' = ${userId}`
    if (createdUserIds.length)
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    await prisma.$disconnect()
  })

  it('creates and lists a child folder under an owned parent', async () => {
    const { agent, accountId } = await signedInAgent(`owner-${crypto.randomUUID()}@example.test`)
    const root = await agent.get('/api/items').expect(200)
    const starterFolder = root.body.items.find(
      (item: { name: string }) => item.name === 'My Folder',
    )
    expect(starterFolder).toBeTruthy()

    const csrf = await agent.get('/api/auth/csrf').expect(200)
    const created = await agent
      .post('/api/folders')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: 'Projects', parentId: starterFolder.id })
      .expect(201)
    expect(created.body.folder).toMatchObject({ name: 'Projects', parentId: starterFolder.id })

    const nested = await agent.get(`/api/items?parentId=${created.body.folder.id}`).expect(200)
    expect(nested.body.items).toEqual([])
    const folders = await agent.get('/api/folders').expect(200)
    expect(
      folders.body.folders.some((folder: { id: string }) => folder.id === created.body.folder.id),
    ).toBe(true)
    expect(accountId).toBeTruthy()
  })

  it('rejects invalid names and active sibling conflicts', async () => {
    const { agent } = await signedInAgent(`names-${crypto.randomUUID()}@example.test`)
    const root = await agent.get('/api/items').expect(200)
    const starterId = root.body.items.find((item: { name: string }) => item.name === 'My Folder').id
    const csrf = await agent.get('/api/auth/csrf').expect(200)

    await agent
      .post('/api/folders')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: '   ', parentId: starterId })
      .expect(400)
    await agent
      .post('/api/folders')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: 'Invalid parent', parentId: 'not-a-uuid' })
      .expect(400)
    await agent
      .post('/api/folders')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: 'Work', parentId: starterId })
      .expect(201)
    await agent
      .post('/api/folders')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: 'work', parentId: starterId })
      .expect(409)

    const duplicates = await Promise.all([
      agent
        .post('/api/folders')
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ name: 'Race safe', parentId: starterId }),
      agent
        .post('/api/folders')
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ name: 'Race safe', parentId: starterId }),
    ])
    expect(duplicates.map((response) => response.status).sort()).toEqual([201, 409])
    const children = await agent.get(`/api/items?parentId=${starterId}`).expect(200)
    expect(
      children.body.items.filter((item: { name: string }) => item.name === 'Race safe'),
    ).toHaveLength(1)
  })

  it('requires CSRF and cannot use a different account’s folder ID', async () => {
    const owner = await signedInAgent(`parent-${crypto.randomUUID()}@example.test`)
    const other = await signedInAgent(`other-${crypto.randomUUID()}@example.test`)
    const root = await owner.agent.get('/api/items').expect(200)
    const starterId = root.body.items.find((item: { name: string }) => item.name === 'My Folder').id
    const otherCsrf = await other.agent.get('/api/auth/csrf').expect(200)

    await other.agent
      .post('/api/folders')
      .send({ name: 'Private', parentId: starterId })
      .expect(403)
    await other.agent
      .post('/api/folders')
      .set('X-CSRF-Token', otherCsrf.body.csrfToken)
      .send({ name: 'Private', parentId: starterId })
      .expect(404)
  })

  it('renames folders, rejects cycles, and moves a subtree without changing its children', async () => {
    const { agent } = await signedInAgent(`move-${crypto.randomUUID()}@example.test`)
    const root = await agent.get('/api/items').expect(200)
    const starterId = root.body.items.find((item: { name: string }) => item.name === 'My Folder').id
    const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    const parent = (
      await agent
        .post('/api/folders')
        .set('X-CSRF-Token', csrf)
        .send({ name: 'Parent', parentId: starterId })
        .expect(201)
    ).body.folder
    const child = (
      await agent
        .post('/api/folders')
        .set('X-CSRF-Token', csrf)
        .send({ name: 'Child', parentId: parent.id })
        .expect(201)
    ).body.folder
    const destination = (
      await agent
        .post('/api/folders')
        .set('X-CSRF-Token', csrf)
        .send({ name: 'Destination', parentId: starterId })
        .expect(201)
    ).body.folder

    await agent
      .patch(`/api/items/${parent.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Renamed parent' })
      .expect(200)
    await agent
      .patch(`/api/items/${parent.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Destination' })
      .expect(409)

    await agent
      .post(`/api/items/${parent.id}/move`)
      .set('X-CSRF-Token', csrf)
      .send({ parentId: parent.id })
      .expect(400)
    await agent
      .post(`/api/items/${parent.id}/move`)
      .set('X-CSRF-Token', csrf)
      .send({ parentId: child.id })
      .expect(400)
    await agent
      .post(`/api/items/${parent.id}/move`)
      .set('X-CSRF-Token', csrf)
      .send({ parentId: destination.id })
      .expect(200)

    const moved = await agent.get(`/api/items?parentId=${destination.id}`).expect(200)
    expect(moved.body.items[0]).toMatchObject({
      id: parent.id,
      name: 'Renamed parent',
      parentId: destination.id,
    })
    const children = await agent.get(`/api/items?parentId=${parent.id}`).expect(200)
    expect(children.body.items[0]).toMatchObject({
      id: child.id,
      name: 'Child',
      parentId: parent.id,
    })
    expect(csrf).toBeTruthy()
  })

  it('commits permanent Trash deletion with a durable storage cleanup job', async () => {
    const { agent, accountId } = await signedInAgent(`cleanup-${crypto.randomUUID()}@example.test`)
    const item = await prisma.driveItem.create({
      data: {
        ownerId: accountId,
        name: 'queued-delete.bin',
        nameKey: 'queued-delete.bin',
        kind: 'FILE',
        content: {
          create: {
            mimeType: 'application/octet-stream',
            objectKey: `files/${accountId}/queued-delete.bin`,
            sizeBytes: 512n,
          },
        },
      },
    })
    const csrfToken = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken as string
    await agent.post(`/api/items/${item.id}/trash`).set('X-CSRF-Token', csrfToken).expect(200)
    const deletion = await agent
      .delete(`/api/trash/${item.id}`)
      .set('X-CSRF-Token', csrfToken)
      .expect(200)

    expect(deletion.body).toMatchObject({ itemId: item.id, deletedItems: 1, freedBytes: '512' })
    expect(await prisma.driveItem.findUnique({ where: { id: item.id } })).toBeNull()
    expect(
      await prisma.storageCleanup.findUnique({ where: { objectKey: `files/${accountId}/queued-delete.bin` } }),
    ).toMatchObject({ sizeBytes: 512n })
  })
})
