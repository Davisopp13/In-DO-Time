# In DO Time 4.0
Dedicated private cloud release. Sign in with the configured owner account. The app uses an existing owner-restricted Supabase schema. Creating a board is explicit. Import personal project summaries later from the separate Mac launcher.

Run npm ci and npm run build with Node 24. Configure the exact production HTTPS origin, Supabase URL, publishable key and a random 32-byte hex session key in server settings. Observations ingestion requires its own bearer secret and server-only database key. Keep credentials out of Git. The observations route accepts writes only. The board route uses user-scoped authorization. Production releases use a dedicated Vercel project and explicit deployment.
