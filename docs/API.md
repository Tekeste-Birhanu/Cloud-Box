# API Specification

## 1. Scope and conventions
- **Application:** CloudBox, a personal file-management web app.
- **Status:** Draft
- **Purpose:** Defines how the React client communicates with the Express backend.
- **API / service:** CloudBox Express REST API.
- **Base path:** `/api`; in the provisional deployment, the browser calls the Pages origin and a Pages Function proxies these paths to the Cloud Run API. Provider hostnames remain provisional, so no stable base URL is specified.
- **API style / protocol:** REST over HTTPS, using JSON for application data. Metadata requests use the Pages `/api/*` proxy; upload bytes go from the browser to a dedicated Cloud Run streaming endpoint using a one-use upload token. File downloads continue through the authorized API.
- **Related documents:** `PRD.md`, `APP_FLOW.md`, `ARCHITECTURE.md`, and `SCHEMA.md`.

### Shared conventions
- **Naming and URL structure:** Use resource paths under `/api`, plural resource names, and HTTP methods for actions where practical.
- **Request and response format:** JSON with `Content-Type: application/json`, except for binary file responses sent to the Cloud Run upload endpoint using the one-use token returned by the API.
- **Dates, times, and identifiers:** UUIDs identify records. Timestamps use ISO 8601 in UTC.
- **Filtering and sorting:** List operations accept documented query parameters. Supported sort fields follow the requirements in `PRD.md`. For the MVP, listing endpoints return all matching items in one response; they do not use page numbers or cursors.

### CSRF protection
- `GET /api/auth/csrf` creates or reuses the caller's pre-authentication or authenticated server-side session and returns its session-bound CSRF token as JSON. The session cookie is `HttpOnly` and `SameSite=Lax`; set `Secure` on HTTPS deployments and leave it off for local HTTP.
- Every browser state-changing request, including registration, sign-in, sign-out, password operations, and protected writes, must send that token in `X-CSRF-Token`. Express verifies the token against the session before processing the request. Rotate the session ID and CSRF token after successful authentication or registration; the client fetches a fresh token before its next write.
- The Google OAuth callback uses a one-time `state` value bound to the initiating session and does not use the CSRF header. The internal maintenance endpoint uses its designated OIDC service identity, not browser cookies.

## 2. Authentication and access
- **Authentication:** The browser authenticates with a server-issued session cookie. Session storage details are in `ARCHITECTURE.md`.
- **Session scope:** Multiple active sessions per account are allowed. `POST /api/auth/logout` invalidates only the current session. Account deletion invalidates all sessions for the deleted account.
- **Credential or token transport:** The browser sends the session ID in an HTTP-only, Secure deployed cookie on the Pages origin. A Pages Function proxies `/api/*` to Cloud Run and forwards the cookie and `Set-Cookie` response. Set the cookie to `SameSite=Lax`; the Google OAuth callback returns through the Pages origin. Protect cookie-authenticated state changes with CSRF protection.
- **Authorization rules:** Protected endpoints use the signed-in account from the session. Every item lookup or change is restricted to that account; an ID supplied by a client does not grant access to another user's data.
- **Unauthenticated and forbidden responses:** Return `401` when a valid session is required but absent. Return `404` for an item that does not exist or is not owned by the caller, avoiding disclosure of another account's items.

## 3. Operations
The inventory below is the current planned endpoint set. Detailed request and response contracts are included where they have been specified; the document remains Draft.

### Account and authentication
| Method | Path | Purpose | Authentication | Requirements |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Create an email-and-password account and its My Folder, then start a session. | None | F-01, F-22 |
| `POST` | `/api/auth/login` | Sign in with email and password. | None | F-01 |
| `GET` | `/api/auth/csrf` | Create or reuse a session and return its CSRF token. | Optional | Browser request protection |
| `GET` | `/api/auth/session` | Return the current signed-in account summary or an unauthenticated result. | Optional | F-01 |
| `POST` | `/api/auth/logout` | End the current session. | Required | F-25 |
| `GET` | `/api/auth/google` | Begin Google sign-in. | None | F-01 |
| `GET` | `/api/auth/google/callback` | Complete Google sign-in or a Google link; OAuth state selects the flow. Linking requires the original still-valid signed-in session. | Flow-dependent | F-01, F-29 |
| `POST` | `/api/auth/google/link` | Verify the current password and return a Google authorization URL to link Google to the signed-in email-and-password account. | Required | F-29 |
| `POST` | `/api/auth/password-reset/request` | Request a password-reset code without revealing whether an email is registered. | None | F-24 |
| `POST` | `/api/auth/password-reset/complete` | Verify a reset code and set a new password. | None | F-24 |
| `PATCH` | `/api/auth/password` | Change the signed-in user's password after checking the current password. | Required | F-27 |
| `POST` | `/api/auth/account-deletion/code` | Send the account-deletion code to the registered email. | Required | F-26 |
| `POST` | `/api/auth/account-deletion/confirm` | Verify the code and permanently delete the account and its data. | Required | F-26 |

### Files, folders, and browsing
| Method | Path | Purpose | Authentication | Requirements |
|---|---|---|---|---|
| `GET` | `/api/items` | List folder contents or a virtual type view; name search without a folder scope returns matching active items across the account. | Required | F-06, F-11, F-13, F-16–F-18, F-28 |
| `POST` | `/api/folders` | Create a folder in an owned parent folder. | Required | F-05 |
| `POST` | `/api/uploads` | Validate a batch, reserve quota, and return per-file upload IDs and short-lived one-use Cloud Run upload tokens and URLs. | Required | F-02, F-03 |
| `POST` | `/api/uploads/{uploadId}/complete` | Verify a staged object and commit its file metadata after streaming upload. | Required | F-02, F-03 |
| `DELETE` | `/api/uploads/{uploadId}` | Cancel an in-progress upload, release its reservation, and remove any staged object. Cancellation is idempotent; a stream already in progress observes cancellation between chunks and aborts. A completed upload cannot be cancelled. | Required | F-02 |
| `PATCH` | `/api/items/{itemId}` | Rename an owned file or folder. | Required | F-07, F-19 |
| `POST` | `/api/items/{itemId}/move` | Move an owned file or folder to another owned folder. | Required | F-08, F-20 |
| `PATCH` | `/api/files/{fileId}/favorite` | Set or clear a file's favorite state. | Required | F-13 |
| `PATCH` | `/api/folders/{folderId}/pin` | Set or clear a folder's pinned state. | Required | F-14 |
| `GET` | `/api/files/{fileId}/content` | Return file bytes for an authorized preview, playback, or download. | Required | F-04, F-12 |
| `GET` | `/api/recent` | List recently uploaded or modified files. | Required | F-15 |
| `GET` | `/api/storage/usage` | Return used and available account storage. | Required | F-16 |

### Trash
| Method | Path | Purpose | Authentication | Requirements |
|---|---|---|---|---|
| `GET` | `/api/trash` | List the signed-in user's trashed items. | Required | F-09, F-10, F-21, F-23 |
| `POST` | `/api/items/{itemId}/trash` | Move an owned file or folder and its contents to Trash. | Required | F-09, F-21 |
| `POST` | `/api/trash/{itemId}/restore` | Restore an item to its original location after checking for name conflicts. | Required | F-10 |
| `DELETE` | `/api/trash/{itemId}` | Permanently delete an item and, for folders, its contents. | Required | F-23 |

### Internal maintenance
| Method | Path | Purpose | Authentication | Requirements |
|---|---|---|---|---|
| `POST` | `/api/internal/maintenance/cleanup` | Release expired upload reservations, remove abandoned staging objects, and permanently delete items past the 30-day Trash retention period. Cloud Scheduler invokes this endpoint hourly using OIDC; the endpoint verifies the designated service identity and does not use a user session. | Trusted Google Cloud Scheduler identity only | Upload reliability |

### Folder operations

#### Create a folder
`POST /api/folders` creates a folder beneath an existing folder owned by the signed-in account.

- **Endpoint:** `POST /api/folders`
- **Purpose:** Create a folder beneath an existing folder owned by the signed-in account.
- **Access:** Required session; caller must own the parent folder.
- **Path / query / header parameters:** No path or query parameters. State-changing requests require CSRF protection; the token transport is not yet specified.
- **Request body:** Required `name` string and `parentId` UUID. See validation rules below.
- **Success response:** `201 Created` with the created folder object shown below.
- **Errors:** `400` invalid input, `401` missing or invalid session, `404` unavailable parent, and `409` active sibling name conflict. Errors use the shared format in Section 4.

**Request**

```json
{
  "name": "Projects",
  "parentId": "<parent-folder-uuid>"
}
```

**Behavior and validation**
- Require a signed-in session and CSRF protection.
- Require `parentId` to identify an active folder owned by the signed-in account. Return `404` if it does not exist, is not a folder, is trashed, or belongs to another account.
- Trim surrounding whitespace from `name`. Reject an empty name, a path separator, or control characters, or a name longer than 255 characters with `400`.
- Allow Unicode and ordinary punctuation. Preserve the name's capitalization.
- Names conflict case-insensitively with active files and folders in the same parent. Return `409` on conflict; trashed items do not reserve names.
- Create one `DriveItem` with `kind: FOLDER`, the owner from the session, and the supplied parent. Do not accept an owner ID from the request.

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

### Link Google from Account Settings
`POST /api/auth/google/link` starts an explicit link operation for the signed-in email-and-password account.

- **Access:** Required session and valid `X-CSRF-Token`. The signed-in account must have a password credential.
- **Request body:** `{ "currentPassword": "..." }`. Verify this password before starting OAuth; never log it.
- **Success:** `200 OK` with `{ "authorizationUrl": "<Google authorization URL>" }`. The URL's one-time OAuth state is stored server-side and bound to the initiating session, account, and link purpose. The client navigates the browser to this URL.
- **Callback:** Google returns through `GET /api/auth/google/callback`. The server consumes and validates the one-time state, verifies the Google identity, and attaches its verified subject to the account bound in state. The callback must require the same still-valid signed-in session that initiated linking; it must not use email matching to select or merge accounts.
- **Conflict:** If the verified Google subject is already linked to a different account, return a safe conflict and leave both accounts unchanged. Do not replace an existing Google subject on the signed-in account without a separately approved unlink/replacement flow.
- **Completion:** Keep the CloudBox account email and current session unchanged. Return the user to Account Settings with a success or recoverable error status.
- **Errors:** `400` invalid request, `401` missing/expired session or incorrect current password, `403` CSRF failure, `409` Google identity already linked, and safe OAuth provider errors. Never expose provider tokens or internal state.

### File transfer operations
- **Upload approach:** The client sends a batch of file names, declared content types, sizes, a destination folder ID, and any selected replacement file ID to `POST /api/uploads`. Express authenticates the user, validates ownership and name conflicts, and reserves quota in PostgreSQL according to the rules below. It returns a server-generated upload ID, a fixed absolute upload URL, a short-lived one-use token scoped to the reservation and staging key, and the token expiry. The browser sends the raw file bytes with `PUT` to that URL, using `Authorization: Bearer <token>` and `Content-Type: application/octet-stream`; it does not send the session cookie. The deployed upload URL uses the dedicated Cloud Run service origin and a path outside `/api/*`, so the Pages Function does not proxy file bytes. Cloud Run atomically claims the token, counts actual bytes, and writes bounded chunks to a private R2 staging object only while the count remains within the reservation; use a single-object write for zero-byte and small files and multipart staging for larger files. `Content-Length` is optional and is never trusted as the byte count; reject early if it exceeds the reservation and enforce the limit while streaming. Abort staging on excess, disconnect, cancellation, or failure. Complete the staged R2 object only when the received byte count matches the reservation, then return `204 No Content`. The client calls the completion endpoint through `/api`; Express verifies the staged object and reservation, commits metadata referencing that same server-generated object key, then releases the reservation; no second object copy is made. Failed, cancelled, and expired uploads release reservations and clean staged objects. Per-file results allow other successful uploads to remain.
- **Upload-token security:** Treat the upload token and URL as bearer credentials. Give each token a short expiry, bind it to one reservation, account, staging key, and maximum byte count, and atomically allow only one request to claim it. Never expose R2 credentials. Cloud Run allows only the app origin and required upload method/headers through CORS. Retries require a newly issued token and fresh staging key; a claimed token cannot overwrite staged or committed content. After verification, the database commits the same unique object key as the file key; do not copy it to a second key, which would temporarily double storage.
- **Size and quota enforcement:** The client-reported size is untrusted, but is the maximum reserved for that upload. New-file reservations count their full byte ceiling toward both the 8,000,000,000-byte project cap and the 1,000,000,000-byte account quota. For replacement uploads, reserve the full new byte ceiling against the project cap because both objects coexist during transfer; reserve only the positive size increase against the account quota, allowing a same-size replacement when the account is full. Cloud Run rejects a known oversized Content-Length and independently counts streamed bytes. It writes only bounded chunks that fit within the reservation to a private staging object, aborts the write before storing excess bytes, and completes it only at the exact reserved size. Thus R2 staging data for active uploads is covered by existing reservations; the committed object replaces its reservation in quota accounting. No additional product-level per-file size limit is defined.
- **Download and preview:** `GET /api/files/{fileId}/content` retrieves bytes from the private bucket through the Express API after checking the session and ownership. The response supports inline display/playback for supported types or attachment download.
- **Caching:** Private file responses use `Cache-Control: private, no-cache` and an ETag. Conditional requests are authorized before returning `304 Not Modified`.
- **Duplicate names:** Name conflicts are case-insensitive across active files and folders in the same parent, while display capitalization is preserved. Upload conflicts let the client request replacement of an existing file or keep both by supplying a numbered name. Other create, rename, move, and restore conflicts return `409` and leave the current item unchanged so the user can choose another name.
- **Retry and cancellation behavior:** Failed files are identified individually and can be sent again. Resumable uploads are not part of the initial contract. Users can cancel a pending, streaming, or staged upload. Cancellation atomically marks its reservation cancelled; an active stream checks the state between chunks and aborts, and cleanup removes partial staging data. Completion and cancellation race through conditional status updates: whichever transition commits first wins, and a completed upload is never removed by a later cancellation.

#### Streaming upload request
- **Method and path:** `PUT /v1/uploads/{uploadId}/content` on the fixed upload service origin. The API returns the complete `uploadUrl`; clients must not construct the host or accept an upload URL from user input.
- **Authentication:** `Authorization: Bearer <one-use-upload-token>`. Do not send the browser session cookie or log the token or URL. The token is short-lived, bound to one upload ID, account, reservation, staging key, and byte ceiling, and atomically claimable once.
- **Body and headers:** Raw file bytes as `application/octet-stream`. The browser may omit `Content-Length`; the service counts bytes as it streams. It does not trust the declared content type or size for stored metadata or enforcement. Use a single-object write for zero-byte and small files, and multipart staging for larger files.
- **CORS:** Allow only configured app origins, the `PUT` method, and the `Authorization` and `Content-Type` request headers. Do not allow credentials. Handle the unauthenticated `OPTIONS` preflight only for those origins and headers.
- **Response:** `204 No Content` only after the exact reserved byte count has been streamed and the R2 staging object completed. Use the shared JSON error shape for failures: `400` invalid upload or byte count mismatch, `401` invalid or expired token, `409` token already claimed or cancelled, `413` actual bytes exceed the reservation, and `503` temporary storage failure. A disconnected, timed-out, cancelled, or failed stream aborts staging and releases the reservation; the client retries by requesting a fresh upload token and staging key. Configure the deployed streaming service for end-to-end HTTP/2 and use an h2c-capable container to avoid Cloud Run's 32 MiB HTTP/1 request limit; Cloud Run still enforces a 60-minute maximum request duration.

## 4. Shared errors and behavior
- **Error response format:** JSON: `{"error":{"code":"ERROR_CODE","message":"A user-safe explanation."}}`.
- **Validation errors:** Return `400` with a stable error code and safe field details that help correct the request.
- **Common status codes:** `200` for successful reads or updates; `201` for created resources; `204` for successful operations without a response body; `400` for invalid input; `401` for missing authentication; `403` for a failed CSRF check; `404` for missing or unowned resources; `409` for name or quota conflicts; `413` when a request exceeds a technical transfer limit; `429` when rate-limited; `503` for temporary upstream storage unavailability; and `500` for unexpected server failures.
- **Safe error details:** Never return stack traces, SQL details, secrets, password data, OTP values, session identifiers, or file contents in an error response. Do not reveal whether an email exists during password-reset requests.

### One-time codes
Generate an eight-digit numeric code using a cryptographically secure random generator. Codes expire after 10 minutes, are single use, and are stored only as a keyed HMAC; issuing a replacement code revokes the earlier pending code for that account and purpose. Five failed verification attempts revoke that code. Apply the endpoint rate limits below as additional account/IP controls.

### Rate limiting
Authentication and OTP endpoints use the PostgreSQL-backed `express-rate-limit` store described in `ARCHITECTURE.md`, so limits apply across Cloud Run instances. These are initial defaults; tune them only if verification shows legitimate users are blocked or abuse protection is inadequate.

- Failed password sign-in: 5 per 15 minutes per normalized email-plus-IP, and 100 per 24 hours per IP.
- Password-reset or account-deletion code sends: 3 per account per hour and 10 per IP per hour. Count all send requests, including requests for unknown accounts, while keeping the public response identical.
- Failed OTP verification: 5 per account and purpose per 15 minutes, and 30 per IP per 15 minutes.
- Count failed attempts only for sign-in and OTP verification. Use an HMAC-derived account key in counters rather than storing raw email. Return `429` with `Retry-After` when limited.

## 5. Versioning and compatibility
- The initial API uses `/api` without a version segment. Add explicit versioning if a later release needs incompatible changes.

## 6. External APIs and webhooks
- **Google OAuth:** CloudBox begins sign-in at `GET /api/auth/google`; Account Settings starts account linking through `POST /api/auth/google/link`. Both return through `GET /api/auth/google/callback` at the Pages origin. One-time state distinguishes the flow and binds linking to the initiating authenticated session and account. Google credentials and tokens are handled by the backend; they are not part of the client API contract. See `ARCHITECTURE.md` for the integration flow and security boundary.
- **Brevo transactional email:** The backend calls Brevo to deliver password-reset and account-deletion codes. Password-reset requests always return the same public response whether the email is unknown or delivery fails; record delivery failures internally. For an authenticated account-deletion flow, report delivery failure as a safe error. Provider credentials and provider-specific request payloads are not exposed through the client API.
- **Webhooks:** No inbound third-party webhooks are currently part of the API contract.

## 7. API decisions
- Upload cancellation is part of the MVP API contract; the atomic race behavior is defined under Retry and cancellation behavior.
- In-progress upload reservations count against both account and project quotas.
