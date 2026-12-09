# Design and UX Specification

## 1. Design direction

- **Product feel:** Calm and dependable, with a familiar, uncluttered file-manager feel.
- **Primary audience:** People organizing personal files across desktop and mobile browsers.
- **Design priorities:** Help users find files quickly, keep their location clear, and make file actions feel safe and predictable.
- **Scope:** Follow the product scope in `PRD.md` and the user workflows in `APP_FLOW.md`; keep design decisions within those approved behaviors.
- **Reference products / inspiration:** Samsung My Files is an interaction reference for showing file-type views above the user’s folder list. Use the information hierarchy as inspiration without copying Samsung’s branding or visual design.

## 2. Design principles

- **Keep navigation clear:** Show titles for virtual views and provide a back control inside folders; folder names do not need a large page heading.
- **Separate views from folders:** Make virtual type views visually distinct from the real folder hierarchy.
- **Protect user context:** Confirm destructive actions and preserve the user’s place when opening a preview or resolving a conflict.
- **Keep common actions clear:** Use familiar labels and show the result of each action near the affected item.

## 3. Visual foundations

- **Typography:** Use Inter with a sans-serif fallback, a consistent scale, and restrained weights (regular, medium, semibold). Use one clear page title; add a subtitle only when it provides necessary context. Do not repeat the title in supporting text or introduce decorative display fonts.
- **Color:** Follow the supplied Google Drive screenshots for the simple light and dark palette: neutral surfaces, pale blue selected states in light mode, and deep blue selected states in dark mode. Use blue for selection and key interactive states; keep type-view cards neutral and their icons mostly monochrome. Maintain readable contrast in both appearances without copying Drive branding.
- **Appearance preference:** The profile menu toggles light/dark appearance. Signed-in choices are saved to the account and restored across browsers and devices; signed-out choices stay local until email/password registration submits the selected appearance.
- **Spacing:** Use a consistent 8-point spacing scale and compact content gutters. Avoid excess page padding, oversized gaps, nested cards, and empty decorative space. Fit useful file content on screen without making the layout feel cramped.
- **Shape and elevation:** Use modest rounded corners, subtle borders, and minimal shadows. Reserve cards for content that needs grouping; keep the hierarchy clear through spacing and contrast rather than stacked cards.
- **Icons and imagery:** Use one consistent line-icon family (Lucide style), with consistent sizing and stroke weight. Keep icons neutral by default; use the blue accent for selected or active states. Do not mix emoji, filled glyphs, and unrelated icon styles. Use file thumbnails only when they help identify image or video content.
- **Responsive behavior:** Preserve the same content hierarchy on desktop and mobile. Use a desktop sidebar and mobile bottom navigation plus drawer; keep category cards compact and adapt their layout to the available width so file and folder content remains easy to scan without wasting space. At widths up to 1100 CSS pixels, use a three-column type-view grid; on mobile, keep all five cards compact with each count beneath its label. Labels must wrap without overlapping adjacent cards at 200% zoom or enlarged text.
- **Authentication on mobile:** Omit the desktop promotional tagline and panel so the brand header leads directly into the form. Let forms flow and scroll when the on-screen keyboard or enlarged text reduces available height. Use concise placeholders with leading email, lock, or key icons and visually hidden accessible labels, use at least 16px input text on narrow screens to prevent browser focus zoom, preserve safe-area padding, and keep interactive touch targets at least 44px high.

On mobile, use a bottom navigation bar for My Files and Favorites. Put Recent, Trash, and a storage-usage meter in the navigation drawer; open Account from the top-bar avatar. On desktop, put My Files, Recent, Favorites, and Trash in the sidebar, with the storage-usage meter at its bottom; open Account from the top-bar avatar on both layouts.

Use Tailwind CSS utilities for component styling and keep `client/src/index.css` for shared base rules and global design tokens. Prefer reusable design tokens and shared components. Keep typography, spacing, icon sizing, buttons, fields, dialogs, list rows, and feedback patterns consistent across screens. Align content to a clear grid. Avoid visual clutter, unnecessary subtitles, excessive padding, one-off styles, and duplicate components.

## 4. Components and patterns

| Component / pattern | Purpose                                             | Relevant behavior / variants                                                                                                                                                                                 |
| ------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type view grid      | Quick entry to built-in file-type views on My Files | Fixed Photos, Documents, Videos, Audio, and Others views; these are filters, not editable folders. Others contains files outside the other views.                                                            |
| Type view tabs      | Narrow an aggregate type view                       | Only Documents has tabs: All, Word documents (DOC/DOCX), PDFs (PDF), spreadsheets (XLS/XLSX/CSV), and presentations (PPT/PPTX). Photos, Videos, Audio, and Others show matching files directly without tabs. |
| File display        | Browse files and folders                            | Default to a compact list; offer a grid option and remember the user’s selected view in the current browser only.                                                                                            |
| Toast feedback      | Brief confirmation for a simple successful action   | Success notices dismiss after seven seconds. Errors stay visible beside the relevant action with a recovery step; decision dialogs remain open until the user chooses an action.                                |

## 5. Screen-specific guidance

### My Files and type views

- **Purpose:** Give users a clear overview of built-in type views and their real folder hierarchy.
- **Layout and hierarchy:** Place the fixed type view grid above the regular folder list. Pinned folders appear at the top of the regular folder list. Inside a type view, show its tabs above the matching files. Keep virtual-view titles visible; omit the visible My Files root title and show a back button instead of a breadcrumb when browsing nested folders.
- **Creation action:** Use a floating plus button aligned to the content's right edge on desktop and tablet, and above the bottom navigation on mobile. It opens folder creation for the current folder; add Upload file to its actions when upload support is implemented. Hide it in virtual type views, which are not folder destinations.
- **Navigation:** Pair consistent line icons with My Files, Recent, Favorites, and Trash wherever those destinations appear. On mobile, keep My Files and Favorites in the bottom navigation bar; put Recent, Trash, and storage usage in the drawer. On desktop, place My Files, Recent, Favorites, and Trash in the sidebar, with storage usage at the bottom. The top-bar avatar opens Account on both layouts.
- **Primary action:** Open a type view or regular folder; the floating plus opens folder creation for the current real folder. Upload actions, when implemented, target a selected real folder.
- **Header:** Include the global “Search in CloudBox” field in the top bar, matching the Figma layout. Search behavior is tracked in Task 4.1.
- **Folder controls:** Keep the parent back button and grid/list toggle on one horizontal row in nested folders. Keep the drive viewport fixed while folder rows scroll independently, leaving the file-type cards and view toggle stationary. Let the folder list fit short contents and cap its height before it scrolls. In move pickers, open at the My Files root and show its folders immediately. Selecting a folder navigates into it; show the open folder's name and a back arrow to its parent, without a separate destination label or breadcrumb.
- **Folder actions:** Keep Rename and Move in a three-dot menu on each folder row so the list stays compact; the menu must work with keyboard and pointer input. Move opens a wider folder picker at the My Files root. The open folder is the destination; disable Move here when it matches the item's current parent. Exclude the moved folder and its descendants. Use the same picker for file moves, without folder-cycle exclusions. Use Cancel instead of a close icon in dialogs.
- **Visual details:** Make the distinction between virtual type views and real folders understandable. File actions in a type view operate on the same file in its original folder. Do not present type views as renameable, movable, or deletable folders.
- **Responsive changes:** Use compact type-view cards that adapt to narrow widths without horizontal scrolling; keep the folder list readable and preserve access to primary navigation.
- **Related flow:** J-02, J-03 in `APP_FLOW.md`.

### File preview and playback

- **Purpose:** Let users inspect supported images and PDFs or play supported audio and video without losing their place in the file list.
- **Layout and hierarchy:** Use a full-screen viewer on desktop and mobile. Keep a compact top bar with Back, the file name, and Download; center the image or document in the remaining space.
- **Controls:** Provide Previous and Next to move through files in the current list. Audio and video use basic Play/Pause controls and native playback controls.
- **Responsive changes:** Keep viewer content within the available viewport on narrow screens and preserve access to Back and file navigation.
- **Related flow:** J-03 in `APP_FLOW.md`.

## 6. Interaction and UI states

- **Interactive states:** Show visible hover and pressed feedback, a clear selected state, and a high-contrast keyboard focus ring. Disable unavailable actions and explain why when it is not obvious.
- **Operation feedback:** Show a brief toast after a simple successful action, such as rename, move, favorite, or pin. Keep upload results in the upload panel so each file’s outcome and retry action remain available.
- **Validation and errors:** Show validation and operation errors near the relevant field or action, explain what happened, and provide a recovery step when possible. Transient notices and recoverable action feedback clear after seven seconds; errors that block a screen and offer a Retry action stay until the user retries. Confirmation dialogs stay open until the user chooses an action.
- **Empty states:** Use a relevant simple icon with one short line of explanatory text. Keep empty states compact and avoid large illustrations or lengthy copy.
- **Confirmation:** Use a focused confirmation dialog for moving items to Trash, permanent deletion, and account deletion. State what will happen and whether it can be undone; offer a clear cancel action.

## 7. Accessibility

These are baseline practices, not a claim of conformance to a specific accessibility standard. Treat accessibility as a product requirement, not an optional visual enhancement.

- Use semantic structure and meaningful labels.
- Ensure keyboard access and visible focus.
- Maintain readable contrast and do not rely on color alone.
- Provide appropriate alternative text and accessible names.
- Respect reduced-motion preferences where animation is used.
- Ensure interactive controls work with relevant assistive technologies.

## 8. Content guidelines

- **Tone and terminology:** Use a plain, direct, helpful voice. Prefer consistent labels such as My Files, Recent, Favorites, and Trash; avoid playful or overly technical wording.
- **Labels and messages:** Use short action labels that start with a verb. Keep file and folder names as entered by the user.
- **Dates, numbers, and localization:** Format dates and numbers using the browser locale. Show storage sizes in decimal units to match the quota values.
- **Errors:** Use plain language, identify the affected item or field when possible, and give the next useful action. Keep technical details out of user-facing messages.
