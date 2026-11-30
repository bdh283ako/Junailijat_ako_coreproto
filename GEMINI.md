# Antigravity & Gemini Rules (`feat/akocoreproto-antigravity`)

Follow `AGENTS.md` for general stack, validation, and security baselines. In addition, strictly follow these branch-specific boundaries:

## Branch, Database & Dedicated Vercel Target
- **Git branch:** `feat/akocoreproto-antigravity` (branch day 1 = `2026-11-29`).
- **Local database:** `junailijat_antigravity` (`localhost:5432` via `scripts/dev-antigravity.mjs` / `.env.local` `DATABASE_URL`).
- **Cloud / Vercel target:** Dedicated standalone Vercel project **`junailijat-ako-coreproto-ag`** (`https://junailijat-ako-coreproto-ag.vercel.app/`) with Git Production Branch set to `feat/akocoreproto-antigravity` (separate from the existing `shellproto` project `junailijat-ako-coreproto.vercel.app`).
- **Cloud database:** Dedicated Neon branch **`antigravity-ag`** (branched from `main` — e.g. Schema-only so Payload `users`/`admins` exist for Google OAuth & `/tuki` RBAC, while `ag_*` tables self-initialize idempotently) via Pooled `DATABASE_URL` & `POSTGRES_URL`.
- **Strict isolation:** NEVER run queries, syncs, or migrations against the production `junailijat` database or the `main` Neon branch.
- **Vercel serverless readiness:** Keep all API routes (`events`, `feed.jsonld`, `feeds/sync`, `tuki/*`), UI pages (`/tuki`, `/akocoreproto-antigravity`), schema initialization (`schema.ts` / `001_akocoreproto_antigravity_schema.sql`), and environment fallbacks (`DATABASE_URL` / `POSTGRES_URL`, `GEMINI_API_KEY` / `GOOGLE_API_KEY` -> `deterministic-fallback`, `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS`, `KARO_EVENTPULSE_URL`) stateless, idempotent, fail-closed in production, and compatible with serverless Vercel builds (`export const dynamic = 'force-dynamic'`, `export const maxDuration = 60` on sync/diagnose).

## Allowed Scope
- `src/lib/akocoreproto-antigravity/`
- `src/app/(frontend)/api/akocoreproto-antigravity/`
- `src/app/(frontend)/akocoreproto-antigravity/`
- `docs/` (architecture diagrams `.puml`, Mermaid docs, SQL schemas, and reference files)
- `CHANGELOG.md` and `README.md`
- `.agents/`

## Off-Limits (Cline / Production Proto)
- `src/app/(frontend)/akotestaa/shellproto/` (writes forbidden; read-only imports of `@shellproto/pksAreas`, `mapGeoResolver`, and `eventTaxonomy` are allowed)
- `src/app/(frontend)/api/events/route.ts`
- Payload CMS core collections and migrations
- `.clinerules/`
- `CONTRIBUTORS.md` (draft protected by `.gitignore` — do not create, edit, or stage unless explicitly requested)
- `LICENSE` (do not modify unless explicitly requested)
- `SECURITY.md`

## Engineering Rules
- All geo/location resolution must be strictly deterministic (no LLM coordinate/address inference).
- Use LF line endings in all created/edited files.
- Verify changes with `.\node_modules\.bin\tsc.cmd --noEmit` (zero errors).

## Documentation, Architecture-as-Code & Changelog (Definition of Done)
- **Read before writing:** Before adding or modifying adapters, database schemas, API routes, or classifiers, read `docs/` architecture files (`docs/ARKKITEHTUURI.md`, `.puml` diagrams), `README.md`, and `CHANGELOG.md` so changes stay aligned with the existing system design.
- **Sync architecture docs:** Whenever you add or change data sources/adapters, `ag_events` schema, API routes, classification logic, or environment variables, update the relevant `docs/` files (Mermaid in `docs/ARKKITEHTUURI.md` and `.puml` diagrams) and `README.md` in the same task.
- **Update `CHANGELOG.md`:** Append a concise entry under `## [Unreleased - feat/akocoreproto-antigravity]` using Keep a Changelog categories (`Added`, `Changed`, `Fixed`, `Removed`) for every functional or architectural change, naming the affected modules. - **Update `CHANGELOG.md`:** Append a concise entry under `## [ag-d1.x - feat/akocoreproto-antigravity] (YYYY-MM-DD / Haaran päivä N)` (or `## [Unreleased - feat/akocoreproto-antigravity]`) using Keep a Changelog categories (`Added`, `Changed`, `Fixed`, `Removed`) for every functional or architectural change, naming the affected modules. Do not increment `main` Shellproto `MAJOR.MINOR.PATCH` production versions on this branch.