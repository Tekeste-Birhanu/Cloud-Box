export type DatabaseTarget = 'development' | 'test'

export function getDatabaseUrl(target: DatabaseTarget): string {
  if (target === 'development' && process.env.DATABASE_URL) {
    return process.env.DATABASE_URL
  }

  const database =
    target === 'test'
      ? {
          name: process.env.POSTGRES_TEST_DB ?? 'cloudbox_test',
          user: process.env.POSTGRES_TEST_USER ?? 'cloudbox_test',
          password: process.env.POSTGRES_TEST_PASSWORD ?? 'cloudbox_test_local_only',
          host: process.env.POSTGRES_TEST_HOST ?? '127.0.0.1',
          port: process.env.POSTGRES_TEST_PORT ?? '5434',
        }
      : {
          name: process.env.POSTGRES_DB,
          user: process.env.POSTGRES_USER,
          password: process.env.POSTGRES_PASSWORD,
          host: process.env.POSTGRES_HOST ?? '127.0.0.1',
          port: process.env.POSTGRES_PORT ?? '5433',
        }

  if (!database.name || !database.user || !database.password) {
    throw new Error(`Missing PostgreSQL environment values for ${target} database`)
  }

  const user = encodeURIComponent(database.user)
  const password = encodeURIComponent(database.password)
  const name = encodeURIComponent(database.name)

  return `postgresql://${user}:${password}@${database.host}:${database.port}/${name}?schema=public`
}
