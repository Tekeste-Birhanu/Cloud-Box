import { S3Client } from '@aws-sdk/client-s3'
import { objectStorageConfig } from '../config/env.js'

export const objectStorageClient = new S3Client({
  endpoint: objectStorageConfig.endpoint,
  region: objectStorageConfig.region,
  forcePathStyle: true,
  credentials: {
    accessKeyId: objectStorageConfig.accessKeyId,
    secretAccessKey: objectStorageConfig.secretAccessKey,
  },
})
