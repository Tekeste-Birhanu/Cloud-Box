# CloudBox

CloudBox is a personal file manager with account sign-in, folders, uploads, search, previews, downloads, Favorites, Recent, and Trash.

## Requirements

- Node.js 20.19+ or 22.12+, npm, and Git
- Docker Desktop with Docker Compose

## Run locally

1. Create `.env` from `.env.example` and set a local PostgreSQL password:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Start PostgreSQL and RustFS from the project root:

   ```powershell
   docker compose up -d db rustfs
   ```

   In the RustFS console at `http://127.0.0.1:9001`, sign in with the credentials in `.env` and create the private bucket named by `OBJECT_STORAGE_BUCKET` (default `cloudbox-dev`).

3. In a server terminal, install dependencies, migrate the database, check storage, and start the API:

   ```powershell
   cd server
   npm ci
   npm run db:migrate
   npm run storage:check
   npm run dev
   ```

4. In another server terminal, start the upload streaming service:

   ```powershell
   cd server
   npm run upload:dev
   ```

5. In another terminal, install client dependencies and start the web app:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

Open the URL printed by Vite. The API listens on port `3000`, the upload service on `3001`, and RustFS on `9000` (console `9001`). Google and Brevo credentials are needed only to try those sign-in and email flows.

## Run the API in Docker

The client and upload streaming service still run on the host. Stop the host API, then start the containerized API from the project root:

```powershell
docker compose up -d --build api
docker compose exec api npm run db:migrate:deploy
```

To add credential-free demo folders, run `npm run db:seed` from `server/`.

## Deployment target

The selected deployment uses Cloudflare Pages for the client and `/api/*` proxy, Cloud Run for the Express API and upload streaming service, Neon Postgres for account and file metadata, and a private Cloudflare R2 bucket for file contents. Production credentials belong in provider secret settings, not in the repository. Deployment and provider-limit verification are still in progress; see [Deployment operations](docs/DEPLOYMENT.md) and [Architecture](docs/ARCHITECTURE.md).

## Run tests

The server test suite uses the isolated `cloudbox_test` database on port `5434`. Its reset command drops and recreates only that database.

```powershell
docker compose --profile test up -d db-test
cd server
npm ci
npm run db:test:reset
npm test
```

## More information

- [Product requirements](docs/PRD.md)
- [Application flow](docs/APP_FLOW.md)
- [Design](docs/DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Tasks and milestones](docs/TASKS.md)
- [Deployment operations](docs/DEPLOYMENT.md)
