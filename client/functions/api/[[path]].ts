interface PagesContext {
  request: Request
  env: { CLOUD_RUN_API_ORIGIN?: string; CLOUD_RUN_ORIGIN_SECRET?: string }
}

const hopByHopHeaders = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]

export async function onRequest({ request, env }: PagesContext): Promise<Response> {
  if (!env.CLOUD_RUN_API_ORIGIN || !env.CLOUD_RUN_ORIGIN_SECRET) {
    return Response.json(
      { error: { code: 'API_UNAVAILABLE', message: 'The API is not configured.' } },
      { status: 503 },
    )
  }

  let upstream: URL
  try {
    upstream = new URL(env.CLOUD_RUN_API_ORIGIN)
  } catch {
    return Response.json(
      { error: { code: 'API_UNAVAILABLE', message: 'The API is not configured.' } },
      { status: 503 },
    )
  }
  if (
    (upstream.protocol !== 'https:' && upstream.hostname !== 'localhost') ||
    upstream.pathname !== '/' ||
    upstream.search ||
    upstream.username ||
    upstream.password
  ) {
    return Response.json(
      { error: { code: 'API_UNAVAILABLE', message: 'The API is not configured.' } },
      { status: 503 },
    )
  }

  const incoming = new URL(request.url)
  upstream.pathname = `${upstream.pathname.replace(/\/$/u, '')}${incoming.pathname}`
  upstream.search = incoming.search
  const headers = new Headers(request.headers)
  for (const header of hopByHopHeaders) headers.delete(header)
  headers.delete('host')
  headers.delete('x-cloudbox-origin-secret')
  const connectingIp = request.headers.get('cf-connecting-ip')
  headers.delete('x-forwarded-for')
  headers.delete('x-forwarded-host')
  headers.delete('x-forwarded-proto')
  if (connectingIp) headers.set('x-forwarded-for', connectingIp)
  headers.set('x-forwarded-host', incoming.host)
  headers.set('x-forwarded-proto', incoming.protocol.replace(':', ''))
  headers.set('x-cloudbox-origin-secret', env.CLOUD_RUN_ORIGIN_SECRET)
  headers.delete('cf-ray')
  headers.set('cache-control', 'no-store')

  try {
    const response = await fetch(upstream, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    })
    const responseHeaders = new Headers(response.headers)
    for (const header of hopByHopHeaders) responseHeaders.delete(header)
    responseHeaders.set('cache-control', 'no-store')
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    })
  } catch {
    return Response.json(
      {
        error: {
          code: 'API_UNAVAILABLE',
          message: 'CloudBox could not reach the API. Please try again.',
        },
      },
      { status: 503 },
    )
  }
}
