import { createServer as createHttpServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer as createHttp2Server } from 'node:http2'
import type { Http2ServerRequest, Http2ServerResponse } from 'node:http2'
import { createStreamingUploadHandler } from './streaming-server.js'

const uploadHandler = createStreamingUploadHandler()
const isProduction = process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT ?? process.env.UPLOAD_PORT ?? (isProduction ? 8080 : 3001))
const host = isProduction ? '0.0.0.0' : '127.0.0.1'

if (isProduction) {
  const server = createHttp2Server((request: Http2ServerRequest, response: Http2ServerResponse) =>
    uploadHandler(request, response),
  )
  server.listen(port, host, () => {
    console.log(`CloudBox upload service listening on ${host}:${port} (h2c)`)
  })
} else {
  const server = createHttpServer((request: IncomingMessage, response: ServerResponse) =>
    uploadHandler(request, response),
  )
  server.timeout = 0
  server.requestTimeout = 0
  server.listen(port, host, () => {
    console.log(`CloudBox upload service listening on ${host}:${port} (HTTP)`)
  })
}
