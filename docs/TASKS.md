# Implementation Tasks

## How to use this plan

- Group related tasks under milestone headings. This plan uses stable `M#` milestone IDs and `Task n.n` task IDs; keep these IDs stable when titles change.
- Check off an item only after it is complete and verified where applicable. A task is complete when all checklist items are checked.
- Work on one task or a small group of related tasks at a time. A branch can group a cohesive feature; branches are not needed for every task.
- Implement tasks in dependency order; follow the listed order when dependencies do not require another sequence.
- Before coding, review the relevant requirements and design documents under `docs/`, along with applicable repository instructions.
- If the code changes a product requirement or how the app is designed, update the relevant documentation.
- Current state: M1–M4 implementation and preview-safety verification are complete. M5 reliability, security, capacity, and deployment verification remains open.

The plan spans five-six weeks, including planning and implementation. Milestone week ranges are estimates; adjust scope if the work no longer fits.

## M1 — Project foundation is ready (Weeks 1)

### Task 1.1 — Project planning and requirements

- [x] Define and document the problem, target users, project goals, MVP scope, constraints, and out-of-scope features in PRD.md.
- [x] Define the main user journeys and clear acceptance criteria for the core requirements.

### Task 1.2 — Design and prototype the core UI

- [x] Design screens in Figma or another suitable design tool for signed-out pages, My Files, folders, type views, Trash, and account settings.
- [x] Prototype key interactions and states, including upload, name conflicts, restore conflicts, previews, empty states, loading, success, and errors.
- [x] Add desktop, tablet, and mobile layouts for the core screens.

### Task 1.3 — Set up the development workspace and client

- [x] Prepare the tools needed to develop and run CloudBox.
- [x] Organize the project into client, server, and documentation areas.
- [x] Set up version control so the main app stays stable and changes are easy to review.
- [x] Build the client app and verify it runs locally.
- [x] Add code checks and common commands for client development.

### Task 1.4 — Set up the server and local database

- [x] Prepare the tools needed to run the local database.
- [x] Create the server and verify it starts locally.
- [x] Run the local database with data that persists between runs.
- [x] Add code checks and common commands for server development.
- [x] Keep local credentials out of source control and document the settings developers need.
- [x] Confirm local credentials are excluded from source control.

### Task 1.5 — Document and verify local setup

- [x] Document how to prepare the local app and database and start CloudBox.
- [x] Verify a fresh copy of the project can follow the setup guide without deployed services or local credentials.
- [x] Keep real sign-in and email-service credentials out of documentation and source control.

### Task 1.6 — Set up the database structure

- [x] Add the account, verification-code, and upload data models described in `SCHEMA.md`.
- [x] Add the approved relationships and data rules from `SCHEMA.md`.
- [x] Keep users securely signed in and support verification codes.
- [x] Set up the initial database locally.
- [x] Confirm the stored data follows the requirements in `SCHEMA.md`.

### Task 1.7 — Add account initialization and test data

- [x] Create a My Folder for every new account.
- [x] Add safe sample data for local development, separate from real accounts.
- [x] Set up a separate test database and document how to reset it.
- [x] Confirm a fresh database can be set up from scratch and sample data does not appear in production.

## M2 — Users can sign in and manage folders (Weeks 2)

### Task 2.1 — Build registration and sign-in screens

- [x] Build email/password registration and sign-in forms.
- [x] Require matching password confirmation during registration.
- [x] Add client-side feedback for required fields and invalid input.
- [x] Show safe error and loading states without losing entered form data unnecessarily.

### Task 2.2 — Implement email/password authentication

- [x] Implement registration, sign-in, checking who is signed in, and sign-out.
- [x] Protect account passwords; never store or log them as plain text.
- [x] Keep users signed in securely and end sign-in after they sign out or delete their account.
- [x] Allow sign-in on multiple devices; signing out affects only the current device.
- [x] Return safe errors for invalid credentials and duplicate account registration.

### Task 2.3 — Protect signed-in routes and account data

- [x] Require sign-in for protected features and reject access to another user's items.
- [x] Protect account changes and keep each user's files and folders private.
- [x] Ensure users cannot open another account's files by editing a link or request.
- [x] Route deployed sign-in and data requests through the approved secure site.

### Task 2.4 — Configure Google sign-in for local development

- [x] Configure Google sign-in for local development and the deployed app (developer confirmed local Google sign-in works).
- [x] Document required local settings without adding real credentials to the project.
- [x] Document how the developer configures local credentials outside the repository.

### Task 2.5 — Implement Google sign-in and account linking behavior

- [x] Let users sign in with Google and connect Google to an existing account.
- [x] From Account Settings, let a signed-in user start Google linking without re-entering their password.
- [x] Keep Google linking tied to the account that started it; never link accounts based only on matching email addresses.
- [x] Prevent a Google identity from being linked to more than one CloudBox account.
- [x] Handle cancellation and provider errors safely and return the user to Account Settings with a recoverable outcome.

### Task 2.6 — Send and verify password-reset codes

- [x] Configure local email delivery and verify code delivery (confirmed by the developer).
- [x] Send password-reset codes to eligible registered accounts.
- [x] Expire and safely consume verification codes; limit repeated requests and guesses.
- [x] Return the same public response whether or not an email is registered.
- [x] Keep code entry on the recovery page, beneath the prefilled email.
- [x] Require a successfully verified code before allowing a password reset; do not expose reset credentials in the URL.

### Task 2.7 — Complete password reset and password change

- [x] Use a separate new-password page with matching confirmation after code verification.
- [x] Complete the password change only through the verified recovery flow, then sign the user in.
- [x] Take the user to My Files after a successful reset.
- [x] Let a signed-in user change a password after confirming their current password.
- [x] Show clear success and recoverable failure states.

### Task 2.8 — Delete an account with email verification

- [x] Send an account-deletion code to the registered email.
- [x] Require a valid, unexpired code before deleting the account and its data.
- [x] Sign the user out on all devices after successful deletion.
- [x] Confirm deletion failures do not claim success or leave the user in a misleading signed-in state.

### Task 2.9 — Build the signed-in app shell

- [x] Apply the reviewed designs as client screens and flows are implemented across the client tasks; keep visual guidance in DESIGN.md and user journeys in APP_FLOW.md.
- [x] Build the main responsive layout and navigation from the approved design.
- [x] Check who is signed in and send signed-out users to the sign-in page.
- [x] Add shell-level loading, empty, and error handling.

### Task 2.10 — Plan and build folder creation

- [x] Define and implement folder creation, including input rules, access checks, and clear failure responses.
- [x] Document and verify folder-creation behavior.

### Task 2.11 — Create folders and navigate the hierarchy

- [x] Implement folder creation at the account root and beneath an owned folder.
- [x] Build folder listings and nested-folder navigation.
- [x] Handle empty folders and inaccessible or missing folders.
- [x] Preserve file and folder hierarchy when browsing.

### Task 2.12 — Rename and move folders

- [x] Implement folder rename with name-conflict feedback that lets the user retry.
- [x] Implement moving a folder to another owned destination.
- [x] Prevent moving a folder into itself or anywhere inside it.
- [x] Keep the folder's contents together after a successful move.

### Task 2.13 — Persist appearance preference

- [x] Let users choose light or dark appearance and remember that choice.
- [x] Apply the saved preference after sign-in and keep it across devices.
- [x] Preserve the selected appearance during registration.
- [x] Verify the default and saved preference behavior.

### Task 2.14 — Harden repeated actions and enlarged layouts

- [x] Prevent repeated clicks from submitting authentication, recovery, account, folder, sign-out, and appearance actions more than once.
- [x] Reflow type-view cards at constrained widths and wrap labels at enlarged text/zoom sizes.
- [x] Compact mobile authentication spacing, preserve dynamic viewport scrolling, and enlarge form touch targets.
- [x] Ensure repeated code requests leave only one valid code for each account and purpose.
- [x] Verify that simultaneous requests do not create duplicate folders, codes, or account-deletion actions.
- [x] Run the server integration checks.
- [x] Verify registration with the on-screen keyboard, 200% text zoom, and a 320px-wide mobile screen; verify the drive at 200% zoom and 320px-wide mobile screen.

## M3 — Files can be stored, managed, and recovered (Complete; Week 3)

### Task 3.1 — Store uploaded files

- [x] Configure local object storage and keep storage credentials out of the client and source control.
- [x] Upload files to the selected folder while enforcing account and project storage limits, including simultaneous reservations.
- [x] Verify staged object size and content type before saving metadata; keep file contents and metadata consistent across success, failure, and cancellation.
- [x] Support large uploads with streaming multipart storage and recover interrupted uploads through cancellation, expiry, and retry.
- [x] Validate upload names, sizes, replacement IDs, content type hints, and actual byte counts as untrusted input.
- [x] Clean up abandoned uploads and release reserved space automatically, including incomplete multipart uploads after process interruption.

### Task 3.2 — Build the upload interface and per-file results

- [x] Let the user select multiple files after choosing My Files root or a real folder destination.
- [x] Show queued, active, uploaded, failed, and cancelled states for each file; allow the panel to collapse and reopen without interrupting transfers; clear successful rows after three seconds.
- [x] Keep successful uploads when another selected file fails.
- [x] Let the user retry failed files without restarting successful uploads.
- [x] Let the user cancel a pending or active upload; show the cancelled result and safely handle a race with completion.

### Task 3.3 — Handle duplicate names during upload

- [x] Detect a matching active name in the destination folder.
- [x] Let the user replace an existing file or keep both with a numbered name.
- [x] Replace file content safely without creating duplicate items or partial data.
- [x] Allow a trashed name to be reused and report each failed file clearly.

### Task 3.4 — Rename and move files

- [x] Implement file rename with conflict feedback that lets the user retry.
- [x] Implement moving a file to another owned folder.
- [x] Preserve file contents if the operation conflicts or fails.
- [x] Verify users cannot rename or move another account's file.

### Task 3.5 — Move files and folders to Trash

- [x] Move a file or folder to Trash without a confirmation dialog; show a brief status toast after success and a recoverable error if it fails.
- [x] Move a file or folder to Trash; keep a folder's contents together.
- [x] List trashed items without showing the contents of a trashed folder separately.
- [x] Count files in Trash toward used storage until they are permanently deleted.

### Task 3.6 — Restore items and resolve name conflicts

- [x] Restore files and folders to where they were; restore a folder with its contents.
- [x] If a name is already taken, let the user choose another name and continue restoring.
- [x] Keep the item in Trash unless restoration succeeds.
- [x] Add Restore all; leave conflicting or failed items in Trash and summarize the results.

### Task 3.7 — Delete items permanently and track storage

- [x] Permanently delete a trashed item or folder after confirmation.
- [x] Add Empty Trash with confirmation and report partial failures while keeping failed items in Trash.
- [x] Make permanent file and account deletion recoverable across database and object-storage failures so files are not orphaned or left with missing bytes.
- [x] Delete items automatically after 30 days in Trash.
- [x] Show users how much storage they have used and how much is available.
- [x] Stop counting permanently deleted files toward storage usage.
- [x] Implement automatic deletion of 30-day-old Trash items through the maintenance worker.

## M4 — Users can browse, preview, and access files (Verification open; Week 4)

### Task 4.1 — Build file listings, search, and sorting

- [x] Show the signed-in user's files and folders, and search by name across their account.
- [x] Show where each search result is located and keep Trash out of regular results.
- [x] Let users sort files by name, date, size, or type.
- [x] Handle empty results and invalid searches clearly.

### Task 4.2 — Browse files by type

- [x] Build Photos, Documents, Videos, Audio, and Others from the user's existing files.
- [x] Add the approved document format tabs and place other unclassified files in Others.
- [x] Show previews only for supported, verified file types.
- [x] Keep files in their original folders when they appear in a type view.
- [x] Let users take supported file actions from a type view.

### Task 4.3 — Add file Favorites and Recent files

- [x] Add and remove file favorites.
- [x] Surface recently uploaded or modified files on the Recent page.
- [x] Scope favorites and Recent results to the signed-in account.
- [x] Keep Favorites and Recent consistent with My Files.

### Task 4.4 — Add grid and list views

- [x] Let users switch folder listings between grid and list views.
- [x] Keep the selected view while browsing.
- [x] Add grid and list views for supported file listings.
- [x] Preserve clear controls and usable layouts at supported screen sizes.

### Task 4.5 — Download files securely

- [x] Let users download any file stored in CloudBox.
- [x] Keep files private so a user cannot access another account's files.

### Task 4.6 — Preview and play supported formats

- [x] Preview JPG, PNG, WebP, and PDF files.
- [x] Play MP3 files with CloudBox playback controls; retain browser controls for MP4 and WebM.
- [x] Verify preview delivery is limited to supported, safely detected file types.
- [x] Show a useful fallback for files without an in-browser preview.
- [x] Support horizontal touch swipes between files in the shared preview.
- [x] Show file metadata and the recursive total of descendant files and folders, plus location, from item actions menus.
- [x] Provide audio play/pause, seeking, elapsed/duration, and volume controls.
- [x] Verify audio loading, seeking, volume, end-of-track behavior, and playback errors with a real MP3 on desktop and mobile.

### Task 4.7 — Keep cached files current

- [x] Load unchanged private files efficiently without showing stale or unauthorized content.

### Task 4.8 — Complete responsive behavior and accessibility

- [x] Complete responsive layouts for core flows across desktop, tablet, and mobile browsers.
- [x] Ensure core tasks are keyboard-operable with clear labels, visible focus, and readable contrast.
- [x] Check operation feedback, empty states, validation, and recoverable errors.
- [x] Match destructive confirmations to approved behavior and wording.

## M5 — CloudBox is verified and ready to deploy (Week 5)

### Task 5.1 — Verify security, reliability, and capacity

- [x] Run automated checks for expected behavior, access control, and failure cases.
- [x] Review account privacy, input validation, rate limits, and secret handling.
- [x] Verify users cannot access another account's files through any file action.
- [x] Verify unsupported uploads are handled safely.
- [x] Verify concurrent uploads respect storage limits and abandoned uploads are cleaned up.
- [x] Manually check the main journeys and responsive behavior.

The full server suite passes: 6 test files and 26 tests, including real Argon2id hashing through WebAssembly, compatibility checks against a native-library hash fixture, and Cloud Run origin-secret checks. The client audit is clean after patch-level dependency updates. The server audit still reports four high-severity advisories in the Prisma 7.10.1 toolchain dependency chain (`effect` and `mysql2`); npm's available Prisma fix is a major upgrade and needs compatibility review.

### Task 5.2 — Select deployment providers and finalize documentation

- [x] Select production hosting, database, and private object-storage providers: Cloudflare Pages, Cloud Run, Neon Postgres, and private Cloudflare R2 (ADR-12).
- [x] Record the deployed Pages hostname and production Google OAuth callback URL.
- [x] Compare the 8 GB project storage cap with R2's 10 GB-month Free allowance; document Neon, Cloud Run, large-upload, and transfer limits.
- [x] Create the CloudBox Neon project and apply the checked-in Prisma migrations; verify Prisma access through the scoped pooled application role.
- [ ] Verify measured demo traffic and large uploads against deployed provider limits, and confirm the selected region and expected egress cost.
- [ ] Verify the deployed object store has public access disabled before serving user files.
- [ ] Restrict the deployed portfolio demo to the owner and invited reviewers through an access gate; retain normal registration for local development and keep application authentication enabled behind the gate.
- [ ] Deploy CloudBox and configure Google sign-in and required credentials outside the repository.
- [ ] Confirm a reviewer can follow the README and understand how the app works.

## Release checklist

- [ ] Requirements agreed for this release are implemented and verified.
- [ ] Relevant automated tests pass; checks that could not be run are reported.
- [ ] Linting, type checks, and production build pass where configured.
- [ ] Authorization, validation, error handling, and privacy have been reviewed.
- [ ] Relevant loading, empty, success, and error states are handled.
- [ ] Setup instructions and database changes are documented.
- [ ] Deployment and recovery steps are understood where applicable.

## Decisions and deferred work

- **Settled for implementation:** Account security and recovery; upload limits and failure handling; file classification and previews; Trash and restore behavior; private demo deployment. See the technical docs for implementation details.
- **Before deployment:** Validate provisional provider capacity and decide backup and restore coverage from the remaining open questions in `ARCHITECTURE.md`.
