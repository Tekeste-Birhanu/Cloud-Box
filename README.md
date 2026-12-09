# CloudBox

CloudBox is an in-development personal cloud storage app. M2 covers authentication, account recovery, settings, and folders. File uploads and storage are not implemented yet.

## Requirements

- Node.js 20.19+ or 22.12+, npm, and Git
- Docker Desktop with WSL 2 on Windows

## Setup

1. Copy `.env.example` to `.env` and set a local PostgreSQL password. Keep real credentials in `.env`; it is ignored by Git.
2. Start PostgreSQL from the project root:

   ```powershell
   docker compose up -d db
   ```

3. Install dependencies, apply migrations, and start the API:

   ```powershell
   cd server
   npm ci
   npm run db:migrate
   npm run dev
   ```

4. In another terminal, start the client:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

Open the URL Vite prints. The API uses port `3000` by default. If you change it, set `PORT` for the API and `VITE_API_PROXY_TARGET` to the same port for the client. Google and Brevo credentials are needed only to test those provider flows.

To add local demo folders, run `npm run db:seed` from `server/`. The demo account has no sign-in credentials.

## Tests

Start the isolated test database and run the suite from `server/`:

```powershell
docker compose --profile test up -d db-test
cd server
npm run db:test:reset
npm run test
```

The reset command is restricted to local `cloudbox_test` on port `5434`.

## Docs

- [Requirements](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Tasks](docs/TASKS.md)
