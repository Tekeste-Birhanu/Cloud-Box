import { describe, expect, it } from 'vitest'
import { selectStaleMultipartUploads } from './cleanup.js'

describe('selectStaleMultipartUploads', () => {
  it('selects only old multipart uploads in the private staging prefix', () => {
    const olderThan = new Date('2026-12-12T12:00:00.000Z')
    const stale = {
      Key: 'staging/account/upload/object',
      UploadId: 'stale-upload',
      Initiated: new Date('2026-12-12T08:00:00.000Z'),
    }
    const recent = {
      Key: 'staging/account/upload/recent',
      UploadId: 'recent-upload',
      Initiated: new Date('2026-12-12T12:00:01.000Z'),
    }
    const outsideStaging = {
      Key: 'files/account/object',
      UploadId: 'other-upload',
      Initiated: new Date('2026-12-12T08:00:00.000Z'),
    }

    expect(selectStaleMultipartUploads([stale, recent, outsideStaging], olderThan)).toEqual([stale])
  })
})
