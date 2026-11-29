# Antigravity & Gemini Rules (`feat/akocoreproto-antigravity`)

Follow `AGENTS.md` for general stack, validation, and security baselines. In addition, strictly follow these branch-specific boundaries:

## Branch & Database
- **Git branch:** `feat/akocoreproto-antigravity`
- **Local database:** `junailijat_antigravity` (`localhost:5432` via `.env.local` `DATABASE_URL`).
- Never run queries or migrations against the original `junailijat` database or the hosted Neon database.

## Allowed Scope
- `src/lib/akocoreproto-antigravity/`
- `src/app/(frontend)/api/akocoreproto-antigravity/`
- `src/app/(frontend)/akocoreproto-antigravity/`
- `docs/sql/001_akocoreproto_antigravity_schema.sql`
- `docs/reference/`
- `.agents/`

## Off-Limits (Cline / Production Proto)
- `src/app/(frontend)/akotestaa/shellproto/` (writes forbidden; read-only imports of `@shellproto/pksAreas`, `mapGeoResolver`, and `eventTaxonomy` are allowed)
- `src/app/(frontend)/api/events/route.ts`
- Payload CMS core collections and migrations
- `.clinerules/`

## Engineering Rules
- All geo/location resolution must be strictly deterministic (no LLM coordinate/address inference).
- Use LF line endings in all created/edited files.
- Verify changes with `.\node_modules\.bin\tsc.cmd --noEmit` (zero errors).
