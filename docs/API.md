# API Specification

## 1. Scope and conventions

- **Application:** CloudBox, a personal file-management web app.
- **Status:** Draft
- **Purpose:** Defines how the React client communicates with the Express backend.
- **API / service:** CloudBox Express REST API.
- **Base path:** `/api`; the browser calls the configured API origin. Production hostnames and proxy topology are undecided.
- **API style / protocol:** REST over HTTP(S), using JSON for metadata. Metadata requests and authorized file reads go to the Express API; upload bytes go from the browser to the separately configured upload streaming service using a one-use token.
- **Related documents:** `PRD.md`, `APP_FLOW.md`, `ARCHITECTURE.md`, and `SCHEMA.md`.

### Shared conventions

- **Naming and URL structure:** Use resource paths under `/api`, plural resource names, and HTTP methods for actions where practical.
- **Request and response format:** JSON with `Content-Type: application/json` for metadata, raw bytes for uploads to the upload streaming service, and private streamed bytes for authorized file reads.
- **Dates, times, and identifiers:** UUIDs identify records. Timestamps use ISO 8601 in UTC.
- **Filtering and sorting:** List operations accept documented query parameters. Supported sort fields follow the requirements in `PRD.md`. For the MVP, listing endpoints return all matching items in one response; they do not use page numbers or cursors.

### CSRF protection

- `GET /api/auth/csrf` creates or reuses the caller's pre-authentication or authenticated server-side session and returns its session-bound CSRF token as JSON. The session cookie is `HttpOnly` and `SameSite=Lax`; set `Secure` on HTTPS deployments and leave it off for local HTTP.
- Every browser state-changing request, including registration, sign-in, sign-out, password operations, and protected writes, must send that token in `X-CSRF-Token`. Express verifies the token against the session before processing the request. Rotate the session ID and CSRF token after successful authentication or registration; the client fetches a fresh token before its next write.
- The Google OAuth callback uses a one-time `state` value bound to the initiating session and does not use the CSRF header. The internal maintenance endpoint uses its designated OIDC service identity, not browser cookies.

## 2. Authentication and access

- **Authentication:** The browser authenticates with a server-issued session cookie. Session storage details are in `ARCHITECTURE.md`.
- **Session scope:** Multiple active sessions per account are allowed. `POST /api/auth/logout` invalidates only the current session. Account deletion invalidates all sessions for the deleted account.
- **Credential or token transport:** The browser sends the session ID in an HTTP-only cookie and uses session-bound CSRF tokens for state-changing API requests. Production cookie and proxy settings depend on the eventual deployment topology. Upload bytes use a short-lived one-use bearer token and do not send the session cookie.
- **Authorization rules:** Protected endpoints use the signed-in account from the session. Every item lookup or change is restricted to that account; an ID supplied by a client does not grant access to another user's data.
- **Unauthenticated and forbidden responses:** Return `401` when a valid session is required but absent. Return `404` for an item that does not exist or is not owned by the caller, avoiding disclosure of another account's items.

## 3. Operations

The inventory below documents the current API routes. Detailed request and response contracts are included where they have been specified; the document remains a draft for provider and deployment details and any contracts still being finalized.

### Account and authentication

| Method  | Path                                 | Purpose                                                                                                                              | Authentication             | Requirements               |
| ------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | -------------------------- |
| `POST`  | `/api/auth/register`                 | Create an email-and-password account and its My Folder, then start a session.                                                        | None                       | F-01, F-22                 |
| `POST`  | `/api/auth/login`                    | Sign in with email and password.                                                                                                     | None                       | F-01                       |
| `GET`   | `/api/auth/csrf`                     | Create or reuse a session and return its CSRF token.                                                                                 | Optional                   | Browser request protection |
| `GET`   | `/api/auth/session`                  | Return the current signed-in account summary or an unauthenticated result.                                                           | Optional                   | F-01                       |
| `PATCH` | `/api/auth/appearance`               | Save the signed-in user's account-wide appearance preference.                                                                        | Required                   | F-30                       |
| `POST`  | `/api/auth/logout`                   | End the current session.                                                                                                             | Required                   | F-25                       |
| `GET`   | `/api/auth/google`                   | Begin Google sign-in.                                                                                                                | None                       | F-01                       |
| `GET`   | `/api/auth/google/callback`          | Complete Google sign-in or a Google link; OAuth state selects the flow. Linking requires the original still-valid signed-in session. | Flow-dependent             | F-01, F-29                 |
| `POST`  | `/api/auth/google/link`              | Return a Google authorization URL to link a Google identity to the signed-in account.                                                | Required                   | F-29                       |
| `POST`  | `/api/auth/password-reset/request`   | Request a password-reset code without revealing whether an email is registered.                                                      | None                       | F-24                       |
| `POST`  | `/api/auth/password-reset/verify`    | Verify a reset code and create a short-lived session-bound reset authorization.                                                      | Optional session + CSRF    | F-24                       |
| `GET`   | `/api/auth/password-reset/status`    | Check whether the current session has a valid reset authorization.                                                                   | Optional                   | F-24                       |
| `POST`  | `/api/auth/password-reset/complete`  | Use reset authorization to set a new password and authenticate the user.                                                             | Reset authorization + CSRF | F-24                       |
| `PATCH` | `/api/auth/password`                 | Change the signed-in user's password after checking the current password.                                                            | Required                   | F-27                       |
| `POST`  | `/api/auth/account-deletion/code`    | Send the account-deletion code to the registered email.                                                                              | Required                   | F-26                       |
| `POST`  | `/api/auth/account-deletion/confirm` | Verify the code, delete the account's database records, and queue its stored objects for durable cleanup.                               | Required                   | F-26                       |

### Files, folders, and browsing

| Method   | Path                               | Purpose                                                                                                                                                                                                                                | Authentication | Requirements                      |
| -------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------- |
| `GET`    | `/api/items`                       | List folder contents, search results, type views, Recent, or Favorites, with sorting and file metadata.                                                                                                                                 | Required       | F-06, F-11, F-13–F-18, F-28      |
| `GET`    | `/api/items/{itemId}/details`      | Return active item metadata, parent location, and recursive folder item count.                                                                                                                                                         | Required       | F-31                              |
| `GET`    | `/api/folders`                     | List active folders owned by the signed-in account for navigation and move destinations.                                                                                                                                               | Required       | F-05, F-06, F-20                  |
| `GET`    | `/api/type-view-counts`            | Return active, owner-scoped file counts for Photos, Documents, Videos, Audio, and Others.                                                                                                                                              | Required       | F-11                              |
| `POST`   | `/api/folders`                     | Create a folder in an owned parent folder.                                                                                                                                                                                             | Required       | F-05                              |
| `POST`   | `/api/uploads`                     | Validate a batch, reserve quota, and return per-file upload IDs and short-lived one-use upload tokens and URLs.                                                                                                                        | Required       | F-02, F-03                        |
| `POST`   | `/api/uploads/{uploadId}/complete` | Verify a staged object and commit its file metadata after streaming upload.                                                                                                                                                            | Required       | F-02, F-03                        |
| `DELETE` | `/api/uploads/{uploadId}`          | Cancel an in-progress upload, release its reservation, and remove any staged object. Cancellation is idempotent; a stream already in progress observes cancellation between chunks and aborts. A completed upload cannot be cancelled. | Required       | F-02                              |
| `PATCH`  | `/api/items/{itemId}`              | Rename an owned active file or folder.                                                                                                                                                                                                 | Required       | F-07, F-19                        |
| `POST`   | `/api/items/{itemId}/move`         | Move an owned active file or folder to another owned folder, optionally choosing a new name on conflict.                                                                                                                               | Required       | F-08, F-20                        |
| `PATCH`  | `/api/items/{itemId}/quick-access` | Set or clear a file favorite.                                                                                                                                                                                                        | Required       | F-13                              |
| `GET`    | `/api/files/{fileId}/content`      | Stream authorized file bytes for preview, playback, or download, with cache revalidation and byte ranges.                                                                                                                               | Required       | F-04, F-12                        |
| `GET`    | `/api/storage/usage`               | Return used and available account storage.                                                                                                                                                                                             | Required       | F-16                              |

`GET /api/items` accepts optional `parentId`, `q`, `type`, `tab`, `sort`, `direction`, and `view` query parameters. `q` searches active files and folders across the account by name; `type` is one of Photos, Documents, Videos, Audio, or Others; `tab` is a document format tab; `view` is `recent` or `favorites`. Sort fields are name, date, size, and type. All filters remain scoped to the authenticated account and exclude Trash. Each file result includes decimal-string `sizeBytes`, verified `mimeType`, and its containing folder name. `PATCH /api/items/{itemId}/quick-access` accepts a boolean `isFavorite` property for a file. Other update properties and folder items are rejected.

`GET /api/items/{itemId}/details` returns active owned item metadata with `location` as the parent path beginning with `My Files`. File items include decimal-string `sizeBytes` and verified `mimeType`; folder items include recursive `itemCount` for all descendant files and folders, excluding Trash and the selected folder itself. Missing, trashed, or unowned items return `404`.

`GET /api/files/{fileId}/content` checks that the signed-in account owns an active file before reading it or evaluating `If-None-Match`. It streams from private object storage, supports one `Range` request for media seeking, and returns `206` or `416` when appropriate. The response uses `Cache-Control: private, no-cache`, an opaque ETag, and `X-Content-Type-Options: nosniff`. Only the verified preview MIME allowlist is served inline; other formats are forced to download as `application/octet-stream`. Add `?download=1` to download a supported format instead of viewing it inline. Storage credentials and object keys are never sent to the client.

### Trash

| Method   | Path                          | Purpose                                                                     | Authentication | Requirements           |
| -------- | ----------------------------- | --------------------------------------------------------------------------- | -------------- | ---------------------- |
| `GET`    | `/api/trash`                  | List the signed-in user's trashed items.                                    | Required       | F-09, F-10, F-21, F-23 |
| `POST`   | `/api/items/{itemId}/trash`   | Move an owned file or folder and its contents to Trash.                     | Required       | F-09, F-21             |
| `POST`   | `/api/trash/{itemId}/restore` | Restore an item to its original location after checking for name conflicts. | Required       | F-10                   |
| `DELETE` | `/api/trash/{itemId}`         | Permanently delete an item and, for folders, its contents.                  | Required       | F-23                   |

- **List:** `GET /api/trash` returns only the signed-in user's top-level trashed items, with `id`, `parentId`, `name`, `kind`, and `trashedAt`. Descendants of a trashed folder are omitted from this list; they remain part of that folder tree.
- **Move to Trash:** `POST /api/items/{itemId}/trash` takes an empty JSON object and requires the session-bound `X-CSRF-Token`. It returns `{ "item": { "id", "parentId", "name", "kind", "trashedAt" } }`. A file is marked alone; a folder and all its descendants receive the same timestamp in one transaction, preserving their parent links. Active uploads targeting the affected folders or replacing an affected file are cancelled. Return `404` when the item is missing, unowned, or already in Trash.
- **Restore:** `POST /api/trash/{itemId}/restore` accepts `{}` or `{ "name": "restored name" }` and requires the session-bound CSRF token. It restores the trashed root and its descendants to their original parent. A conflicting active name returns `409 NAME_IN_USE`; the item remains in Trash. If the original parent is still in Trash, return `409 RESTORE_PARENT_UNAVAILABLE`.
- **Permanent delete:** `DELETE /api/trash/{itemId}` requires the session-bound CSRF token and atomically removes the trashed item tree's metadata while queuing its object keys for deletion. It returns `{ "itemId", "deletedItems", "freedBytes" }` after the database transaction commits; a folder's descendants are included. The hourly cleanup worker retries storage deletion until it succeeds. Queued bytes continue to count toward the project storage cap until then.
- **Storage usage:** `GET /api/storage/usage` returns `{ "usage": { "usedBytes", "availableBytes", "quotaBytes" } }` as decimal byte strings. Usage is calculated from stored file-content metadata and includes Trash; permanent deletion frees the corresponding usage.

### Internal maintenance

| Method | Path                                | Purpose                                                                                                                                                                                                                                                                                     | Authentication                               | Requirements       |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------ |
| `POST` | `/api/internal/maintenance/cleanup` | Release expired upload reservations, retry queued object deletions, abort multipart uploads older than three hours under `staging/`, and permanently delete items past the 30-day Trash retention period. Cloud Scheduler invokes this endpoint hourly using OIDC; the endpoint verifies the designated service identity and does not use a user session. | Trusted Google Cloud Scheduler identity only | Upload reliability |

Configure `MAINTENANCE_SERVICE_ACCOUNT_EMAIL` and `MAINTENANCE_OIDC_AUDIENCE` on the API deployment. Configure the Cloud Scheduler HTTP target with this exact audience and service account, an hourly schedule, and a `POST` request. The route is mounted before browser CSRF middleware and verifies Google's RS256 signing key, issuer, audience, verified email, and exact service-account address. If these settings are absent, cleanup returns `503` rather than running unauthenticated.

### Implemented authentication contracts

All state-changing browser operations below require the session-bound token returned by `GET /api/auth/csrf` in `X-CSRF-Token`. A successful registration or sign-in rotates the session ID and CSRF token. The client obtains a fresh token before its next write.

#### Register

- **Endpoint:** `POST /api/auth/register`
- **Request:** `{ "email": "person@example.com", "password": "at least 8 characters", "appearance": "dark" }`; `appearance` is optional and defaults to `light`.
- **Validation:** Trim and lowercase email; accept a valid email up to 320 characters. Passwords must be at least 8 characters and no more than 1,024 UTF-8 bytes.
- **Success:** `201 Created`, `{ "user": { "id": "<uuid>", "email": "person@example.com" } }`, and a new HTTP-only session cookie. The account and its root My Folder are created in the same transaction.
- **Errors:** `400` invalid email/password, `403` invalid CSRF token, or `409` email already registered. Never return the password hash.

#### Sign in

- **Endpoint:** `POST /api/auth/login`
- **Request:** `{ "email": "person@example.com", "password": "..." }`
- **Success:** `200 OK` with the public account summary and a new session cookie. Existing sessions on other devices remain active.
- **Errors:** `401` uses the same safe message for an unknown email, an account without a password credential, or an incorrect password; `403` invalid CSRF token; `429` rate limit with `Retry-After`.

#### Session and CSRF lookup

- `GET /api/auth/session` returns `{ "authenticated": false }` when signed out or `{ "authenticated": true, "user": { "id": "<uuid>", "email": "...", "googleConnected": true, "googleEmail": "...", "appearance": "dark" } }` when signed in. `googleConnected` reports whether a Google identity is linked; `googleEmail` is its verified email when available; `appearance` is the account's `light` or `dark` preference. It returns no credentials or provider tokens.
- `PATCH /api/auth/appearance` requires an authenticated session and CSRF token and accepts `{ "appearance": "light" }` or `{ "appearance": "dark" }`. It saves the preference on the signed-in account and returns the saved value.
- `GET /api/auth/csrf` creates or reuses the caller's PostgreSQL-backed session and returns `{ "csrfToken": "<random-token>" }`.

#### Sign out

- **Endpoint:** `POST /api/auth/logout`
- **Access:** Required session and CSRF token.
- **Success:** `204 No Content`; invalidate only the current server-side session and clear the `cloudbox.sid` cookie. Other sessions remain active.
- **Errors:** `401` missing/expired session or `403` invalid CSRF token.

#### Password reset and password change

- `POST /api/auth/password-reset/request` accepts `{ "email": "person@example.com" }` and always returns `200` with the same generic message, whether the email is unknown, has no password credential, or delivery is unavailable.
- The recovery page retains the email and displays a six-digit code input beneath it on the same page. `POST /api/auth/password-reset/verify` accepts `{ "email": "person@example.com", "code": "123456" }`. A valid pending code creates a short-lived, one-time reset authorization in the caller's server-side session and returns success; it does not authenticate the user. Invalid, expired, or used codes return `400`; five failed attempts revoke the code. Do not put the code or reset authorization in a URL.
- After verification, a separate password page collects a new password and matching confirmation. Confirmation is client-side only and is never sent to or stored by the API. `POST /api/auth/password-reset/complete` accepts `{ "password": "new password" }` and requires the valid session-bound reset authorization and CSRF token. It consumes the code and authorization atomically with the password update, rotates the session into an authenticated session for that account, and returns the public account summary. The client then opens My Files. Invalid/expired authorization or password validation failures do not change the password.
- `PATCH /api/auth/password` requires an authenticated session and CSRF token and accepts `{ "currentPassword": "...", "newPassword": "..." }`. The current password must verify before the Argon2id password hash is replaced.
- Passwords must be at least 8 characters and at most 1,024 UTF-8 bytes. Passwords are never returned or logged.

#### Account deletion

- `POST /api/auth/account-deletion/code` requires a session and CSRF token, sends a six-digit code to the account email, and returns `200` only when delivery succeeds. Provider/configuration failures return a safe `503`.
- `POST /api/auth/account-deletion/confirm` requires a session and CSRF token and accepts `{ "code": "123456" }`. In one transaction it consumes the pending code, queues the account's file and unfinished upload objects for deletion, invalidates all sessions for that account, and deletes the account and associated database records. It clears the current session cookie and returns `204` after commit. Invalid or expired codes return `400` and do not sign the user out. Active upload staging keys receive a three-hour grace period before deletion.

#### Google sign-in and linking

- `GET /api/auth/google` starts Google OpenID Connect Authorization Code flow with one-time state, nonce, and PKCE verifier stored in the PostgreSQL-backed session. Redirect URI is `GOOGLE_REDIRECT_URI`, or `${APP_ORIGIN}/api/auth/google/callback` when unset.
- `GET /api/auth/google/callback` validates the returned state, nonce, PKCE exchange, and verified email claim. A linked `sub` signs into the associated account. An unlinked subject creates an account only when the verified email is not already registered; if it is, the browser returns to sign-in with instructions to sign into the existing account and link Google from settings.
- `POST /api/auth/google/link` requires a signed-in email/password account, CSRF token, and `{ "currentPassword": "..." }`. It returns `{ "authorizationUrl": "..." }` and binds its one-time link state to the initiating session and account. The callback requires that same session to remain valid. A subject already attached to another account is rejected without changing either account.
- If Google credentials are absent, sign-in/link start returns a safe configuration error. Provider secrets remain server-side.

#### Folder listing

- **Endpoint:** `GET /api/folders`
- **Access:** Required session.
- **Success:** `200 OK` with `{ "folders": [{ "id": "<uuid>", "parentId": "<uuid-or-null>", "name": "My Folder", "createdAt": "<ISO-8601-UTC-timestamp>", "updatedAt": "<ISO-8601-UTC-timestamp>" }] }`. Only active folders owned by the signed-in account are returned.
- **Errors:** `401` missing/invalid session.

### Folder operations

#### Create a folder

`POST /api/folders` creates a folder at the My Files root or beneath an existing folder owned by the signed-in account.

- **Endpoint:** `POST /api/folders`
- **Purpose:** Create a folder at the account root or beneath an existing folder.
- **Access:** Required session; caller must own the parent folder when `parentId` is not `null`.
- **Path / query / header parameters:** No path or query parameters. Send the session-bound CSRF token in `X-CSRF-Token`.
- **Request body:** Required `name` string and nullable `parentId` UUID. Use `null` to create at the My Files root. See validation rules below.
- **Success response:** `201 Created` with the created folder object shown below.
- **Errors:** `400` invalid input, `401` missing or invalid session, `403` invalid CSRF token, `404` unavailable parent, and `409` active sibling name conflict. Errors use the shared format in Section 4.

**Request**

```json
{
  "name": "Projects",
  "parentId": "<parent-folder-uuid>"
}
```

To create a folder at the root, send `"parentId": null`.

**Behavior and validation**

- Require a signed-in session and valid `X-CSRF-Token`.
- When `parentId` is not `null`, require it to identify an active folder owned by the signed-in account. Return `404` if it does not exist, is not a folder, is trashed, or belongs to another account. A `null` parent creates a root folder.
- Trim surrounding whitespace from `name`. Reject an empty name, a path separator, or control characters, or a name longer than 255 characters with `400`.
- Allow Unicode and ordinary punctuation. Preserve the name's capitalization.
- Names conflict case-insensitively with active files and folders in the same parent. Return `409` on conflict; trashed items do not reserve names.
- Create one `DriveItem` with `kind: FOLDER`, the owner from the session, and the supplied nullable parent. Do not accept an owner ID from the request.

**Success response — `201 Created`**

```json
{
  "folder": {
    "id": "<folder-uuid>",
    "name": "Projects",
    "parentId": "<parent-folder-uuid>",
    "createdAt": "<ISO-8601-UTC-timestamp>"
  }
}
```

Persistent entities and constraints follow `SCHEMA.md`.

#### List folders, rename items, and move items

- **List:** `GET /api/folders` returns active folders owned by the caller with `id`, `parentId`, `name`, `createdAt`, and `updatedAt`. This supports selecting hierarchical move destinations; it does not expose trashed folders or other accounts' hierarchy.
- **Rename:** `PATCH /api/items/{itemId}` accepts `{ "name": "Archive" }`. The item must be an active owned file or folder. It returns `{ "item": { "id", "name", "parentId", "kind", "updatedAt" } }` on success, `400` for an invalid name, `401` for no session, `403` for failed CSRF, `404` for missing or unowned items, and `409` for an active sibling name conflict. A conflict leaves the current name and any file content reference unchanged so the client can retry.
- **Move:** `POST /api/items/{itemId}/move` accepts `{ "parentId": "<owned-active-folder-uuid>" }` or `{ "parentId": null }` to move an active owned file or folder to an active owned folder or the My Files root. An optional `name` lets the user retry with a different name after a conflict. The server rejects moving a folder into itself or a descendant with `400 FOLDER_CYCLE`, returns `409 NAME_IN_USE` for a sibling conflict, and returns `404` for missing or unowned items/destinations. A successful move updates the item's `parentId`; a moved folder's descendants keep their parent links and move with it. File content remains referenced by the same `FileContent` row and object key. Hierarchy moves for one owner are serialized to prevent simultaneous moves from creating a cycle.
- Both operations require the session-bound `X-CSRF-Token`; conflicts and validation failures do not partially modify the folder hierarchy.

### Link Google from Account Settings

`POST /api/auth/google/link` starts an explicit link operation for the signed-in account.

- **Access:** Required signed-in session and valid `X-CSRF-Token`. No password re-entry is required; Google authorization confirms the identity being linked.
- **Request body:** Empty JSON object (`{}`).
- **Success:** `200 OK` with `{ "authorizationUrl": "<Google authorization URL>" }`. The URL's one-time OAuth state is stored server-side and bound to the initiating session, account, and link purpose. The client navigates the browser to this URL.
- **Callback:** Google returns through `GET /api/auth/google/callback`. The server consumes and validates the one-time state, verifies the Google identity, and stores its subject and verified email on the account bound in state. The callback must require the same still-valid signed-in session that initiated linking; it must not use email matching to select or merge accounts.
- **Conflict:** If the verified Google subject is already linked to a different account, return a safe conflict and leave both accounts unchanged. Do not replace an existing Google subject on the signed-in account without a separately approved unlink/replacement flow.
- **Completion:** Keep the CloudBox account email and current session unchanged. Return the user to Account Settings with a success or recoverable error status; the page shows the connected Google email.
- **Errors:** `400` invalid request, `401` missing/expired session, `403` CSRF failure, `409` Google identity already linked, and safe OAuth provider errors. Never expose provider tokens or internal state.

### File transfer operations

- **Upload approach:** The client sends a batch of file names, declared content types, sizes, a destination folder ID, and any selected replacement file ID to `POST /api/uploads`. Express authenticates the user, validates ownership and name conflicts, and reserves quota in PostgreSQL according to the rules below. It returns a server-generated upload ID, an absolute URL using the configured upload streaming service origin, a short-lived one-use token scoped to the reservation and staging key, and the token expiry. The browser sends the raw file bytes with `PUT` to that URL, using `Authorization: Bearer <token>` and `Content-Type: application/octet-stream`; it does not send the session cookie. The streaming process atomically claims the token, counts actual bytes, and writes bounded chunks to private object-storage staging data only while the count remains within the reservation. `Content-Length` is optional and is never trusted as the byte count; reject early if it exceeds the reservation and enforce the limit while streaming. Abort staging on excess, disconnect, cancellation, or failure. Complete the staged object only when the received byte count matches the reservation, then return `204 No Content`. The client calls the completion endpoint through `/api`; Express verifies the staged object and reservation, commits metadata referencing that same server-generated object key, then releases the reservation; no second object copy is made. Failed, cancelled, and expired uploads release reservations and clean staged objects. Per-file results allow other successful uploads to remain. Local development uses the RustFS service and upload process described in `README.md`; deployment selects Cloud Run for the streaming service and private Cloudflare R2 for storage. Verify Cloud Run's request protocol and size limits against the supported file sizes before deployment.

#### Create upload reservations

- **Method and path:** `POST /api/uploads`.
- **Access:** Required signed-in session and valid `X-CSRF-Token`.
- **Request body:** `{ "parentId": "<owned-active-folder-uuid-or-null>", "files": [{ "name": "report.pdf", "sizeBytes": 1234, "declaredMimeType": "application/pdf", "replaceItemId": null }] }`. `parentId` is required and may be `null` for My Files root, or an active folder owned by the caller. `declaredMimeType` and `replaceItemId` are optional; `sizeBytes` is a nonnegative safe integer.
- **Per-file checks:** Names use the shared 1–255 character filename validation and compare case-insensitively. An existing name requires the matching active file ID in `replaceItemId`; replacements must be owned files in the selected folder with the same normalized name. The existing display name is preserved. A name already reserved by another active upload is rejected for that file.
- **Quota reservation:** Before each file reservation, PostgreSQL takes the project advisory lock and the account row lock, expires overdue live reservations, and checks committed content plus active reservations. New files reserve their full declared byte ceiling against both caps. Replacements reserve the full incoming size against the project cap and only the positive size increase against account quota. Each file reserves in its own transaction so one file's validation or quota failure does not discard another file's successful reservation.
- **Token lifetime:** The API creates a cryptographically random bearer token, stores only its keyed HMAC, and returns the token once. The token expires 15 minutes after reservation creation; the reservation expires after two hours. A retry requires a new reservation and token. `UPLOAD_TOKEN_HMAC_KEY` must be a server-side secret of at least 32 bytes.
- **Success:** `201 Created` when at least one file is reserved; `200 OK` when the batch was accepted but every file failed. The response is `{ "results": [...] }`. A successful entry contains `index`, `fileName`, `status: "ready"`, `uploadId`, fixed `uploadUrl`, `uploadToken`, `tokenExpiresAt`, and `reservationExpiresAt`. A failed entry contains `index`, nullable `fileName`, `status: "error"`, and a user-safe `{ "code", "message" }` error. For an active item name conflict, the result also includes `conflictItemId` and `conflictItemKind` (`FILE` or `FOLDER`); replacement is offered only for a file. Results preserve request order.
- **Errors:** Invalid `parentId` or missing/empty `files` returns `400`; missing session returns `401`; failed CSRF returns `403`. File-level errors include invalid name/size/type (`400`), unavailable destination or replacement (`404`), name conflict or account/project quota limit (`409`).

#### Complete an upload

- **Method and path:** `POST /api/uploads/{uploadId}/complete`.
- **Access:** Required signed-in session belonging to the reservation owner and valid `X-CSRF-Token`.
- **Verification:** The API accepts only an unexpired `STAGED` reservation. It confirms the private staged object exists and its stored byte length equals both the reserved and streamed byte count. The server detects previewable MIME types from a bounded byte range; unknown formats are stored as `application/octet-stream`. Browser-declared MIME types are never used for stored metadata.
- **Commit:** Under the shared project-cap and account locks, one database transaction rechecks the reservation and destination. A new upload creates a `FILE` item and `FileContent`; a replacement updates the existing file's content reference while preserving its item identity and display name. The record references the same staging object key, and the reservation becomes `COMPLETED` in that transaction. The replaced object's bytes are deleted after commit.
- **Success:** `200 OK` with `{ "item": { "id", "name", "parentId", "kind", "sizeBytes", "mimeType" } }`. `sizeBytes` is a decimal string.
- **Errors:** `400` invalid upload ID; `401` missing session; `403` failed CSRF; `404` reservation unavailable; `409` reservation not staged or expired, object missing or size mismatch, destination/replacement unavailable, or name conflict; `503` storage temporarily unavailable. A storage outage leaves the staged reservation available for another completion attempt until it expires.

- **Upload-token security:** Treat the upload token and URL as bearer credentials. Give each token a short expiry, bind it to one reservation, account, staging key, and maximum byte count, and atomically allow only one request to claim it. Never expose object-storage credentials. The upload service allows only the configured app origin and required upload method/headers through CORS. Retries require a newly issued token and fresh staging key; a claimed token cannot overwrite staged or committed content. After verification, the database commits the same unique object key as the file key; do not copy it to a second key, which would temporarily double storage.
- **Size and quota enforcement:** The client-reported size is untrusted, but is the maximum reserved for that upload. New-file reservations count their full byte ceiling toward both the 8,000,000,000-byte project cap and the 1,000,000,000-byte account quota. For replacement uploads, reserve the full new byte ceiling against the project cap because both objects coexist during transfer; reserve only the positive size increase against the account quota, allowing a same-size replacement when the account is full. The streaming service rejects a known oversized `Content-Length` and independently counts streamed bytes. It writes only bounded chunks that fit within the reservation to private staging storage, aborts the write before storing excess bytes, and completes it only at the exact reserved size. Thus staging data for active uploads is covered by existing reservations; the committed object replaces its reservation in quota accounting. No additional product-level per-file size limit is defined.
- **Download and preview:** `GET /api/files/{fileId}/content` is implemented as the authorized route for retrieving bytes from private object storage. It serves only verified preview formats inline and forces other formats to download; see the file endpoint contract and M4 Tasks 4.5 and 4.6.
- **Caching:** Private file responses use `Cache-Control: private, no-cache` and an ETag. Conditional requests are authorized before returning `304 Not Modified`.
- **Duplicate names:** Name conflicts are case-insensitive across active files and folders in the same parent, while display capitalization is preserved. Upload conflicts let the user replace an existing file or keep both by supplying an available numbered name such as `report 01.pdf`. The API still validates the name and replacement ID under the account lock; a race that claims the numbered name returns a conflict so the client can choose the next number. Existing folders and in-progress reservations cannot be replaced. Other create, rename, move, and restore conflicts return `409` and leave the current item unchanged so the user can choose another name.
- **Retry and cancellation behavior:** Failed files are identified individually and can be sent again. Resumable uploads are not part of the initial contract. Users can cancel a pending, streaming, or staged upload. Cancellation atomically marks its reservation cancelled and queues its staging key for deletion; an active stream checks the state between chunks and aborts. The hourly worker retries queued object deletion and aborts incomplete multipart uploads older than the three-hour grace period under `staging/`. Completion and cancellation race through conditional status updates: whichever transition commits first wins, and a completed upload is never removed by a later cancellation.

#### Streaming upload request

- **Method and path:** `PUT /v1/uploads/{uploadId}/content` on the fixed upload service origin. The API returns the complete `uploadUrl`; clients must not construct the host or accept an upload URL from user input.
- **Authentication:** `Authorization: Bearer <one-use-upload-token>`. Do not send the browser session cookie or log the token or URL. The token is short-lived, bound to one upload ID, account, reservation, staging key, and byte ceiling, and atomically claimable once.
- **Body and headers:** Raw file bytes as `application/octet-stream`. The browser may omit `Content-Length`; the service counts bytes as it streams. It does not trust the declared content type or size for stored metadata or enforcement. Use a single-object write for zero-byte and small files, and multipart staging for larger files.
- **CORS:** Allow only configured app origins, the `PUT` method, and the `Authorization` and `Content-Type` request headers. Do not allow credentials. Handle the unauthenticated `OPTIONS` preflight only for those origins and headers.
- **Response:** `204 No Content` only after the exact reserved byte count has been streamed and the private staging object completed. Use the shared JSON error shape for failures: `400` invalid upload or byte count mismatch, `401` invalid or expired token, `409` token already claimed or cancelled, `413` actual bytes exceed the reservation, and `503` temporary storage failure. A disconnected, timed-out, cancelled, or failed stream aborts staging and releases the reservation; the client retries by requesting a fresh upload token and staging key.

## 4. Shared errors and behavior

- **Error response format:** JSON: `{"error":{"code":"ERROR_CODE","message":"A user-safe explanation."}}`.
- **Validation errors:** Return `400` with a stable error code and safe field details that help correct the request.
- **Common status codes:** `200` for successful reads or updates; `201` for created resources; `204` for successful operations without a response body; `400` for invalid input; `401` for missing authentication; `403` for a failed CSRF check; `404` for missing or unowned resources; `409` for name or quota conflicts; `413` when a request exceeds a technical transfer limit; `429` when rate-limited; `503` for temporary upstream storage unavailability; and `500` for unexpected server failures.
- **Safe error details:** Never return stack traces, SQL details, secrets, password data, OTP values, session identifiers, or file contents in an error response. Do not reveal whether an email exists during password-reset requests.

### One-time codes

Generate a six-digit numeric code for both password reset and account deletion, using a cryptographically secure random generator. Codes expire after 10 minutes, are single use, and are stored only as a keyed HMAC; issuing a replacement code revokes the earlier pending code for that account and purpose. Five failed verification attempts revoke that code. A successful password-reset code verification grants a short-lived, one-time authorization bound to the current server-side session; the authorization expires no later than the code and is consumed with the password update. Apply the endpoint rate limits below as additional account/IP controls.

### Rate limiting

Authentication and OTP endpoints use the PostgreSQL-backed `express-rate-limit` store described in `ARCHITECTURE.md`, so limits apply across API instances. These are initial defaults; tune them only if verification shows legitimate users are blocked or abuse protection is inadequate.

- Failed password sign-in: 5 per 15 minutes per normalized email-plus-IP, and 100 per 24 hours per IP.
- Password-reset or account-deletion code sends: 3 per account per hour and 10 per IP per hour. Count all send requests, including requests for unknown accounts, while keeping the public response identical.
- Failed OTP verification: 5 per account and purpose per 15 minutes, and 30 per IP per 15 minutes.
- Count failed attempts only for sign-in and OTP verification. Use an HMAC-derived account key in counters rather than storing raw email. Return `429` with `Retry-After` when limited.

## 5. Versioning and compatibility

- The initial API uses `/api` without a version segment. Add explicit versioning if a later release needs incompatible changes.

## 6. External APIs and webhooks

- **Google OAuth:** CloudBox begins sign-in at `GET /api/auth/google`; Account Settings starts account linking through `POST /api/auth/google/link`. Both return through `GET /api/auth/google/callback` at the configured API origin. One-time state distinguishes the flow and binds linking to the initiating authenticated session and account. Google credentials and tokens are handled by the backend; they are not part of the client API contract. See `ARCHITECTURE.md` for the integration flow and security boundary.
- **Brevo transactional email:** The backend calls Brevo to deliver password-reset and account-deletion codes. Password-reset requests always return the same public response whether the email is unknown or delivery fails; record delivery failures internally. For an authenticated account-deletion flow, report delivery failure as a safe error. Provider credentials and provider-specific request payloads are not exposed through the client API.
- **Webhooks:** No inbound third-party webhooks are currently part of the API contract.

## 7. API decisions

- Upload cancellation is part of the MVP API contract; the atomic race behavior is defined under Retry and cancellation behavior.
- In-progress upload reservations count against both account and project quotas.
