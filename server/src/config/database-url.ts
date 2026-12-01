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
          port: 5434,
        }
      : {
          name: process.env.POSTGRES_DB,
          user: process.env.POSTGRES_USER,
          password: process.env.POSTGRES_PASSWORD,
          port: 5433,
        }

  if (!database.name || !database.user || !database.password) {
    throw new Error(`Missing PostgreSQL environment values for ${target} database`)
  }

  const user = encodeURIComponent(database.user)
  const password = encodeURIComponent(database.password)
  const name = encodeURIComponent(database.name)

  return `postgresql://${user}:${password}@127.0.0.1:${database.port}/${name}?schema=public`
}
