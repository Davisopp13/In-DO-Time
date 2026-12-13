# In DO Time 4.0
Dedicated private cloud release. Sign in with the configured owner account. The app uses an existing owner-restricted Supabase schema. Creating a board is explicit. Import personal project summaries later from the separate Mac launcher.

Run npm ci and npm run build with Node 24. Configure the exact production HTTPS origin, Supabase URL, publishable key and a random 32-byte hex session key in server settings. Observations ingestion requires its own bearer secret and server-only database key. Keep credentials out of Git. The observations route accepts writes only. The board route uses user-scoped authorization. Production releases use a dedicated Vercel project and explicit deployment.

### Public site icons

The signed-in board requests icons for visible cards using a saved public website URL. Only the owner-authorized cloud action can look up a matching stored project. It checks the HTTPS origin root, linked JSON or webmanifest, Apple touch icons and site icons. Use the canonical site address. Redirects, off-origin assets, credentials and private addresses are rejected. Only bounded raster images are decoded and re-encoded. Empty or unsupported sites retain their type symbol.

Results are transient, separate from board data. A warm server can reuse icons for 24 hours and misses for 15 minutes. A changed origin triggers fresh discovery when the project appears. Run the offline checks with Node 24 using `node --test tests/siteIcon.mjs`.
