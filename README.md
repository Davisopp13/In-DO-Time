# In DO Time 4.0
Dedicated private cloud release. Sign in with the configured owner account. The app uses an existing owner-restricted Supabase schema. Creating a board is explicit. Import personal project summaries later from the separate Mac launcher.

Run npm ci and npm run build with Node 24. Configure the exact production HTTPS origin, Supabase URL, publishable key and a random 32-byte hex session key in server settings. Observations ingestion requires its own bearer secret and server-only database key. Keep credentials out of Git. The observations route accepts writes only. The board route uses user-scoped authorization. Production releases use a dedicated Vercel project and explicit deployment.

### Public site icons

The signed-in board requests icons for visible cards using a saved public website URL. Only the owner-authorized cloud action can look up a matching stored project. It checks the HTTPS origin root, linked JSON or webmanifest, Apple touch icons and site icons. Use the canonical site address. Redirects, off-origin assets, credentials and private addresses are rejected. Only bounded raster images are decoded and re-encoded. Empty or unsupported sites retain their type symbol.

Results are transient, separate from board data. A warm server can reuse icons for 24 hours and misses for 15 minutes. A changed origin triggers fresh discovery when the project appears. Run the offline checks with Node 24 using `node --test tests/siteIcon.mjs`.

### Unsaved briefs and activity

Unsaved text and optional links stay in the open form. Cancel a discard prompt to continue editing. Saving clears the form after the board accepts the update. Session lock and sign-out still clear private content. Save before leaving the browser, since mobile browsers can terminate a page without a navigation warning.

For regression checks use an isolated sample board on desktop and phone. Enter a brief, cancel dismissal via backdrop, Close, Escape and another tab, and verify the text remains. Check a link alone, an explicitly discarded entry, a failed save, and a successful save followed by closing and reopening the project. Only the successful entry should appear once.

### Project Links

Choose Links on a card or its Overview. Use Add links or Edit links, then Save links. Open site stays separate. The GitHub repository, branch name, Vercel project or Cloudflare Pages/Workers dashboard and Supabase project root are optional owner-only fields. Existing website and resource or model addresses remain in their original fields. Use the project root, without access tokens, query parameters or fragments. Links open on request with no referrer. A saved site can still supply an icon.

The Mac folder is optional and specific to the current browser profile and site origin. It is never sent to the board or read from disk by the app. AES-GCM ciphertext is stored on the device, with an owner-bound key derived on demand after authorization. Clearing site data, switching profiles or rotating the server cookie key can require re-entry. Copy path puts text on the system clipboard only when requested.

No database migration is required. Keep the Mac cloud importer on a version that accepts optional project links before importing into a board containing them. Older strict clients can refuse a newer board. Do not reset the board to work around this. Run the validation tests with Node 24 using `node --test tests/*.mjs`.

## Automatic project activity

Use the separate Mac Project Tracking shortcut to connect the existing confirmed owner after creating a private board. Review the two In DO Time hooks in Codex using /hooks and start a new Claude Code session. Use the shortcut to check last activity, pause collection and delivery, or disconnect. Browser login, observations and tracking are independent. The signed-in board shows changes on reload.

The tracking route accepts narrow project events from the owner’s connected Mac. It checks the owner and board revision, rejects device-only events and returns no board contents. The scoped ticket seals a separate refreshable session using a purpose-specific key. Rotating the server key requires reconnecting. There is no schema migration. Use a tracking-aware build for later imports or rollback once tracked cards exist.

Personal cards preserve manual values. Client cards show verified project metadata and short commit IDs only. Employer and unclassified projects are excluded. Local means an undeployed project without a site or hosting or database dashboard. A connected site does not change publication or workflow status automatically.

Run node --test tests/*.cjs tests/*.mjs to check the event rules, link validation and icon discovery.

## Optional store checks

Reopen Project Tracking on the Mac after connecting and syncing an eligible personal project. In App stores, select the tracked project and explicitly authorize each app. Apple checks the exact app ID and bundle ID, the most recently created iOS version and latest uploaded iOS TestFlight build. Google checks one selected package and track using the release list API. A published track may have a paused or partial rollout. Neither result changes Live, status, project links or plans.

Only the Mac communicates with the stores. Paired checks run independently of coding sessions every six hours while connected and awake. Refresh queues a check on the next timer run. Unpair removes the local key and queues status removal. Failed checks mark the previous result as last known. Reload the board after sync. No database change or hosting credentials are required. The Mac importer must understand store metadata before importing later batches.

## Release Center

Open an app or game and expand Release Center in Overview. For eligible personal Apple pairings, the Mac sends review state, release setting and aggregate crash and screenshot feedback counts for the newest active iOS TestFlight build among the latest 50 uploads. Missing feedback access or an incomplete search is unavailable, never assumed zero. These are tester submissions, not all crashes. Checks follow the existing private store refresh schedule. Stale results show the last check time. No tester identities, screenshots, logs or store credentials belong on this board.

The hosted application has no Apple mutation endpoint. Only the separate native Mac Release Center can prepare an action. Open it from the Applications folder in your Mac home folder. A separate key selection and fresh Mac approval are required per change. Apple controls eventual review and distribution. Use a release-aware Mac importer before opening or importing into a board with these optional fields. No migration is required.

On a Mac, Open Release Center on Mac uses the fixed indotime-release://open address. The local app first asks whether to open the picker. No project identity, action or credentials travel through the link. The owner must choose the project and action locally. Browsers can ask for permission or block external applications. Use the Finder instructions if needed. Phones show the status and Mac instructions only.

### Mac Tools and private cloud notice

Use Mac Tools beside New project. Import from Mac opens the import instructions. On macOS, Open local board asks the installed helper to start the private Mac board. Confirm locally, then choose Cloud sign-in and review your selection. Tracker settings opens a fresh ten-minute local page. Release Center opens the separate local picker. Browser permission and native confirmation can be required. Phones show guidance and no native links. The launch URLs contain no project, credential, path, or action parameters. The private cloud summary is available at the bottom of each signed-in view under What syncs?.

### Planning packets

In a personal project, open Plans & Briefs → Planning packets → Add packet. Choose a title and up to 12 files (50 MiB per file, 100 MiB total). Save a revision as another packet. Archiving is reversible. HTML, archives and other attachments download as files. Only PDF and short plain text or Markdown have inline views.

Requires the idt_planning_packets migration from the Mac checkout and the original private storage origin in vercel.json. The owner-authorized endpoint checks project access before listing packets or issuing per-object signed transfers. The private bucket and metadata table are separate from board revisions and tracking. Partial transfers stay pending and invisible. No automatic uploads from the Mac or shared links. Existing Mac files stay local when a project summary is imported.

## Remembering a personal device

Choose **Remember this device** when signing in to the hosted board on a trusted phone or computer. Each browser profile or installed copy has its own sign-in. A remembered login expires after 30 days without use. Opening or actively using the board renews access. A hidden tab does not keep itself signed in. Leave the box unchecked on shared devices to keep the short sign-in (at most one hour). Existing short sessions require a new sign-in to opt in.

The browser holds an encrypted, secure, HTTP-only cookie scoped to the cloud API. Only an opted-in session includes a renewal grant. The server validates owner access on each operation. Sign out ends the current browser session and locks its other tabs. Other devices and the separate Mac tracker keep their own sessions. Clearing site data, account revocation or key rotation can require another sign-in. No schema change is required.

Run `node --test tests/browserSessions.cjs` for simulated two-device, inactivity, rotation, temporary outage, sign-out, and concurrent request checks. These tests make no external authentication requests.

### Project reports from the owner's Mac

The signed-in Mac tracker can send an `agent` action to `/api/tracking`. The observations credential cannot authorize it. The Mac checks project boundaries before making the request. The cloud matches a single existing personal project by title and returns its status and an opaque checkpoint. It never returns the board or the contents of a brief to MCP.

A report supplies the original checkpoint, completed work and next steps. It updates the card and adds one Activity entry. Status, plans, milestone checks, links and store settings stay unchanged. A stale or ambiguous match requires review. A report cannot create a project. Run `node --test tests/agentReports.cjs` to test with fixtures.

### Commit history

Open a personal project, then Activity → Commit history. Expand a row for the commit ID, agent, file count, source of the summary and an optional GitHub link. The GitHub link requires the commit to be pushed to the linked repository. The date is when the tracker saw the change. Old entries keep their IDs. A file overview is a fallback when on-device inference is unavailable or inconclusive.

The owner tracker sends only the category, bounded summary, file count and method alongside a tracked ID. The server checks that summaries refer to IDs in the same event and rejects summaries for client cards. A batch can contain up to 64 IDs. No raw messages, paths or source diffs are part of the change payload. Use a compatible release when rolling back after the first summary is stored.
