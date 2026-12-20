# Application Flow

## 1. Purpose
Expand the user-goal summaries from `PRD.md` into meaningful workflows when navigation, decisions, access, or recovery need detail. Reuse the same journey IDs. Focus on user and system steps—not repeating functional requirements or acceptance criteria, and not visual styling (see `DESIGN.md`). Avoid documenting every small interaction.

## 2. Navigation map

This map summarizes the current destinations and major transitions; it is not a URL route specification.

```text
Signed out
  ├── Register ── successful account creation ──> My Files
  ├── Sign in (email/password or Google) ───────> My Files
  └── Forgot password ── request + enter code ──> Set new password ──> My Files

Signed in
  ├── My Files
  │   ├── Type views grid: Photos, Documents, Videos, Audio, Others
  │   │   └── Type view ── All / format tabs ──> matching files
  │   └── Regular folders ── nested folder contents
  ├── Recent
  ├── Favorites
  ├── Appearance preference (profile menu)
  ├── Trash
  └── Account
      ├── Change password
      ├── Sign out
      └── Delete account
```

The type views are fixed virtual views, not real folders. Each gathers matching files from across the account. A file remains in its original folder and is not duplicated. Users can manage files from a type view; actions apply to the same file in its original location. Type views cannot themselves be renamed, moved, or deleted. Documents has All, Word documents (DOC/DOCX), PDFs (PDF), spreadsheets (XLS/XLSX/CSV), and presentations (PPT/PPTX) tabs. Photos, Videos, Audio, and Others show matching files directly without tabs. Others contains files that do not fit Photos, Documents, Videos, or Audio.

On mobile, My Files and Favorites are in the bottom navigation bar; Recent and Trash are in the navigation drawer, which also shows a storage-usage meter. On desktop, the sidebar contains My Files, Recent, Favorites, and Trash, with the storage-usage meter at the bottom. Account actions are opened from the top-bar avatar on both layouts.

My Files presents the type view grid above the user's regular folders. Each new account starts with one real folder named My Folder. Users can create folders at the My Files root or open a folder to create a subfolder. Uploads can target My Files root or any selected folder, but not a type view.

## 3. Main journeys
Describe the main user goals and important alternate paths. Use the same format for each journey, omitting fields that genuinely do not apply.

### J-01 — Access an account
- **Actor / role:** Visitor or signed-in user
- **Entry point:** Sign-in, registration, or Account
- **Preconditions / access:** Sign-in and registration begin while signed out. Password reset and password change are available to email-and-password accounts; account actions require a signed-in user.
- **Steps:**
  1. The visitor registers with email and password plus a matching password confirmation, or signs in with email and password or Google. A new Google identity can create an account only when its verified email is not already in use.
  2. On registration, CloudBox creates the account and its My Folder starter folder. On successful authentication, CloudBox opens My Files.
  3. A user who forgot their password enters an email and requests a recovery code. CloudBox shows the same confirmation whether or not that address can use password sign-in. The same page then offers a six-digit code field beneath the prefilled email; after entering the code, the user continues to a separate page to enter and confirm a new password. On success, CloudBox signs the user in and opens My Files.
  4. From the profile menu, a signed-in user can choose light or dark appearance; CloudBox saves the choice to the account and restores it on other browsers and devices. From Account Settings, a signed-in user can change their password after confirming the current password, or link Google by completing Google authorization. Account Settings shows the verified email for the connected Google identity. Linking preserves the CloudBox account email and does not merge accounts based on a matching email.
  5. A signed-in user can sign out or begin account deletion; deletion requires confirmation and a one-time email code before CloudBox removes the account and associated content.
- **Success outcome:** The user reaches their private CloudBox space, completes an account action, or returns to the signed-out experience after sign-out or account deletion. A successful password reset also signs the user in and opens My Files.
- **Failure and recovery:** Invalid credentials, registration validation errors (including a password confirmation mismatch), Google cancellation/provider errors, a Google identity already linked to another account, or OTP errors are shown with a way to retry or return to Account Settings or sign-in. If a Google identity's verified email already belongs to an email-and-password account, the user signs in with that account and links Google from Account Settings. Password-reset requests do not reveal whether an email is registered, including when email delivery fails. An invalid, expired, or exhausted reset code cannot authorize a password change. Failed account deletion does not claim success or sign the user out.
- **Related requirements:** F-01, F-24, F-25, F-26, F-27, F-29, F-30

### J-02 — Store and organize files
- **Actor / role:** Signed-in user
- **Entry point:** My Files or an open folder
- **Preconditions / access:** The user is signed in and chooses My Files root or an existing starter or user-created destination folder.
- **Steps:**
  1. The user opens a folder or creates a nested folder.
  2. The user uploads one or more files to the selected folder. The upload activity panel shows files in selected order and can be collapsed and reopened without interrupting transfers.
  3. Active files show a spinner; successful files show a check and clear after three seconds. Failed and cancelled files remain visible in the panel. A failed row offers Retry, which restarts only that file and preserves successful uploads.
  4. CloudBox identifies name conflicts and lets the user replace an existing file or keep both with a numbered name.
  5. The user can rename or move files and folders, and move folders through the regular folder hierarchy.
- **Success outcome:** Files and folders are stored in the selected hierarchy, and uploaded files also appear in applicable type views.
- **Failure and recovery:** Files that fail upload are identified individually and can be retried. Successful files remain. Folder or file name conflicts can be resolved without restarting rename or move. A folder cannot be moved into itself or a descendant.
- **Related requirements:** F-02, F-03, F-05, F-06, F-07, F-08, F-17, F-18, F-19, F-20

### J-03 — Find and use files
- **Actor / role:** Signed-in user
- **Entry point:** My Files, a type view, Recent, Favorites, or search
- **Preconditions / access:** The requested content belongs to the signed-in account.
- **Steps:**
  1. The user browses regular folders, opens a type view, Recent, or Favorites, or searches by name across active files and folders in the account. Search results show the containing folder so the user can identify each item location. Trash items are excluded from ordinary search.
  2. In Documents, the user selects All or a format tab to narrow the matching files. Photos, Videos, and Audio display their matching files directly.
  3. The user can favorite or manage a file from a type view. Rename, move, or delete actions affect the underlying file and its original folder; deletion moves it to Trash. From any file or folder actions menu, Details shows file type and size or the recursive count of descendant files and folders, along with dates and the item's parent location.
  4. The user previews supported images or PDFs, opens audio or video in the shared preview, or downloads a file. On touch screens, a horizontal swipe moves to the previous or next file. The audio preview provides play/pause, seeking, elapsed and total time, and volume controls; video playback uses the browser controls.
- **Success outcome:** The user finds and uses the stored file without creating a duplicate through type browsing.
- **Failure and recovery:** Empty views and no-result searches explain that there are no matches. Unsupported formats remain visible in All and can still be downloaded. Missing or inaccessible files show an error and return the user to a safe file view.
- **Related requirements:** F-04, F-11, F-12, F-13, F-15, F-17, F-18, F-28, F-31

### J-04 — Recover or remove content
- **Actor / role:** Signed-in user
- **Entry point:** A file or folder action, or Trash
- **Preconditions / access:** The item belongs to the signed-in user.
- **Steps:**
  1. The user moves a file or folder to Trash directly from its actions menu. CloudBox shows a brief status toast after success; failed moves show a recoverable error.
  2. In Trash, the user can restore one item or choose Restore all. Restore all restores eligible items immediately; items with name conflicts or other failures remain in Trash, and CloudBox summarizes the result.
  3. The user can permanently delete an individual item after confirmation, or choose Empty Trash and confirm to permanently delete all listed items, including the contents of trashed folders.
  4. If an individual restore conflicts with an existing name, the user chooses another name; the item remains in Trash until restoration succeeds.
- **Success outcome:** The item is restored with its folder contents, or permanently removed and its storage freed.
- **Failure and recovery:** Failed restoration leaves the item in Trash. Restore all reports conflicts and other failures while allowing successful restores to complete. Trash items past 30 days are permanently deleted.
- **Related requirements:** F-09, F-10, F-21, F-23

### J-05 — Manage storage
- **Actor / role:** Signed-in user
- **Entry point:** Storage-usage meter in the mobile drawer or desktop sidebar
- **Preconditions / access:** The user is signed in.
- **Steps:**
  1. The user checks used and remaining account storage.
- **Success outcome:** The user understands how much of their account storage is used and remains available.
- **Related requirements:** F-16

## 4. Screen and route inventory
List destinations where they clarify application structure or access boundaries beyond the journeys.

| Screen / destination | Purpose | Who can access it | Related journeys |
|---|---|---|---|
| Sign in / Register | Authenticate or create an account | Signed-out visitor | J-01 |
| Password reset | Request OTP and set a new password | Signed-out email/password user | J-01 |
| My Files | Show type view grid and regular folders | Signed-in user | J-02, J-03 |
| Regular folder contents | Browse and organize a folder's contents | Signed-in user | J-02, J-03 |
| Type view | Browse aggregated files by type and format tab | Signed-in user | J-03 |
| Recent | Access recently uploaded or modified files | Signed-in user | J-03 |
| Favorites | Quickly access favorited files | Signed-in user | J-03 |
| Trash | Restore or permanently delete items | Signed-in user | J-04 |
| Account Settings | Manage account actions and link Google sign-in | Signed-in user; Google linking is available to email-and-password accounts | J-01 |

## 5. Shared states and edge cases
Document states that materially affect the user experience or recovery. Presentation details belong in `DESIGN.md`.
- **Loading:** Show progress while folder contents, type results, search, and file operations are loading; preserve the selected destination during upload.
- **Empty:** A new account has My Folder. An empty folder, type view, Favorites, Trash, or search result has a useful empty state and an appropriate next action.
- **Success / confirmation:** Show a brief toast for simple successful actions such as rename, move, and favorite. Account flows show completion in their resulting screen. Destructive actions use their confirmation flow before they happen.
- **Error:** Show errors beside the relevant field or action, identify what failed, and offer a safe retry or return path. Do not rely on a disappearing toast for errors.
- **Unauthorized / unavailable:** Protected destinations require a valid session. Expired sessions return the user to sign-in; inaccessible or missing files are not exposed.
- **Destructive action:** Moving to Trash happens immediately and shows a brief status toast. Permanent deletion and account deletion require confirmation that recovery is not possible.
- **Upload results:** Keep each file's success, failure, or cancelled state visible in the upload panel. Preserve successful uploads; provide retry for failed files and cancellation for pending or active uploads. A cancellation racing with completion takes effect only if its state transition wins before completion commits.

## 6. Flow rules
- Successful registration, sign-in, and password reset lead to My Files. Registration requires matching password and confirmation values; password confirmation is not sent to the API.
- My Files is the signed-in landing destination. Its type views are above the regular folder list.
- Recent is a separate signed-in destination listing files uploaded or modified recently; it does not change their original folder locations.
- Type views and format tabs filter the same underlying files; they do not change storage location. File actions apply to the original item and its original folder relationship unless the action explicitly moves or trashes it.
- Uploads require an explicitly selected destination: My Files root or a real folder. Type views are not upload destinations.
- Protected destinations and operations require a valid session. Signing out clears only the current device's session and returns it to the signed-out experience; account deletion invalidates all sessions. Viewing active sessions and remotely signing out individual devices are deferred beyond MVP.
- Confirm before abandoning a destructive action; failed rename, move, restore, and upload operations should preserve enough context for correction or retry.
