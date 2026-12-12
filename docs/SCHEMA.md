# Data Schema

## 1. Overview
- **Database / storage:** PostgreSQL with Prisma for accounts and file metadata, provisionally hosted on Neon; private object storage for file bytes, provisionally Cloudflare R2. Provider choices may change after capacity constraints are tested.
- **Source of truth:** PostgreSQL is authoritative for accounts, folders, and file metadata. The private object identified by a file's unique storage key is authoritative for its bytes.
- **Conventions:** Use a normalized relational model, storing each authoritative fact once and connecting related records through references. The core file hierarchy uses three main application tables; supporting account recovery, upload reservation, and session persistence are modeled below.

Document actual project decisions. Do not invent a database, storage model, or convention just to fill in the template.

## 2. Entities
### User
- **Purpose:** One CloudBox account and its sign-in identities.
- **Fields:**

| Field | Type | Required | Rules / notes |
|---|---|---|---|
| `id` | UUID | Yes | Primary key. |
| `email` | String | Yes | Stored in normalized lowercase form; unique account lookup value. |
| `passwordHash` | String | No | Present for email-and-password accounts; contains an Argon2id hash, never a plaintext password. |
| `googleSubject` | String | No | Stable Google account identifier (`sub`); unique when present. |
| `googleEmail` | String | No | Verified email returned for the linked Google identity; display only, not an account lookup or merge key. |
| `appearance` | Enum | Yes | `LIGHT` or `DARK`; defaults to `LIGHT` and stores the user's account-wide appearance preference. |
| `createdAt` | Timestamp | Yes | Account creation time, stored in UTC. |
| `updatedAt` | Timestamp | Yes | Last account-record update, stored in UTC. |

- **Entity constraints:** Email is unique. Google subject is unique when present. A user can have email/password credentials, a linked Google identity, or both.
- **Database check:** The initial migration rejects email values that are not lowercase; application validation must normalize email before insert/update.
- **Sensitive data:** Password hash and Google subject. `googleEmail` is personal account data and is returned only in the signed-in user's account summary. Never store plaintext passwords or Google access tokens as account credentials.
- **Related requirements:** F-01, F-24, F-26, F-27, F-29, F-30

### DriveItem
- **Purpose:** One regular file or folder in the user's hierarchy. Type views do not create `DriveItem` records.
- **Fields:**

| Field | Type | Required | Rules / notes |
|---|---|---|---|
| `id` | UUID | Yes | Primary key. |
| `ownerId` | UUID | Yes | Foreign key to `User.id`; identifies the owning account. |
| `parentId` | UUID | No | Self-reference to the containing folder; null for a top-level item. |
| `name` | String | Yes | Display name; stored once for both files and folders, preserving entered capitalization. |
| `nameKey` | String | Yes | Server-generated lowercase form of the trimmed `name`; used only for case-insensitive sibling-name uniqueness. |
| `kind` | Enum | Yes | `FILE` or `FOLDER`. |
| `createdAt` | Timestamp | Yes | Creation/upload time, stored in UTC. |
| `updatedAt` | Timestamp | Yes | Last file or folder change time, stored in UTC; used for date sorting and Recent ordering. |
| `trashedAt` | Timestamp | No | Time the item entered Trash; retention expiry is derived from this value. |
| `isFavorite` | Boolean | Yes | Defaults to false; applies to file items. |
| `isPinned` | Boolean | Yes | Defaults to false; applies to folder items. |

- **Entity constraints:** Server validation permits only a folder owned by the same user as the parent. A folder cannot be its own ancestor. Trim item names, limit them to 255 characters, and reject blank names, path separators, and control characters. Preserve entered capitalization. Active item names are unique case-insensitively across files and folders in the same parent; allow trashed names to be reused. Favorite and pin flags apply only to their respective item kinds.
- **Database checks:** The initial migration enforces non-empty trimmed names with `nameKey = lower(btrim(name))`, file items cannot be pinned, folder items cannot be favorites, and the composite owner/parent foreign key prevents cross-account parent links. Folder-only parenting and ancestor-cycle rules require server validation.
- **Sensitive data:** Names and hierarchy reveal personal file organization; all queries remain scoped to the owner.
- **Related requirements:** F-05–F-23, F-28

### FileContent
- **Purpose:** File-only metadata and the reference to its bytes in private object storage; binary contents are not stored in PostgreSQL.
- **Fields:**

| Field | Type | Required | Rules / notes |
|---|---|---|---|
| `itemId` | UUID | Yes | Primary key and foreign key to `DriveItem.id`; one content record per file item. |
| `mimeType` | String | Yes | Server-detected canonical content type used for response headers and supported previews; never copy an untrusted browser-declared type directly. |
| `objectKey` | String | Yes | Unique, server-generated key locating the object's bytes in the private bucket; never use a user-provided path as the key. |
| `sizeBytes` | BigInt | Yes | Actual byte count recorded for quota and listing; set from the received file, not trusted client metadata. |

- **Entity constraints:** Each `FILE` item has exactly one `FileContent` record; `FOLDER` items have none. `objectKey` is unique and refers to one object in the configured private bucket. Inline preview/playback requires a verified canonical MIME type from the supported allowlist. Type-view classification follows INV-04; never use an untrusted browser-declared MIME type directly. The initial migration checks that `sizeBytes` is nonnegative; the one-to-one kind/content invariant is enforced by application transactions.
- **Sensitive data:** The object key and private file contents; access follows the owning `DriveItem` and its `User`. Never return the key as a public access URL.
- **Related requirements:** F-02–F-04, F-12, F-16, F-28

Session storage and one-time-code records are supporting authentication data, not part of the main file hierarchy. Use `connect-pg-simple` for PostgreSQL-backed sessions as recorded in `ARCHITECTURE.md`. Keep secrets out of stored plaintext.

### Session
- **Purpose:** The PostgreSQL table used by `connect-pg-simple` for server-side browser sessions.
- **Fields:** `sid` VarChar(255) primary key; `sess` JSON containing the serialized session; `expire` timestamp(6) in UTC.
- **Constraints and lifecycle:** Keep the table and column names compatible with the store's default schema. Index `expire` so expired sessions can be pruned. Session expiry and cookie behavior are specified in `ARCHITECTURE.md`.

### OneTimeCode
- **Purpose:** A short-lived, single-use code for password reset or account deletion.
- **Fields:** `id` UUID primary key; `userId` UUID foreign key; `purpose` enum (`PASSWORD_RESET`, `ACCOUNT_DELETION`); `codeHash` string containing an HMAC of the code; `createdAt`, `expiresAt`; nullable `consumedAt`; `status` enum (`PENDING`, `CONSUMED`, `REVOKED`, `EXPIRED`); and `failedAttempts` integer defaulting to zero.
- **Constraints and lifecycle:** Generate a six-digit numeric code for both `PASSWORD_RESET` and `ACCOUNT_DELETION`, using a cryptographically secure random generator; both expire after 10 minutes. Store only a keyed HMAC of the generated code, never the code itself; protect the HMAC key as a server secret. When issuing a new code, revoke any pending code for the same user and purpose in the same transaction. A partial unique index permits at most one `PENDING` record per `(userId, purpose)`. Set the status and `consumedAt` atomically on successful verification; increment `failedAttempts` atomically on a failed attempt and revoke the record after five failed attempts. Expired records are changed to `EXPIRED` during verification or cleanup. OTP send and verification rate limits remain enforced by the shared PostgreSQL-backed rate-limit store in `API.md`. Password-reset verification also creates a short-lived, one-time reset authorization in the server-side session; the authorization is consumed atomically with the password update.
- **Database checks:** The initial migration enforces nonnegative attempts, expiry after creation, and that `consumedAt` is set exactly when status is `CONSUMED`.

### StorageCleanup
- **Purpose:** Durably queue private object-storage keys for deletion after the associated metadata operation commits.
- **Fields:** `id` UUID primary key; unique `objectKey`; `sizeBytes` BigInt retained for project-cap accounting while bytes await deletion; `availableAt` and `createdAt` timestamps.
- **Constraints and lifecycle:** Insert cleanup rows in the same database transaction that removes or replaces metadata. Workers delete objects idempotently and remove queue rows only after storage confirms success; failures leave rows available for retry. Active upload staging keys are delayed for three hours so an already-running stream can observe cancellation or expiry before cleanup. Multipart uploads older than that grace period are enumerated only under the `staging/` prefix and aborted by the hourly worker.

### UploadReservation
- **Purpose:** Reserve quota and track one file's staged upload until it is committed or released.
- **Fields:** `id` UUID primary key; `userId` UUID foreign key; nullable `parentId` UUID destination folder (`null` means My Files root); nullable `replaceItemId` UUID referencing the existing file to replace; `fileName` and normalized `nameKey`; `declaredMimeType` nullable untrusted client hint; `reservedBytes` BigInt byte ceiling; unique server-generated `stagingObjectKey`; `uploadTokenHash` string containing a keyed HMAC of the one-use token; `status` enum (`ACTIVE`, `STREAMING`, `STAGED`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `FAILED`); `createdAt`, `updatedAt`, `expiresAt`; nullable `actualBytes` BigInt and `completedAt`.
- **Constraints and lifecycle:** A reservation belongs to one account and targets either My Files root (`parentId` is null) or an owned active destination folder; `replaceItemId`, when present, must identify an owned active file in that same parent. `reservedBytes` and any `actualBytes` are nonnegative. Before creating a reservation, the transaction marks expired live reservations as `EXPIRED`; at most one live (`ACTIVE`, `STREAMING`, or `STAGED`) reservation may claim a given replacement item, and the staging key and one-use token hash are unique. A transaction obtains a shared project-cap advisory lock and locks the account row before checking committed file sizes and active reservations, preventing concurrent requests from overbooking either cap. For account quota, an upload of a new file reserves its full byte ceiling; replacement reserves only the positive difference between the new byte ceiling and the replaced file's current size (zero when the replacement is no larger). For the project cap, reserve the full byte ceiling because the existing object and staged replacement coexist until commit. Reservations expire after two hours. A stream claims `ACTIVE` atomically as `STREAMING`; successful storage verification sets `STAGED`, and metadata commit changes it to `COMPLETED` in the same database transaction that creates or replaces the file metadata. Explicit cancellation transitions `ACTIVE`, `STREAMING`, or `STAGED` to `CANCELLED`; the stream checks cancellation between chunks and aborts staging. Success, failure, cancellation, or expiry releases reserved quota; cleanup removes any associated staged object. Purge terminal reservation records 30 days after they enter a terminal state.
- **Database checks:** The initial migration enforces same-owner references to the destination and replacement item, nonnegative reserved/actual sizes, expiry after creation, exact verified-size equality for `STAGED` and `COMPLETED`, and that `completedAt` is present exactly when status is `COMPLETED`. Validating destination/replacement kinds, active/trash state, and lifecycle transitions remains server logic.

## 3. Relationships
| Entity A | Relationship | Entity B | Rules |
|---|---|---|---|
| User | One-to-many | DriveItem | Each item belongs to one owner; account deletion removes owned items. |
| DriveItem | Self-referencing one-to-many | DriveItem | A folder can contain items; each item has at most one parent folder. |
| DriveItem | One-to-one, optional for folders | FileContent | File items have one content record; folders have none. Permanent item deletion removes its file contents. |
| User | One-to-many | OneTimeCode | Each code belongs to the account it verifies; account deletion removes its codes. |
| User | One-to-many | UploadReservation | Each reservation belongs to one account; account deletion cancels its active reservations. |
| DriveItem (folder) | One-to-many | UploadReservation | A nested-folder reservation targets one owned folder; root reservations have a null `parentId` and no folder relation. Deleting or trashing a destination folder cancels its active reservations. |

Document the relationships used by the project's actual storage model, including whether data is embedded or referenced where relevant. Do not assume every project uses a relational database.

## 4. Integrity and business invariants
- **INV-01 — Account storage usage:** Calculate used account storage by summing `FileContent.sizeBytes` for all stored files, including files in Trash. Moving items to or restoring items from Trash does not change the total; permanent deletion removes the object and metadata and frees the associated quota.
- **INV-02 — Quota enforcement:** Each account has a 1,000,000,000-byte quota and the project has a provisional 8,000,000,000-byte cap on stored file contents, including Trash and objects queued for deletion. Active upload reservations count toward both caps: new uploads reserve their full byte ceiling against both; replacements reserve the full ceiling against the project cap and only the positive size increase against the account quota, while the old object remains committed. `sizeBytes` records the verified object's actual size once for quota and listing; no permanent used-storage counter is stored. PostgreSQL upload reservations account for capacity claimed by in-progress uploads so concurrent uploads cannot overbook either cap. A short-lived one-use token binds the active reservation to its account, staging key, and byte ceiling. Cloud Run counts bytes while streaming and writes only bounded chunks within that ceiling to a private R2 staging object, using a single-object write for zero-byte and small files and multipart staging for larger files. It aborts staging on excess and completes it only at the exact reserved size. The object is verified again before metadata is committed. Reservations expire after two hours and are released after success, failure, cancellation, or expiry. The hourly cleanup retries queued object deletion and aborts incomplete multipart uploads older than the three-hour grace period.
- **INV-03 — Starter folder and type views:** Each account is initialized with one ordinary account-owned folder named My Folder. Photos, Documents, Videos, Audio, and Others are derived views over account-owned files, not stored folders or duplicate file records. Others contains files outside the other type views. Browsing or acting on a file through a type view addresses the same underlying file and preserves its folder relationship unless the user explicitly moves or trashes it.
- **INV-04 — Type-view filtering:** Type views and narrower format tabs filter file metadata; they do not relocate file contents. The server classifies files using a normalized extension extracted from the stored filename and a fixed allowlist: JPG/JPEG/PNG/WebP are Photos; PDF/DOC/DOCX/XLS/XLSX/CSV/PPT/PPTX are Documents; MP3 is Audio; MP4/WebM are Videos; all other extensions are Others. The browser-declared MIME type is ignored for classification. A server-detected file signature supplies the canonical MIME type for storage and must match the supported allowlist before inline preview/playback; mismatches and unknown signatures are served only as downloads. Documents tabs classify DOC/DOCX as Word documents, PDF as PDFs, XLS/XLSX/CSV as spreadsheets, and PPT/PPTX as presentations; All includes other document formats.
- **INV-05 — Trash and restore:** Trashing a folder marks the folder and every descendant item `trashedAt` with the same transaction timestamp while preserving parent relationships. Trash lists only top-level trashed items (items whose parent is not trashed); restoring a folder clears Trash state for its entire tree atomically. Permanent deletion removes the item tree and contents. Expiry is derived from the 30-day retention rule using the shared trash timestamp.
- **INV-06 — Active names:** A file or folder name is unique among active sibling items regardless of item kind. A trashed item can share its former name with an active item; restore checks for a conflict before clearing Trash state.

Use this section for rules that span entities or describe important business/data consistency requirements. Keep field-level validation and entity-specific constraints in Section 2 to avoid duplication. Note where a critical rule must be enforced, such as by a database constraint or trusted server-side logic, when that affects implementation.

## 5. Indexes and query needs (when relevant)
| Data / query pattern | Index or optimization | Reason |
|---|---|---|
| Account sign-in by email | Unique index on `User.email` | Enforces unique accounts and supports account lookup. |
| Google account lookup | Unique index on `User.googleSubject` | Enforces one account per linked Google identity. |
| Active root item names | Partial unique index on `(ownerId, nameKey)` where `parentId IS NULL AND trashedAt IS NULL` | Enforces case-insensitive uniqueness at the account root while allowing trashed names to be reused. |
| Active nested item names | Partial unique index on `(ownerId, parentId, nameKey)` where `parentId IS NOT NULL AND trashedAt IS NULL` | Enforces case-insensitive uniqueness among active siblings while allowing trashed names to be reused. |
| Pending one-time codes | Partial unique index on `(userId, purpose)` where `status = 'PENDING'` | Allows only one usable code for each account and purpose. |
| Active upload reservations | Index on `(userId, status, expiresAt)` and `(status, expiresAt)`; partial unique index on `replaceItemId` where non-null and `status IN ('ACTIVE', 'STREAMING', 'STAGED')` | Supports account quota checks and cleanup while preventing concurrent uploads from replacing the same file. |
| Upload token lookup | Unique index on `uploadTokenHash` | Prevents duplicate upload-token hashes and supports indexed lookup by keyed token hash. |
| Session expiry | Index on `session.expire` | Supports expired session pruning by `connect-pg-simple`. |

Implement the active-name, pending-code, and live-replacement partial unique indexes using Prisma's `partialIndexes` preview feature, with `nameKey` populated by server validation whenever an item is created or renamed. This avoids expression indexes and nullable-parent uniqueness edge cases. Pin Prisma ORM, Prisma Client, and the PostgreSQL adapter to the same exact version; this project currently uses 7.10.1, which includes the required preview feature.

Include this section only when known query patterns justify documenting indexing or optimization. Avoid speculative indexes or indexing every field by default.

## 6. Access and data lifecycle
- **Ownership / tenant boundaries:** `User` owns every `DriveItem`; `FileContent` belongs to the owner through its `DriveItem`. Server queries include the authenticated owner before reading or changing metadata or accessing the referenced object.
- **Read / write permissions:** Each account accesses only its own items and contents. Sharing is out of scope for the MVP.
- **Retention / deletion:** Trash trees remain stored for 30 days and count toward quota. Restores retain their contents and hierarchy. Permanent item deletion, account deletion, upload cancellation, and replacement enqueue object deletion in the same transaction as metadata changes. The worker retries failed storage deletion and retains queued bytes against the project cap until storage confirms removal.
- **Audit history:** No activity-history table is planned for the MVP.
- **Privacy:** The object bucket is private; no public file URLs or cross-account access. Passwords are stored as hashes; session and OTP records use the selected authentication design's protections.

Define data ownership and access requirements for records that need protection. This document describes data-level rules; `ARCHITECTURE.md` explains how the application enforces them. Document audit, retention, and archival mechanisms when the project requires them.

## 7. Migrations and seed data
- **Migration approach:** Use Prisma Migrate to version PostgreSQL schema changes. The initial migration is `server/prisma/migrations/20261201000000_init`; review future migrations against this model and related document rules.
- **Seed data (if needed):** Keep development and test seed data separate from deployed account data. Creating a real `DriveItem` named My Folder for each new account is account initialization, not seed data.
- **Migration compatibility:** The initial Prisma schema and migration exist and have been applied to the local development database. The isolated test database uses the same versioned migrations and is reset with `npm run db:test:reset` from `server/`; that command targets only local `cloudbox_test` on port 5434 and skips seeding. Before applying changes to deployed data, use forward migrations that account for application-version compatibility; do not rewrite applied migrations. Record backup and restore planning in `ARCHITECTURE.md`.
- **Development seed:** `npm run db:seed` creates a credential-free local demo account and ordinary folder fixtures. It only permits a local PostgreSQL URL on port 5433 whose database name ends in `_dev`, and refuses `NODE_ENV=production`; deployment migration commands do not invoke the seed.

Inspect existing schemas, models, and migrations before changing the data model. Keep schema definitions, migrations, application models, and data-access code consistent. Do not rewrite historical migrations in a way that risks existing environments without an approved reason and an appropriate migration plan.

## 8. Schema decisions
- One-time-code and upload-reservation fields, constraints, and lifecycle are defined above and are implementation requirements for Task 1.6.
- Type-view classification and trash-tree semantics are fixed by INV-04 and INV-05; implement them in Tasks 4.2 and 3.5–3.7 respectively.
