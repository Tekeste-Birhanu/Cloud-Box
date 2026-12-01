# CloudBox

CloudBox is a personal cloud storage web app for uploading, organizing, and accessing files. It aims to give people a simple way to keep personal files online and find them when needed.

This portfolio project is under development to demonstrate full-stack application design and implementation.

## Features

These are planned MVP capabilities; they are not all implemented yet.

- Register, sign in, recover or change a password, and manage an account.
- Upload, download, search, preview, and organize files in folders.
- Use favorites, Recent, Trash, restore, and storage-usage views.

## Documentation

- [Product requirements](docs/PRD.md)
- [Application flows](docs/APP_FLOW.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Design and UX](docs/DESIGN.md)
- [Data schema](docs/SCHEMA.md)
- [API specification](docs/API.md)
- [Implementation tasks](docs/TASKS.md)
- [AI agent instructions](AGENTS.md)

## Tech stack

- **Frontend:** React, TypeScript, React Router, Vite, and Tailwind CSS.
- **Backend:** Node.js, Express, and TypeScript.
- **Database / storage:** PostgreSQL with Prisma stores accounts and file metadata; the initial schema and migration are in place. Private object storage for file contents remains planned.
- **External services:** Google OAuth and Brevo transactional email are planned integrations.

Detailed technology decisions and provisional provider assignments are in [Architecture](docs/ARCHITECTURE.md).

## Requirements

- Node.js 20.19+ or 22.12+ and npm.
- Git.
- Docker Desktop with the WSL 2 backend on Windows, for the local PostgreSQL service.

## Environment configuration

Copy `.env.example` to `.env` in the project root and set a local PostgreSQL password. The `.env` file is ignored by Git; never commit real credentials.

| Variable | Purpose | Required |
|---|---|---|
| `POSTGRES_DB` | Local PostgreSQL database name | Yes |
| `POSTGRES_USER` | Local PostgreSQL user | Yes |
| `POSTGRES_PASSWORD` | Local PostgreSQL password | Yes |
| `POSTGRES_TEST_DB` | Isolated test database name (`cloudbox_test`) | Optional; defaults shown |
| `POSTGRES_TEST_USER` | Local test database user | Optional; defaults shown |
| `POSTGRES_TEST_PASSWORD` | Local-only test database password | Optional; defaults to a loopback-only development value |

## Setup

From the project root:

1. Copy `.env.example` to `.env` and set a local password.
2. Start PostgreSQL:

   ```powershell
   docker compose up -d db
   ```

3. Install and start the API in a terminal:

   ```powershell
   cd server
   npm ci
   npm run dev
   ```

4. Install and start the client in another terminal:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

Open the local URL printed by Vite. The API health endpoint is `http://localhost:3000/health`.

After PostgreSQL is running, create or update the local database schema from `server/`:

```powershell
npm run db:migrate
```

Prisma reads `DATABASE_URL` when provided. For local development, it derives the connection URL from the `POSTGRES_*` values in the root `.env` file and uses the local database port `5433`.

To create the local-only demo folders, start the development database and run `npm run db:seed` from `server/`. This adds `demo@cloudbox.local`, its My Folder, and Work/Personal subfolders. The demo account has no sign-in credentials. Seeding refuses non-local databases, databases without a `_dev` suffix, and `NODE_ENV=production`.

The isolated test database runs in a separate container, uses a separate named volume, and listens on `127.0.0.1:5434`. It has separate credentials and local-only defaults; set the `POSTGRES_TEST_*` variables in `.env` to override them:

```powershell
docker compose --profile test up -d db-test
```

To reset only the test database, run `npm run db:test:reset` from `server/`. It reapplies all committed migrations and skips seed data. It refuses to run unless the target is the local `cloudbox_test` database on port `5434`. This reset drops and recreates the test schema; it does not affect the development database or its volume.

To stop the client and API, press Ctrl+C in their terminals. To stop PostgreSQL while keeping its data, run `docker compose down` from the project root.

## Common commands

Run npm commands from the indicated package directory.

| Task | Command |
|---|---|
| Start local database (project root) | `docker compose up -d db` |
| Install client dependencies (`client/`) | `npm ci` |
| Install API dependencies (`server/`) | `npm ci` |
| Run client locally (`client/`) | `npm run dev` |
| Run API locally (`server/`) | `npm run dev` |
| Lint (`client/` or `server/`) | `npm run lint` |
| Type-check API (`server/`) | `npm run typecheck` |
| Type-check and build client (`client/`; build includes TypeScript checks) | `npm run build` |
| Build API (`server/`) | `npm run build` |
| Generate Prisma Client (`server/`) | `npm run db:generate` |
| Apply a local development migration (`server/`) | `npm run db:migrate` |
| Apply committed migrations in deployment (`server/`) | `npm run db:migrate:deploy` |
| Seed local demo folders (`server/`) | `npm run db:seed` |
| Start isolated test database (project root) | `docker compose --profile test up -d db-test` |
| Reset test schema and apply migrations (`server/`) | `npm run db:test:reset` |
| Stop local database (project root) | `docker compose down` |

## Testing

Automated tests are not configured yet. Vitest and Supertest are planned in `docs/ARCHITECTURE.md`, but are not installed. The current API `test` script is a placeholder that exits with an error; it is not a passing test command.

## Deployment

Deployment has not been completed. The portfolio demo is planned as a private deployment limited to the owner and invited reviewers through an access gate. Cloudflare Pages, Google Cloud Run, Neon PostgreSQL, and Cloudflare R2 are provisional provider choices; validate capacity and backup/recovery arrangements before deployment. See [Architecture](docs/ARCHITECTURE.md) and [Implementation tasks](docs/TASKS.md) for current decisions and deployment work.

## Development workflow

Follow [AGENTS.md](AGENTS.md) for coding-agent rules. Use [Implementation tasks](docs/TASKS.md) to select and track work, consult the relevant specifications, and verify changes before marking tasks complete.

## Known limitations

- CloudBox is a portfolio learning project, not a production service or public release.
- The client and API are starter scaffolds; account, file-management, and storage features remain planned work.
- Account and file-management behavior, Google OAuth, transactional email, object storage, and deployment still require implementation and configuration. The initial Prisma schema and migration are in place; later schema changes still require migrations.
