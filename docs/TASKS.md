# Implementation Tasks

## How to use this plan

- Group related tasks under milestone headings. This plan uses stable `M#` milestone IDs and `Task n.n` task IDs; keep these IDs stable when titles change.
- Check off an item only after it is complete and verified where applicable. A task is complete when all checklist items are checked.
- Work on one task or a small group of related tasks at a time. A branch can group a cohesive feature; branches are not needed for every task.
- Implement tasks in dependency order; follow the listed order when dependencies do not require another sequence.
- Before coding, review the relevant requirements and design documents under `docs/`, along with applicable repository instructions.
- If implementation changes a requirement, data model, architecture decision, or other documented behavior, update the relevant source document.
- Current state: M1 and M2 are complete. The M2 integration suite and responsive browser checks have passed.

The plan spans five-six weeks, including planning and implementation. Milestone week ranges are estimates; adjust scope if the work no longer fits.

## M1 — Project foundation is ready (Weeks 1)

### Task 1.1 — Project planning and requirements

- [x] Define and document the problem, target users, project goals, MVP scope, constraints, and out-of-scope features in PRD.md.
- [x] Define the main user journeys and clear acceptance criteria for the core requirements.

### Task 1.2 — Design and prototype the core UI

- [x] Design screens in Figma or another suitable design tool for signed-out pages, My Files, folders, type views, Trash, and account settings.
- [x] Prototype key interactions and states, including upload, name conflicts, restore conflicts, previews, empty states, loading, success, and errors.
- [x] Add desktop, tablet, and mobile layouts for the core screens.

### Task 1.3 — Set up the development workspace and React client

- [x] Install or confirm Node.js with npm and Git.
- [x] Initialize the CloudBox Git repository and organize the workspace with client, server, and docs areas.
- [x] Establish the Git baseline and workflow: keep `main` working, group related work on feature branches, and make reviewable commits.
- [x] Create the Vite React and TypeScript client using React Router and Tailwind.
- [x] Add the initial app entry point and a simple local page to confirm it runs.
- [x] Configure client TypeScript checks, ESLint, Prettier, and npm scripts.

### Task 1.4 — Set up the Express server and PostgreSQL

- [x] Install or confirm Docker Desktop for the local database workflow.
- [x] Create the Express and TypeScript server with separate app configuration and startup files.
- [x] Add PostgreSQL through Docker Compose with a named volume for local persistence.
- [x] Configure server TypeScript checks, ESLint, Prettier, and npm scripts.
- [x] Keep local credentials in ignored environment files and add safe names/placeholders to `.env.example`.
- [x] Confirm ignore rules exclude local environment files and credentials.

### Task 1.5 — Document and verify local setup

- [x] Add README instructions to install dependencies, configure local environment values, start PostgreSQL, and run the client/server.
- [x] Verify a clean copy of the working tree, without ignored credentials or installed dependencies, can follow the documented setup without deployed services.
- [x] Keep real credentials and OAuth/email secrets out of README and source control.

### Task 1.6 — Implement the Prisma schema and migrations

- [x] Implement the approved `OneTimeCode` and `UploadReservation` fields, statuses, lifecycle transitions, constraints, and indexes described in `SCHEMA.md`; use Prisma ORM 7.4.0 or later for the `partialIndexes` preview feature.
- [x] Implement the approved main models, relationships, and constraints from SCHEMA.md.
- [x] Add the `connect-pg-simple` session table and OTP persistence for the authentication flows.
- [x] Create and apply the initial Prisma migration to the local PostgreSQL database.
- [x] Review indexes, uniqueness, owner relationships, and deletion behavior against the documented invariants.

### Task 1.7 — Add account initialization and test data

- [x] Create My Folder with each new account as part of the account-creation transaction.
- [x] Add safe development seed data that is separate from deployed account data.
- [x] Configure a separate test database and document its reset approach.
- [x] Verify migrations can initialize a clean database and seed data does not leak into production.

## M2 — Users can sign in and manage folders (Weeks 2)

### Task 2.1 — Build registration and sign-in screens

- [x] Build email/password registration and sign-in forms.
- [x] Require matching password confirmation during registration.
- [x] Add client-side feedback for required fields and invalid input.
- [x] Show safe error and loading states without losing entered form data unnecessarily.

### Task 2.2 — Implement email/password authentication

- [x] Implement registration, sign-in, session lookup, and sign-out API operations.
- [x] Hash passwords with Argon2id; never store or log plaintext passwords.
- [x] Create and invalidate PostgreSQL-backed server-side sessions.
- [x] Allow multiple active sessions per account; verify sign-out invalidates only the current session and account deletion invalidates all sessions.
- [x] Return safe errors for invalid credentials and duplicate account registration.

### Task 2.3 — Protect signed-in routes and account data

- [x] Add server middleware to identify the account from its session.
- [x] Implement `GET /api/auth/csrf` and verify its session-bound token on all browser state-changing requests, including registration, sign-in, sign-out, password operations, and protected writes.
- [x] Require authentication for protected endpoints and scope item access to the session owner.
- [x] Configure the Pages Function to proxy only `/api/*` to a fixed Cloud Run origin, preserve session-cookie headers, and bypass static assets. Keep the OAuth callback under the proxied path, use protected same-site HTTP-only cookies and CSRF protection.
- [x] Verify a client-supplied ID cannot grant access to another user's data.

### Task 2.4 — Configure Google OAuth for local development

- [x] Create a Google OAuth client for local development and register its callback URL; route the deployed callback through the Pages `/api/*` proxy (developer confirmed local Google sign-in works).
- [x] Add required local environment variable names to `.env.example` without real values.
- [x] Document how the developer configures local credentials outside the repository.

### Task 2.5 — Implement Google sign-in and account linking behavior

- [x] Implement the authorization and callback flow using a maintained OAuth library.
- [x] Sign in an account with an already-linked Google identity.
- [x] From Account Settings, let a signed-in user start Google linking without re-entering their password.
- [x] Bind one-time OAuth state to the initiating session, account, and link purpose; attach the verified Google subject and email only to that account and display the connected email.
- [x] Reject a Google subject already linked to another account without changing either account; never link based on email match alone.
- [x] Handle cancellation and provider errors safely and return the user to Account Settings with a recoverable outcome.

### Task 2.6 — Send and verify password-reset codes

- [x] Configure local Brevo credentials outside source control and verify code delivery (confirmed by the developer).
- [x] Send password-reset OTPs to eligible registered accounts.
- [x] Store OTPs safely with expiry and single-use state; rate-limit requests and verification.
- [x] Return the same public response whether or not an email is registered.
- [x] Use a six-digit code field beneath the prefilled email on the same recovery page; keep the response identical for all submitted addresses.
- [x] Create a short-lived, one-time reset authorization in the server-side session after code verification; do not put credentials in the URL.

### Task 2.7 — Complete password reset and password change

- [x] Use a separate new-password page with matching confirmation after code verification.
- [x] Require the session-bound reset authorization, then atomically update the password and consume the code/authorization.
- [x] Rotate the session into an authenticated session after reset and open My Files.
- [x] Let a signed-in user change a password by verifying the current password, without OTP.
- [x] Show clear success and recoverable failure states.

### Task 2.8 — Delete an account with email verification

- [x] Send an account-deletion OTP to the registered email through Brevo.
- [x] Require a valid, unexpired OTP before deleting the account and all associated data.
- [x] Invalidate sessions and clear the browser cookie after successful deletion.
- [x] Confirm deletion failures do not claim success or leave the user in a misleading signed-in state.

### Task 2.9 — Build the signed-in app shell

- [x] Apply the reviewed designs as client screens and flows are implemented across the client tasks; keep visual guidance in DESIGN.md and user journeys in APP_FLOW.md.
- [x] Build the main responsive layout and navigation from the approved design.
- [x] Load the current session and return signed-out users to authentication.
- [x] Add shell-level loading, empty, and error handling.

### Task 2.10 — Design the first API endpoint

- [x] Co-design `POST /api/folders` with guidance: request, response, validation, authorization, data changes, and failure cases.
- [x] Trace it through Express route, controller, service, Prisma, and response.
- [x] Add its detailed contract to API.md and tests for success, invalid input, name conflict, CSRF rejection, and cross-account access.

### Task 2.11 — Create folders and navigate the hierarchy

- [x] Implement folder creation at the account root and beneath an owned folder.
- [x] Build folder listings and nested-folder navigation.
- [x] Handle empty folders and inaccessible or missing folders.
- [x] Preserve file and folder hierarchy when browsing.

### Task 2.12 — Rename and move folders

- [x] Implement folder rename with name-conflict feedback that lets the user retry.
- [x] Implement moving a folder to another owned destination.
- [x] Reject moving a folder into itself or one of its descendants.
- [x] Preserve the folder's contents and parent relationships after a successful move.

### Task 2.13 — Persist appearance preference

- [x] Store a defaulted light/dark preference on the user account and add a forward migration.
- [x] Return the preference in the session and restore it after sign-in.
- [x] Save signed-in profile-menu changes through an authenticated, CSRF-protected API endpoint.
- [x] Preserve the selected preference during email/password registration.
- [x] Verify default, registration, update, and session restoration in integration tests.

### Task 2.14 — Harden repeated actions and enlarged layouts

- [x] Add synchronous in-flight guards to authentication, recovery, account, folder, sign-out, and appearance actions.
- [x] Reflow type-view cards at constrained widths and wrap labels at enlarged text/zoom sizes.
- [x] Compact mobile authentication spacing, preserve dynamic viewport scrolling, and enlarge form touch targets.
- [x] Serialize pending OTP replacement and enforce one pending code per account and purpose in PostgreSQL.
- [x] Add concurrency coverage for duplicate folder creation, OTP uniqueness, and account-deletion confirmation.
- [x] Run the server integration suite.
- [x] Verify registration with the on-screen keyboard, 200% text zoom, and 320 CSS pixel width; verify the drive at 200% zoom and 320 CSS pixel width.

## M3 — Files can be stored, managed, and recovered (Weeks 3)

### Task 3.1 — Implement upload persistence

- [ ] Configure a local S3-compatible development service; verify the finished storage integration against a separate private R2 development bucket before deployment. Keep credentials server-side and out of source control.
- [ ] Authorize uploads to a selected, owned folder; reserve quota for up to two hours and issue short-lived, one-use Cloud Run upload tokens scoped to server-generated staging keys and reserved byte counts.
- [ ] Verify each staged object and its actual size, then commit metadata referencing that same unique object key and release the reservation; avoid copying to a second key.
- [ ] Configure the Cloud Run upload endpoint CORS for app origins and required method/headers; keep bucket credentials server-side.
- [ ] Configure the streaming upload service for end-to-end HTTP/2 with an h2c-capable container and verify uploads larger than 32 MiB; handle Cloud Run's 60-minute request timeout as a recoverable failed upload.
- [ ] Validate upload requests and treat filenames, declared content types, and file bytes as untrusted input.
- [ ] Handle partial failures across object storage and PostgreSQL so failed uploads do not leave committed metadata without an object; add an hourly Cloud Scheduler OIDC call that releases expired reservations and removes staging objects.
- [ ] Implement PostgreSQL quota reservations against both the 1,000,000,000-byte account and provisional 8,000,000,000-byte project caps so concurrent uploads cannot overbook storage; serialize checks using the project advisory lock and account row lock. For replacements reserve the full incoming size against the project cap and only the positive size increase against the account quota; release reservations after success, failure, expiry, or cancellation.
- [ ] Stream upload bytes through Cloud Run; atomically claim one-use tokens, count actual bytes, write only bounded bytes within the reservation to private R2 staging (single-object writes for zero-byte/small files and multipart for larger files), and abort before any excess bytes are stored. Complete only at the exact reserved size; verify again before committing metadata. Do not add a product-level per-file size limit.

### Task 3.2 — Build the upload interface and per-file results

- [ ] Let the user select multiple files after choosing a real folder destination.
- [ ] Show upload progress or pending state and a result for each file.
- [ ] Keep successful uploads when another selected file fails.
- [ ] Let the user retry failed files without restarting successful uploads.
- [ ] Let the user cancel a pending or active upload; show the cancelled result and safely handle a race with completion.

### Task 3.3 — Handle duplicate names during upload

- [ ] Detect a matching active name in the destination folder.
- [ ] Let the user replace an existing file or keep both with a numbered name.
- [ ] Replace file content safely without creating duplicate items or partial data.
- [ ] Allow a trashed name to be reused and report each failed file clearly.

### Task 3.4 — Rename and move files

- [ ] Implement file rename with conflict feedback that lets the user retry.
- [ ] Implement moving a file to another owned folder.
- [ ] Preserve file contents if the operation conflicts or fails.
- [ ] Verify users cannot rename or move another account's file.

### Task 3.5 — Move files and folders to Trash

- [ ] Show the approved confirmation warning before a file or folder is trashed.
- [ ] Mark a folder and every descendant with the same `trashedAt` timestamp in one transaction while preserving parent relationships; mark a file alone when it is trashed.
- [ ] List only top-level trashed items for the signed-in user so a trashed folder tree appears once.
- [ ] Keep trashed file bytes included in account storage usage.

### Task 3.6 — Restore items and resolve name conflicts

- [ ] Restore an item to its original parent folder; restore folder contents with their parent.
- [ ] Detect active name conflicts at the original location.
- [ ] Keep the item in Trash until a conflict is resolved and restoration succeeds.
- [ ] Allow the user to choose another name without losing the restore flow.

### Task 3.7 — Permanently delete and calculate storage usage

- [ ] Permanently delete the associated objects and metadata for a trashed item or folder tree after confirmation.
- [ ] Remove items automatically after 30 days in Trash.
- [ ] Calculate used and available storage from file bytes without a duplicate usage counter.
- [ ] Verify successful permanent deletion frees account storage.

## M4 — Users can browse, preview, and access files (Week 4)

### Task 4.1 — Build file listings, search, and sorting

- [ ] Return all matching items in one response for MVP listings, with owner scoping.
- [ ] Search active files and folders across the account by name; show the containing folder for each result and keep Trash out of ordinary results.
- [ ] Sort by supported name, date, size, and type fields.
- [ ] Handle empty results and invalid query parameters clearly.

### Task 4.2 — Build virtual type views and format tabs

- [ ] Build Photos, Documents, Videos, Audio, and Others using the extension allowlist in `SCHEMA.md` over existing file records; ignore browser-declared MIME for classification and use detected signatures to gate inline previews.
- [ ] Implement the approved Documents tabs (DOC/DOCX, PDF, XLS/XLSX/CSV, PPT/PPTX) and route other unclassified file types to Others.
- [ ] Keep each file in its real folder and show the same record in its type view.
- [ ] Allow supported file actions from a type view without duplicating or relocating a file.

### Task 4.3 — Add favorites, pinned folders, and Recent files

- [ ] Add and remove file favorites and folder pins.
- [ ] Surface recently uploaded or modified files on the Recent page.
- [ ] Scope favorites, pins, and Recent results to the signed-in account.
- [ ] Ensure these views refer to the same underlying file and folder records.

### Task 4.4 — Add grid and list views

  - [x] Implement grid and list presentations for folder listings in the folder browser.
  - [x] Keep the selected folder presentation in this browser without creating duplicate records.
  - [ ] Implement grid and list presentations for supported file listings.
- [ ] Preserve clear controls and usable layouts at supported screen sizes.

### Task 4.5 — Serve authorized file content

- [ ] Add an endpoint that retrieves bytes from private object storage only after checking the signed-in owner.
- [ ] Return safe content headers, prevent MIME sniffing, and inline only explicitly supported preview/playback formats; serve other files as attachments.
- [ ] Support downloading any stored file type.
- [ ] Verify a user cannot retrieve another account's file by changing an ID.

### Task 4.6 — Preview and play supported formats

- [ ] Preview JPG, PNG, WebP, and PDF files.
- [ ] Play MP3, MP4, and WebM files with the basic browser player.
- [ ] Show a useful fallback for files without an in-browser preview.
- [ ] Keep the player limited to standard play, pause, and seeking controls.

### Task 4.7 — Revalidate private browser-cached files

- [ ] Return private cache directives and an ETag for file content.
- [ ] Check authentication and ownership before answering conditional requests.
- [ ] Return `304 Not Modified` only when an authorized cached copy is still current.
- [ ] Verify changed content receives a new ETag and updated bytes.

### Task 4.8 — Complete responsive behavior and accessibility

- [ ] Complete responsive layouts for core flows across desktop, tablet, and mobile browsers.
- [ ] Ensure core tasks are keyboard-operable with clear labels, visible focus, and readable contrast.
- [ ] Check operation feedback, empty states, validation, and recoverable errors.
- [ ] Match destructive confirmations to approved behavior and wording.

## M5 — CloudBox is verified and ready to deploy (Week 5)

### Task 5.1 — Verify security, reliability, and capacity

- [ ] Run relevant Vitest and Supertest checks for success, validation, authorization, and failure paths.
- [ ] Review owner scoping, server-side validation, Prisma query use, rate limits, and secret handling.
- [ ] Verify cross-account access is denied for listing, moving, trashing, restoring, downloading, previewing, and conditional file requests.
- [ ] Verify uploaded unsupported content is downloaded safely rather than served as active inline content.
- [ ] Verify concurrent uploads cannot exceed account or project quota and that cleanup handles abandoned uploads.
- [ ] Manually check the main journeys and responsive behavior; Playwright is not planned.

### Task 5.2 — Deploy CloudBox and finalize documentation

- [ ] Use the provisional provider choices for deployment; revisit them only if they block the app.
- [ ] Restrict the deployed portfolio demo to the owner and invited reviewers through an access gate; retain normal registration for local development and keep application authentication enabled behind the gate.
- [ ] Deploy CloudBox and configure the approved OAuth callbacks and required secrets outside the repository.
- [ ] Confirm a reviewer can follow the README and understand the architecture and main flows.

## Release checklist

- [ ] Requirements agreed for this release are implemented and verified.
- [ ] Relevant automated tests pass; checks that could not be run are reported.
- [ ] Linting, type checks, and production build pass where configured.
- [ ] Authorization, validation, error handling, and privacy have been reviewed.
- [ ] Relevant loading, empty, success, and error states are handled.
- [ ] Documentation, migrations, and environment examples are up to date.
- [ ] Deployment, data migration, and rollback steps are understood where applicable.

## Decisions and deferred work

- **Settled for implementation:** OTP and upload-reservation models; six-digit password-reset and account-deletion codes, both 10-minute and single-use with HMAC storage; session-bound one-time reset authorization; account and project reservation accounting (including replacement uploads); upload cancellation and race behavior; file-type classification and preview validation; folder-tree Trash semantics; private, access-gated portfolio deployment. See `SCHEMA.md`, `API.md`, and `ARCHITECTURE.md` for the normative decisions.
- **Before deployment:** Validate provisional provider capacity and decide backup and restore coverage from the remaining open questions in `ARCHITECTURE.md`.
