# Architecture

## 1. Overview
- **Application:** CloudBox, a responsive web app for managing personal files.
- **Architecture style:** Client-server, with a modular monolith backend organized into feature modules and simple layers. The React client communicates with one Express REST API, which accesses PostgreSQL through Prisma.
- **Deployment target:** Cloudflare Pages serves the client and proxies `/api/*` to Cloud Run. Cloud Run hosts the Express API and upload streaming service; Neon provides managed PostgreSQL; Cloudflare R2 stores private file bytes. Cloudflare Access gates the Pages host, and a shared secret restricts the API origin to the Pages Function. The portfolio demo must be private and limited to the owner and invited reviewers through the access gate. Provider capacity, large-upload behavior, credentials, and recovery setup still need deployment verification.
- **Key constraints:** Portfolio learning project; prefer free tools and services. PostgreSQL stores accounts and file metadata; private object storage stores file bytes. RustFS is the current local object-storage service. The project-wide cap is provisionally 8,000,000,000 bytes for stored file contents, including Trash and active reservations.

Keep this section concise. Do not repeat the product requirements from `PRD.md`.

## 2. Technology stack
| Area | Choice | Notes (only when useful) |
|---|---|---|
| Frontend | React, TypeScript, React Router, Vite, Tailwind CSS | TypeScript is selected for frontend and backend. |
| Backend | Node.js, Express, TypeScript, REST API | Keep API responsibilities understandable and documented. |
| Database / storage | Neon Postgres with Prisma plus Cloudflare R2 private object storage | Local development uses PostgreSQL and RustFS in Docker Compose. Keep R2 public access disabled; the server uses its S3-compatible API. |
| Authentication | Implemented by the Express backend with PostgreSQL-backed server-side sessions | The browser carries a protected session cookie; use established libraries for password hashing, Google OAuth, and session storage. Do not implement cryptographic primitives or the OAuth protocol from scratch. |
| Hosting / deployment | Cloudflare Pages for the client and `/api/*` proxy; Cloud Run for the API and upload streaming service | The API and upload streaming process are separate Node.js services. The Pages Function uses `CLOUD_RUN_API_ORIGIN`; the upload origin is configured separately. |
| Testing | Vitest and Supertest | Vitest runs unit and integration tests; Supertest sends HTTP requests to the Express API in tests. No Playwright or automated browser end-to-end testing is planned. |
| Design tooling | Figma or another suitable design tool | Create and prototype the UI, then translate the reviewed design into client code; the design tool is not part of the deployed app. |
| Transactional email | Brevo | Send password-reset and account-deletion OTP emails through its API. |

Document the technologies actually used or deliberately chosen. Do not treat placeholders as decisions, and do not record every routine dependency. Confirm choices that materially affect implementation before relying on them.

## 3. System boundaries
The diagram shows the selected deployment topology alongside the local services.

```text
+-----------------------+        +-------------------------+
| React + TypeScript    | /api/* | Express + TypeScript    |
| Pages / Vite app      |------->| Cloud Run API service   |
+-----------------------+        +-------------------------+
          | upload URL                     | Prisma / S3 API
          v                                v
+-----------------------+        +-------------------------+
| Cloud Run upload      |------->| Neon Postgres | R2       |
| streaming service     |        | (metadata)    | (bytes)  |
+-----------------------+        +-------------------------+
```

In local development, the browser sends API requests to Express and uploads file bytes to the separate upload streaming process; both connect to PostgreSQL and RustFS using `.env`. In deployment, the Pages Function proxies `/api/*` to the Cloud Run API and injects a secret that the API requires on user-facing routes. Cloudflare Access gates the Pages host. The client uploads bytes to the separately deployed Cloud Run upload service using the URL returned by the API. The production upload service uses h2c, and its Cloud Run service must enable end-to-end HTTP/2; Cloud Run's 32 MiB request limit applies to HTTP/1 requests. Both Cloud Run services use Neon and R2. Express handles authentication, ownership, and product rules; the upload service validates one-use tokens, counts streamed bytes, and writes to private R2 storage. Google OAuth and Brevo are external services called by the Express API.
## 4. Modules and responsibilities
| Module / area | Responsibility | Important dependencies or boundaries |
|---|---|---|
| Auth | Registration, sign-in, password flows, sessions, and account deletion | Enforces authentication and account ownership rules. |
| Files | Upload, download, preview/playback, rename, and move files | Uses services for file rules and Prisma for persistence. |
| Folders | Create, navigate, rename, move, and delete folders | Enforces folder hierarchy and name uniqueness. |
| Trash | Restore and permanently delete trashed items | Applies the 30-day retention and restore rules. |
| Storage | Account usage and project-wide quota checks | Coordinates quota decisions with file persistence. |
| Backend layers | Routes map HTTP requests; controllers translate HTTP input/output; services apply business rules; Prisma data access reads and writes PostgreSQL. | Keep responsibilities understandable; avoid adding a repository abstraction unless repeated data-access needs justify it. |

Document meaningful boundaries, not every file or function. Do not create modules or abstractions just to complete this table. For an established repository, follow its structure unless there is a clear reason to change it.

## 5. Repository structure (when needed)
Current checked-in structure:

```text
cloudbox/
├── client/
│   ├── public/       # cloudbox-icon.svg
│   ├── functions/api/ # fixed-origin Pages Function proxy for /api/*
│   ├── src/          # auth, account settings, drive, upload, preview, and shared UI
│   ├── eslint.config.mjs
│   ├── index.html
│   ├── package.json
│   ├── TypeScript configuration files
│   └── vite.config.ts
├── docs/             # API, app flow, architecture, design, PRD, schema, and tasks
├── server/
│   ├── prisma/        # schema.prisma and versioned migrations
│   ├── prisma.config.ts
│   ├── src/           # auth, accounts, files, folders, maintenance, storage, uploads, and tests
│   ├── Dockerfile     # local API image used by Compose
│   ├── .dockerignore
│   ├── eslint.config.mjs
│   ├── package.json
│   └── TypeScript configuration
├── .env.example
├── .gitignore
├── AGENTS.md
├── compose.yaml
└── README.md
```

The current application includes database-backed authentication and account settings, file and folder management, uploads, private file delivery, previews, Favorites, Recent, and Trash recovery. Docker Compose provides local PostgreSQL and RustFS services and an optional API container. The default README workflow runs the API, upload streaming service, and client on the host. Provider credentials and deployment settings remain environment configuration; deployment setup and provider-limit checks are still in progress. Keep this tree and summary aligned with the checked-in files.

## 6. Key technical decisions
Record only decisions that materially affect implementation, maintainability, security, or deployment. Minor library choices do not need formal records.

- **ADR-01 — Store file contents in private object storage:** PostgreSQL stores account and file metadata; a private object-storage bucket stores file bytes. RustFS is used locally; Cloudflare R2 is selected for deployment through its S3-compatible API. Express authorizes uploads through one-use tokens for a separate streaming process, which meters bytes and writes bounded chunks to private staging objects. The browser receives no bucket credentials or public object URLs. Deletion must remove both PostgreSQL records and objects.
- **Local Docker workflow:** Compose defines PostgreSQL (`db`), an isolated test PostgreSQL service (`db-test`, under the `test` profile), private RustFS object storage (`rustfs`), and an optional API container (`api`). The API container connects to `db` and `rustfs` on the Compose network; the host-run API uses the localhost ports documented in `.env.example`. The upload streaming service and Vite client remain host-run in the documented setup. PostgreSQL and RustFS data persist in separate named volumes; ordinary `docker compose down` preserves them, while `docker compose down -v` deletes them.
- **Local object-storage workflow:** Use the RustFS S3-compatible service in `compose.yaml` for local development. The API and upload process connect through `OBJECT_STORAGE_ENDPOINT`; create the private bucket named by `OBJECT_STORAGE_BUCKET` in the RustFS console before running `npm run storage:check`. The S3 endpoint and console are bound to localhost, and object data persists in the `cloudbox_rustfs_data` Docker volume. Production uses a private R2 bucket through the same S3-compatible configuration.
- **ADR-02 — Handle authentication in the backend:** CloudBox’s Express backend will own registration, sign-in, password reset/change, Google OAuth integration, and account deletion flows, using established libraries for security-sensitive operations. This supports the backend learning goal while avoiding custom cryptography and protocol code.
- **ADR-03 — Use server-side sessions:** Express stores session state in PostgreSQL and sends the browser a protected cookie containing the session identifier. Allow multiple active sessions per account: signing out invalidates only the current device's session, while account deletion invalidates all sessions. Use `express-session` with `connect-pg-simple` as the PostgreSQL session store. Sessions use a rolling 14-day expiry and expiry pruning. Production requires a stable `SESSION_SECRET` of at least 32 bytes and sets secure, HTTP-only, same-site cookies. Local development can omit the secret; a random per-process fallback invalidates sessions when the API restarts.
- **ADR-12 — Select deployment providers:** Use Cloudflare Pages for the client and `/api/*` proxy, Cloud Run for the Express API and upload streaming service, Neon Postgres for metadata and sessions, and Cloudflare R2 for private file bytes. Keep the local PostgreSQL and RustFS workflow unchanged. Configure provider credentials outside source control. The production upload service uses h2c and requires Cloud Run end-to-end HTTP/2. The Pages Function sends a secret origin header to the API; Cloudflare Access gates the Pages host, while Cloud Run rejects direct user-facing API calls without that secret. Validate provider quotas and costs, the Pages API origin, the upload service origin, private bucket access, the access gate, and backup/recovery before deployment is considered ready.
- **ADR-09 — Use PostgreSQL-backed rate limits:** Use `express-rate-limit` with a focused PostgreSQL store so counters are shared across API instances. The store uses atomic upserts in the `RateLimitCounter` table and separate scopes per limiter. Apply endpoint-specific limits to authentication and OTP operations. Store derived keys rather than raw email addresses; exact thresholds and failure-count behavior are specified in `API.md`. Rate-limit schema changes use ordinary forward Prisma migrations; request handling does not launch migrations.
- **ADR-10 — Keep the deployed portfolio demo private:** Restrict the deployed application to the owner and invited reviewers through a provider access gate, while keeping application authentication and authorization enabled. Local development retains ordinary registration for test accounts. Do not permit unrestricted public access or announce the deployment as a public release.
- **ADR-11 — Protect writes against repeated actions:** Client in-flight guards prevent accidental duplicate submissions, but database constraints, conditional state transitions, and transactions enforce correctness. Multi-record operations commit or roll back together; concurrent one-time-code replacement is serialized on the owning account row.
- **ADR-04 — Hash passwords with Argon2id:** Store password hashes rather than plaintext passwords. Use `hash-wasm`'s WebAssembly Argon2id v1.3 implementation with 64 MiB memory, three iterations, four lanes, a random 16-byte salt, and a 32-byte output. Store standard PHC encoded strings and verify existing hashes from the former native `argon2` implementation. This avoids requiring an allowed native Node binary on Windows while keeping one encoded-hash format across environments.
- **ADR-05 — Use Brevo for transactional email:** Send password-reset and account-deletion OTP emails through its API. Provider errors do not count as successful delivery.
- **ADR-06 — Use a modular monolith with simple backend layers:** Keep one Express application and group backend code by product feature. Within a feature, requests pass through route, controller, and service code, with Prisma responsible for PostgreSQL access. This makes backend responsibilities visible for learning without introducing distributed services or unnecessary abstractions.
- **ADR-07 — Revalidate cached private files:** Allow browsers to store private file responses, but require them to check with the server before reuse. Use `Cache-Control: private, no-cache` and entity tags (ETags) so unchanged files can be reused without sending the full file again. The server still checks the signed-in user’s access when handling revalidation requests.

Use stable decision IDs when other documents or tasks need to refer to a decision. Do not repeat limitations or trade-offs in a separate list if they are already clear here.

## 7. Data and integration flow
Describe how important operations move through the system, including where authentication, authorization, validation, business logic, persistence, and error handling occur where relevant. Focus on flows that clarify system responsibilities; do not document every request.

### File upload
1. The React client sends the selected files' names, declared types, proposed sizes, and destination (`null` for My Files root or a folder ID) with its session cookie and CSRF header to the Express API. The request contract is defined in `API.md`.
2. Express identifies the signed-in account from its server-side session. Requests without a valid session are rejected.
3. The server verifies any selected destination folder belongs to the account and checks each file name against items already in that destination, including the My Files root. For a name conflict, the user can choose to replace the existing file or keep both using a numbered name. The PRD sets no separate per-file size limit; the account quota bounds each file.
4. The server reserves account and project quota in PostgreSQL for up to two hours and issues a short-lived, one-use token scoped to the reservation, account, byte ceiling, and unique staging key. The 8,000,000,000-byte project cap includes stored content and active reservations. The browser sends the bytes using `PUT` to the upload URL returned by the API, with the one-use token in an `Authorization: Bearer` header. The streaming process atomically claims the token and counts actual bytes. It writes to private object-storage staging data, using a single-object write for zero-byte and small files and multipart staging for larger files. If the request exceeds the limit, disconnects, or fails, it aborts staging without completing an object. It completes staging only when the exact reserved size has arrived.
5. The client asks Express to complete each upload through `/api`. Express verifies the reservation and staged object, commits metadata referencing that same unique object key, and releases the reservation. No second object copy is made, avoiding transient storage duplication. On failure, cancellation, or expiry, it releases the reservation and queues known staged data for idempotent deletion. Cancellation is an atomic reservation-state transition; an active stream checks the state between chunks and aborts. The hourly worker also enumerates `staging/` multipart uploads and aborts those older than three hours. Since the database and object storage do not share one transaction, permanent deletion and account deletion write object keys to a durable cleanup outbox in the same transaction that removes metadata; the worker retries until the objects are deleted.
6. Express returns a result for each file to React. The client displays successful files and identifies failures so the user can retry them with a fresh token and staging key.

The upload token is a bearer credential: it expires quickly, can be atomically claimed once, and cannot be replayed to overwrite staged or committed content. Active staging data is bounded by and covered by its quota reservation. The hourly cleanup job removes expired reservations, drains queued object deletions, and aborts multipart uploads older than the three-hour grace period.
### File preview and download
1. When a user opens or downloads a file, the React client requests `GET /api/files/{fileId}/content` from the Express API with the browser session cookie.
2. Express identifies the signed-in account and verifies that the requested file belongs to it. Requests without a valid session or access to that file are rejected.
3. Private file responses use `Cache-Control: private, no-cache` and ETags. For a cached file, the browser can ask whether it has changed; after checking authorization, the server can confirm the cached copy is current without loading or sending the contents again.
4. If the file is new or has changed, Express retrieves its object from private storage using the key in PostgreSQL. It serves only the verified image, PDF, audio, and video MIME allowlist inline; all other content is forced to download as `application/octet-stream`. It supports single byte ranges for media seeking and returns `X-Content-Type-Options: nosniff`.
5. Express returns the file or an error response. React displays, plays, downloads the file, or shows an error to the user.

### Email and password sign-in
1. The React client sends the email and password to `POST /api/auth/login` over HTTPS, following the contract in `API.md`.
2. Express looks up the account by email and verifies the submitted password against its stored password hash. Invalid credentials are rejected.
3. When credentials are valid, Express creates a server-side session in PostgreSQL and sends the browser a protected cookie containing the session ID.
4. React loads the signed-in experience after success. If sign-in fails, it displays an error and remains on the sign-in screen.

### Google sign-in
1. The React client sends the user to Google to authenticate and approve sharing basic account information with CloudBox.
2. After approval, Google redirects the browser to the configured API callback origin. Express exchanges the temporary authorization code with Google and receives verified account information; CloudBox never receives the user's Google password. The production callback origin remains a deployment setting.
3. Express checks whether the Google identity is linked to an existing CloudBox account. If it is, sign in to that account. If not, create a CloudBox account unless the verified email already belongs to an email-and-password account. In that case, direct the user to sign in to the existing account and link Google from Account Settings; do not merge accounts based on email.
4. Once the account is identified, Express creates the same server-side PostgreSQL session and protected browser cookie used by email-and-password sign-in.
5. React loads the signed-in experience on success. If the user cancels, Google rejects the request, or account linking is required, CloudBox shows an appropriate message and keeps the user signed out.

### Sign-out
1. The React client asks Express to end the current session.
2. Express invalidates the session in PostgreSQL and clears the browser's session cookie. The invalidated session ID can no longer authenticate requests.
3. On success, React clears signed-in state and shows the sign-in screen. If the request fails, the client shows an error instead of claiming sign-out succeeded.

### Link Google from Account Settings
1. A signed-in user starts the link flow from Account Settings; no current password re-entry is required.
2. Express creates a one-time OAuth state bound server-side to the current session, account, and link purpose, then returns a Google authorization URL.
3. After Google authorization, the callback consumes the state, verifies the Google subject, and attaches that subject only to the account recorded in the state. The callback requires the initiating session to remain valid. It never selects or merges an account based on email.
4. A subject already linked to a different CloudBox account causes a safe conflict and changes neither account. Successful linking leaves the CloudBox email and session unchanged; React returns the user to Account Settings and shows the connected Google email.
5. Store the verified Google email with the linked subject and return it only in the signed-in account summary for display in Account Settings.

### Password reset
1. The user submits an email address to the Express API. CloudBox gives the same confirmation whether or not the address belongs to an account that can use password sign-in, so the response does not reveal registered addresses.
2. For an eligible account, Express generates a cryptographically random six-digit code, stores only its keyed HMAC with expiry and usage state, and asks Brevo to send it. The recovery page keeps the email prefilled and reveals a code input beneath it on the same page, regardless of account existence or delivery outcome.
3. The user submits the code from that same page. Express checks its match, expiry, and use state. On success, Express creates a short-lived, one-time reset authorization bound to the current server-side session; the code is not placed in a URL. Invalid codes are rejected and count toward the attempt limit.
4. The client proceeds to a separate page for the new password and matching confirmation. Express accepts the password update only with the valid reset authorization, hashes the password, consumes the code and reset authorization, and rotates the session into an authenticated session for that account.
5. React opens My Files after success. If verification or password update fails, the user receives a safe recoverable error; password-reset responses do not disclose whether the email exists.

### Password change
1. A signed-in email-and-password user submits their current password and a new password to Express.
2. Express verifies the current password. If it is valid, Express hashes and saves the new password; this flow does not use an OTP.
3. Express reports success or an error, and React shows the corresponding result.

### Account deletion
1. A signed-in user confirms account deletion after CloudBox warns that the account and all associated files and folders, including Trash, will be permanently deleted. Express requests an OTP be sent to the registered email through Brevo.
2. The user submits the OTP. Express checks that it is valid, has not expired, and has not been used. Invalid codes are rejected.
3. After successful verification, Express queues all file and unfinished upload object keys and deletes the account and its associated database records in one transaction. The cleanup worker retries storage deletion after commit; active upload staging objects receive a three-hour grace period.
4. After deletion succeeds, Express invalidates every session belonging to the account and clears the current browser cookie. React confirms deletion and returns to the signed-out screen; other devices are signed out when they next make a request. If deletion fails, the client reports an error rather than claiming success.

### Email and password registration
1. The React client requires the password and confirmation fields to match, then sends only the email and password to the Express API over HTTPS. The endpoint and request contract are defined in `API.md`.
2. Express validates the input and checks whether the email is already registered. If it is, registration is rejected with a message directing the user to sign in or reset their password.
3. If validation passes, Express hashes the password and creates the account and its real My Folder starter folder in one database transaction. If any of this fails, the transaction rolls back so no partially initialized account remains.
4. After successful account creation, Express creates a server-side session and sends the protected cookie. React opens the new account's file area. On failure, React remains on the form and displays an error.

The reusable account-initialization transaction is implemented in `server/src/accounts/create-account.ts` and is called by registration. The local development seed is explicit, contains no sign-in credentials, and refuses remote/non-development database targets. Automated database work uses a separate PostgreSQL service, volume, and port; `npm run db:test:reset` resets only `cloudbox_test` on `127.0.0.1:5434` and skips seed data.

### Trash, restore, and storage usage
1. When a user moves a file or folder to Trash, the server marks it as trashed rather than deleting its contents. Trashed files continue to count toward the account's 1 GB quota during the 30-day retention period.
2. Restoring an item returns it and its contents to the original location. Restoring does not duplicate the file contents or increase quota usage. If the original location has a naming conflict, the restore flow asks the user to choose another name and keeps the item in Trash until restoration succeeds.
3. When a user permanently deletes an item, the server removes its contents and metadata and queues the object keys in that same database transaction; for a folder, this includes its descendants. The cleanup worker retries storage deletion, and queued bytes remain counted against the project cap until storage confirms removal.
4. A single hourly Cloud Scheduler OIDC call invokes the internal maintenance endpoint to release expired upload reservations, retry queued object deletions, abort incomplete multipart uploads older than three hours under `staging/`, and permanently delete Trash items past the 30-day retention period.

See [Deployment operations](DEPLOYMENT.md) for the setup and verification steps for the scheduled job.

### Folder move
1. The React client sends the folder ID and destination folder ID to `POST /api/items/{itemId}/move`, following the contract in `API.md`.
2. Express verifies that both folders belong to the signed-in account and rejects a move into the folder itself or any of its descendants.
3. The server checks whether the destination already contains an item with the same name. If so, it returns a conflict for the client to resolve with a different name; it does not perform the move until the conflict is resolved.
4. If checks pass, the server updates the folder's parent relationship. Its contents remain in place within the moved folder, so the move does not duplicate file bytes or change storage usage.

### Browse and search
1. The React client requests folder contents or sends a search term to `GET /api/items` with the session cookie and documented query parameters.
2. Express authenticates the request and limits results to the signed-in account. Search and browsing return file and folder metadata, not file contents; file bytes are requested separately for preview or download.
3. The server applies the requested sort and relevant filters, such as favorites, recent files, and file type. Type views and their format tabs are derived filters over file metadata; they do not create duplicate file records or change folder relationships. Others contains files outside Photos, Documents, Videos, and Audio. Documents classify DOC/DOCX as Word documents, PDF as PDFs, XLS/XLSX/CSV as spreadsheets, and PPT/PPTX as presentations; All includes other document formats. The other type views do not use tabs. File actions from a type view address the same account-owned file record as actions from its original folder.
4. The Recent destination returns the signed-in user's recently uploaded or modified files, ordered by their relevant timestamps. Grid or list presentation is handled by React and does not change the stored files.

Refer to `SCHEMA.md` for persistent data definitions and `APP_FLOW.md` for user journeys. Refer to `API.md` if that document exists and defines the relevant API contract.

## 8. Security
Describe how the architecture protects users, data, and operations across the client, trusted server, database, and external integrations. `SCHEMA.md` defines data ownership and sensitivity; this section records the architecture-level protections.

- **Client trust:** Client-side checks provide interface feedback only. Express is the trusted boundary for authentication, authorization, validation, and business-rule enforcement; never trust a client-supplied owner ID.
- **Authentication and authorization:** Deny access by default. Express authenticates every protected request and checks that each requested item belongs to the signed-in account before reading, changing, or serving it. Apply ownership checks to file bytes and conditional cache responses as well as metadata operations.
- **Session protection:** Use established session and OAuth libraries. Protect session cookies with `HttpOnly`, `Secure` in deployed HTTPS environments, and `SameSite=Lax`. Configure the OAuth callback to match the chosen deployment origin. Protect cookie-authenticated state changes against CSRF. Rotate the session after authentication and invalidate it on sign-out, account deletion, and other required credential changes. Set server-side expiration.
- **Input and database safety:** Treat filenames, request data, and uploaded bytes as untrusted. Express validates all incoming data and enforces ownership and business rules. Use Prisma's query API for normal database reads and writes. If raw SQL is needed, pass untrusted values as parameters or tagged-template values; never build SQL by concatenating user input. Prisma does not replace authorization checks.
- **Sensitive data and secrets:** Supply environment-specific settings through environment variables. Keep local credentials in an ignored `.env` file; commit an `.env.example` with variable names and safe placeholders only. Configure deployed credentials through the hosting provider's secret settings. Never commit or log real credentials. Logs exclude passwords, OTPs, session cookies, and file contents; internal stack traces and sensitive implementation details are not returned to users.
- **External integrations and rate limiting:** Use established libraries for password hashing, OAuth, sessions, and HTTP rate-limit behavior. Use `express-rate-limit` with the PostgreSQL store described in ADR-09, with separate limits for failed sign-in, OTP sends, and OTP verification as specified in `API.md`; do not rely on per-process memory counters in deployment. Google OAuth receives only the required identity information, and Brevo sends password-reset and account-deletion OTPs.
- **File response safety:** Preview only explicitly supported formats. Serve other uploaded types as downloads rather than active inline content; set safe content headers, including `X-Content-Type-Options: nosniff`, and validate any client-requested inline or attachment behavior on the server. The browser receives no bucket credentials or public object URLs.

## 9. Cross-cutting requirements
Document project-wide approaches for concerns that apply, and refer to the relevant section above when it already explains the implementation.

- **Errors and logging:** The API returns a stable error code and a user-safe message. The server may log technical details for debugging while excluding sensitive data as described in Security.
- **Validation and data integrity:** Enforce validation and business invariants at the trusted server boundary as described in Security and `SCHEMA.md`.
- **Reliability and recovery:** A failure in one file upload must not discard successful uploads. The API reports per-file outcomes so failed files can be retried. Since PostgreSQL and object storage do not share a transaction, metadata deletions enqueue object keys in the `StorageCleanup` outbox in the same database transaction; the hourly worker retries idempotent storage deletion. Stale multipart uploads under `staging/` are aborted after a three-hour grace period.
- **Performance and capacity:** Keep request handling non-blocking. Stream file uploads instead of buffering whole files in memory, and enforce account and project quotas on the server.
- **Monitoring and operations:** The server currently exposes a basic `/health` endpoint. Deployment-specific alerting and operational visibility have not been selected.
- **Caching:** Private file responses may be stored in the user's browser and are revalidated with the server before reuse. Use `Cache-Control: private, no-cache` and ETags; the API checks authorization on each revalidation request. This reduces repeat file transfers when the cached copy is unchanged.
- **Background work and external services:** If Brevo rejects an OTP email request or is unavailable, CloudBox reports that the code was not sent and lets the user retry. A scheduled backend task runs hourly to release expired upload reservations, retry queued object deletions, abort stale multipart uploads under `staging/`, and permanently delete Trash items past the 30-day retention period.

Keep details proportional to the project. Do not add mechanisms such as caching or background jobs unless the project needs them.

### Appearance preference
1. Store the user's light/dark choice in the `User.appearance` column; the database default is light.
2. Include the preference in the signed-in session response so the client restores it after sign-in, including on another browser or device.
3. The signed-in profile menu saves changes through authenticated, CSRF-protected `PATCH /api/auth/appearance`. The client applies the new appearance after the server confirms the save and keeps its local cache aligned.
4. Email/password registration may submit the signed-out selection. Google-created accounts use the database default.

## 10. Open technical questions
- **Question:** What backup and restore coverage will the selected managed PostgreSQL and object-storage providers provide, and who will operate recovery?
  - **Impact:** Determines recovery options for account metadata and private file contents if data is lost or corrupted.
  - **Blocking:** Not blocking local feature implementation; resolve before deployment is treated as ready.
- **Question:** Do the provisional free-tier providers support the required storage cap and operational workload, including upload staging, transfers, and scheduled cleanup?
  - **Impact:** May require revising provider assignments, storage limits, or deployment design.
  - **Blocking:** Not blocking local implementation; validate before deployment.
