import { HeadBucketCommand } from '@aws-sdk/client-s3'
import { objectStorageConfig } from '../config/env.js'
import { objectStorageClient } from '../storage/client.js'

try {
  await objectStorageClient.send(new HeadBucketCommand({ Bucket: objectStorageConfig.bucket }))
  console.log('Configured object-storage bucket is reachable.')
} catch (error) {
  const details =
    error instanceof AggregateError
      ? error.errors
          .map((cause) => {
            if (typeof cause !== 'object' || cause === null) return 'UnknownError'
            const name = 'name' in cause && typeof cause.name === 'string' ? cause.name : 'Error'
            const code = 'code' in cause && typeof cause.code === 'string' ? cause.code : ''
            return code ? `${name} (${code})` : name
          })
          .join(', ')
      : error instanceof Error
        ? error.name
        : 'UnknownError'
  console.error('Could not reach the configured object-storage bucket.', details)
  process.exitCode = 1
} finally {
  objectStorageClient.destroy()
}
