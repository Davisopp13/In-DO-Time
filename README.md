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
