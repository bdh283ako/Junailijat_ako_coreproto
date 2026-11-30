# Changelog

All notable architectural, API, UI, data pipeline, and infrastructure changes to the **Junailijat** (`shellproto` / `Junailijat_ako_coreproto` & `akocoreproto-antigravity`) prototype are documented in this file.

## [ag-d2.5 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Warm Brand Palette Alignment in Yhteisö & Account Menu Polish
- **Changed:**
  - **Account menu `Profiili` status color (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Simplified the account dropdown label to `Profiili` (removing `(valmis)` / `Täydennä` suffixes), styled forest green (`#2F5D50`) when complete and WCAG AA amber (`#B45309`) when incomplete.
  - **Yhteisö & AI-apuri warm brand palette (`CommunityHubPanel.tsx`, `FamilyAiChatPanel.tsx`):** Replaced pale cool blue-grey / `#E7F1EF` pill backgrounds across the Yhteisö tab bar, AI-apuri tab, quota pill, `Kokeile esimerkiksi` prompt pills, and chat log surface with warm brand surfaces (`var(--color-bg)` `#F0EEE9`, `var(--color-accent)` terracotta, and `var(--color-ink)` dark text).

---

## [ag-d2.4 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Digitransit Geocoding, GDPR Export/Erasure, Unified 14-Theme Taxonomy, `0–1v` Age Group & UI Polish
- **Added:**
  - **Digitransit Pelias geocoder & CSV/JSON audit log (`src/lib/akocoreproto-antigravity/geo/geocoder.ts`, `tuki/geocode/route.ts`, `TukiGeocodePanel.tsx`, `repository.ts`):** Added deterministic 4-tier Digitransit-only geocoding (`exact-address` → `cleaned-number` → `street-only` → `venue-name`) with `ag_geocode_log` persistence, automatic post-sync batch resolution, non-PKS postal code rejection (`rejected-outside-pks`), and `/tuki` CSV/JSON log export.
  - **Home address autocomplete & reverse lookup (`api/akocoreproto-antigravity/geo/address/route.ts`, `ProfileSettingsPanel.tsx`, `protoData.ts`):** Added server-proxied Digitransit address autocomplete and coordinate reverse geocoding on Settings (`Tarkka kotikoordinaatti`), with persistent manual street address override (`exactLocation.address`).
  - **GDPR Art. 15/20 data export & Art. 17 account erasure (`api/akocoreproto-antigravity/gdpr/{export,delete-account}/route.ts`, `ProfileSettingsPanel.tsx`, `CommunityHubPanel.tsx`):** Added downloadable JSON user data export (strictly own messages only, protecting third-party rights) and permanent profile deletion (erases profile, matches, 1:1 match chats, participations, and usage logs while anonymizing public/event/community chat messages to `Poistunut käyttäjä`), linked from both Settings and `Data & Tietosuoja`.
  - **Unified 14-theme PTV/OKM/YSO taxonomy & `0–1v` baby age group (`docs/TAKSONOMIA.md`, `eventTaxonomy.ts`, `classification.ts`, `protoData.ts`, `scripts/migrate-taxonomy-antigravity.ts`):** Split `0–3v` into `Vauvat (0–1v)` and `Taaperot (1–3v)`, unified events, map filters, profile `DEFAULT_ACTIVITY_TAGS`, and 21 demo families around 14 canonical themes, and added `_family_matches_v` cleanup to demo re-seeding.
  - **Multi-city `Aluerajaus tapahtumat ja perheet` dropdown (`pksAreas.ts`, `ProfileSettingsPanel.tsx`, `page.tsx`, `PksMapView.tsx`):** Replaced single-city select with a multi-select checkbox dropdown (`Pääkaupunkiseutu` or any combination of municipalities) applied consistently across events, families, and map markers.
- **Changed:**
  - **Event links, card headers & `lucide-react` cleanup (`UnifiedSupportConsole.tsx`, `TukiDuplicatesPanel.tsx`, `linkedEvents.ts`, `FamilyCard.tsx`, `CommunityHubPanel.tsx`, `ProfileSettingsPanel.tsx`, `page.tsx`):** Added new-tab external source links across all `/tuki` moderation & duplicate views + Helsinki `tapahtumat.hel.fi` fallback; excluded confirmed outside-PKS venues from `/tuki` review alerts (`PKS:n ulkopuolella` read-only filter); styled `Osumat` family card headers forest green (`#2F5D50`) and `Kiinnostuit näistä` warm amber (`#B45309`); gated debug view behind `?debug=1` with violet shell backdrop; replaced UI emojis with `lucide-react` icons; upgraded dark `Data & Tietosuoja` contrast; replaced header location pill with a clean `Kotisijainti` link to Profile settings; documented the rule never to use `PKS` in UI copy (`.clinerules/01-ui-principles.md`, `GEMINI.md`).
- **Fixed:**
  - **Event filtering & Leaflet StrictMode markers (`page.tsx`, `PksMapView.tsx`, `ProfileSettingsPanel.tsx`):** Prevented home location edits from overwriting `filters.targetCity`; fixed multi-range age matching (`matchAll`) and weighted `favoriteActivities` instead of hard-excluding events; fixed React 19 StrictMode marker disappearance via `mapReadyRev` and stuck address-lookup loading via `AbortController`.

---

## [ag-d2.3 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Vercel-Compatible Transactional Email via Resend (`resend.anakana.fi`)
- **Added:**
  - **Resend HTTP API email module & Postgres quota (`src/lib/akocoreproto-antigravity/email.ts`):** Implemented Vercel serverless-compatible transactional email delivery via native `fetch('https://api.resend.com/emails')` (always `await`-ed with a 15 s timeout, zero extra npm packages), defaulting to `PerhePiiri <no-reply@resend.anakana.fi>` (overridable via `AG_EMAIL_FROM` and `AG_EMAIL_REPLY_TO`) with automatic safe `log-only` fallback when `RESEND_API_KEY` is unset. Added lazy-initialized `ag_email_log` PostgreSQL table with minimized metadata logging (`recipient_domain`, `template`, `provider`, `status`, `external_id`) and a sliding **10 emails / 24h / user** rate limit.
  - **Transactional & support email API routes (`src/app/(frontend)/api/akocoreproto-antigravity/email/invite-coparent/route.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/test-email/route.ts`):** Added authenticated `POST /api/akocoreproto-antigravity/email/invite-coparent` for co-parent invitations and RBAC-protected `GET`/`POST /api/akocoreproto-antigravity/tuki/test-email` for support console delivery testing.
  - **Payload CMS Resend email adapter (`src/lib/payload-resend-email.ts`, `src/payload.config.ts`):** Configured a zero-dependency Resend HTTP API `EmailAdapter` in Payload CMS using the same `RESEND_API_KEY` / `AG_EMAIL_FROM` (`resend.anakana.fi`) env vars with `log-only` fallback, eliminating Payload's `No email adapter provided` build/runtime warning and enabling `/admin` password-reset emails.
- **Changed:**
  - **Co-parent invite & `/tuki` email wiring (`src/app/(frontend)/akotestaa/shellproto/page.tsx`, `src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Connected `sendCoParentInvite` and `resendCoParentInvite` to dispatch real invitation emails with status feedback, and added a one-click **Testisähköposti** action button in the `/tuki` header bar.
  - **Architecture documentation (`docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `docs/arkkitehtuuri_antigravity_moduulit.puml`, `README.md`):** Documented the Resend transactional email architecture (`resend.anakana.fi`, EU `eu-west-1`), `ag_email_log` schema, API routes, and Vercel environment variables.

---

## [ag-d2.2 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Cross-Source Event Deduplication Log, Onepager `/tuki` Layout & Card Polish
- **Added:**
  - **Deterministic + Gemini cross-source event deduplication (`src/lib/akocoreproto-antigravity/deduplication.ts`, `db/schema.ts`, `db/repository.ts`):** Added idempotent `ag_events` dedup columns (`duplicate_of_id`, `dedup_group_key`, `dedup_method`, `dedup_confidence`, `dedup_reason`), automatic post-sync deterministic deduplication (retaining all raw rows in Postgres while hiding duplicates from the public feed by default), and optional Gemini Structured Output verification for gray-area event pairs.
  - **Searchable `/tuki` deduplication log (`src/app/(frontend)/api/akocoreproto-antigravity/tuki/duplicates/route.ts`, `src/app/(frontend)/tuki/TukiDuplicatesPanel.tsx`, `UnifiedSupportConsole.tsx`):** Added read-only **Duplikaatit** tab in `/tuki` with full-text search, method/source/municipality filters, decision-log table & grouped card views, and manual deterministic/Gemini re-run triggers.
- **Changed:**
  - **Onepager `/tuki` layout (`UnifiedSupportConsole.tsx`):** Expanded console width to full width below `1200px` and `80%` width on `1200px+` screens, restructured the header into 3 clean rows so titles never compress, and made the tab bar sticky.
- **Fixed:**
  - **CLS & card header polish (`EventCard.tsx`, `FamilyCard.tsx`):** Removed `[content-visibility:auto]` / `[contain-intrinsic-size:112px]` from `EventCard` to eliminate `0.0322` layout shift in 2-column grids, and flattened the seam between the terracotta header and card body on `FamilyCard`.

---

## [ag-d2.1 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Shared Cards & Carousel, Per-Match Privacy, Gemini AI Chat & Demo Family Seeding
- **Added:**
  - **Perhepiiri AI chat with 24h Postgres quota (`src/lib/akocoreproto-antigravity/family-ai-chat.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/ai-chat/route.ts`, `FamilyAiChatPanel.tsx`, `CommunityHubPanel.tsx`):** Added Gemini API (`@google/genai`) assistant tab in Yhteisö using the authenticated user's database profile context (coarse area, children, favorite activities, preset preferences, nearby events — never exact home coordinates) and a strict sliding 10 prompts / 24h / user limit persisted in `ag_ai_chat_usage`.
  - **Per-family-match exact home location & close relatives sharing (`protoData.ts`, `postgres-app-data.ts`, `CommunityHubPanel.tsx`, `ProfileSettingsPanel.tsx`, `page.tsx`):** Enforced server-side `sharedExactCoords` sharing only for mutual matches explicitly granted in `privacy.sharedExactLocationFamilyIds` (defaulting to regional `pksAreas.ts` coordinates), and wired `showCloseRelativesInMatches` to return minimized relative role summaries for mutual matches.
  - **Reusable `EventCard`, `FamilyCard`, and `FamilyCarousel` components (`EventCard.tsx`, `FamilyCard.tsx`, `FamilyCarousel.tsx`):** Unified compact click-to-expand event cards (equal-height 2-column grids) across Etusivu and Löydä, and unified WCAG AA terracotta/sage family cards and touch-swipe + arrow carousels across Etusivu, Perheet, and Löydä.
  - **Match unmatch/unhide flow & Hidden Families drawer (`postgres-app-data.ts`, `api/match/route.ts`, `FamiliesTabPanel.tsx`):** Added `unmatch` and single-family `unhide` actions so matches are unmatched before hiding, and hidden families can be inspected and restored individually or all at once.
  - **21-family demo seeding & protected `/tuki` controls (`scripts/seed-demo-families-antigravity.ts`, `src/lib/akocoreproto-antigravity/demo-families-seed.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/seed-demo-families/route.ts`, `UnifiedSupportConsole.tsx`):** Added deterministic clean+seed for 21 `isDemo` families (30% single-parent with wider child age variance, 66 children 33/33, 21 `pksAreas.ts` areas, 3 default activity tags), `Demo` badge on family cards, randomized ~1-in-5 auto-match for demo families, and `requireTukiApiAccess`-protected seed/cleanup actions in `/tuki`.
- **Changed:**
  - **UI terminology & layout (`page.tsx`, `EventsTabPanel.tsx`, `FamiliesTabPanel.tsx`, `MapPeek.tsx`, `ExpandedMapOverlay.tsx`, `PksMapView.tsx`):** Renamed map navigation to `Löydä` while keeping `Laajenna kartta` / `Sulje kartta` contained inside the app shell; removed the `Kaikki iät` pill (defaulting age filter from logged-in profile and syncing with `Oletusrajaus`); placed full-width carousel above 3-column `Osumat` and `Kiinnostuit näistä` grids on the Perheet tab; moved cookie/accessibility controls into the app shell and Profile settings.
- **Fixed:**
  - **Family profile data & map framing (`postgres-app-data.ts`, `pksAreas.ts`, `PksMapView.tsx`, `FamilyCard.tsx`, `page.tsx`):** Derived `childrenSummary` from `familyProfile.children` (ages for matches, age groups before match) and exposed `interests`, `parentDisplayName`, and `attendingEventId`; fixed `resolvePksAreaOption` for areas without city prefixes; added `previewOnly` and resize-aware Helsinki/Suomenlinna bounds on the Perheet preview map; fixed 3-column terracotta header wrapping so family surnames stay on one line; made match notifications a persistent floating toast.

---

## [ag-d2.0 - feat/akocoreproto-antigravity] (2026-11-30 / Haaran päivä 2)

### Dedicated Vercel Deployment (`junailijat-ako-coreproto-ag`), Serverless Readiness & Support Group RBAC (`akocoreproto-antigravity` & `/tuki`)
- **Added:**
  - **Provisioned dedicated Vercel project & isolated Neon DB (`junailijat-ako-coreproto-ag` / `junailijat-ag-db`):** Created standalone Vercel project `junailijat-ako-coreproto-ag` (`prj_Xk5eZVCLadL8vKIrcGU0E8Q3Vptt`, Next.js, Node 24.x, GitHub `bdh283ako/Junailijat_ako_coreproto`), provisioned dedicated EU Free Neon resource `junailijat-ag-db` (`store_1DEygyOn5zBrxsev` / `winter-forest-32703604`, `fra1`) connected exclusively to `junailijat-ako-coreproto-ag`, configured Production env vars (Google OAuth from GCP Secret Manager `junailijat`, `NEXT_PUBLIC_SITE_URL`, `AUTH_URL`, `KARO_EVENTPULSE_URL`, `TUKI_ALLOWED_EMAILS`, dedicated `PAYLOAD_SECRET` & `FEEDS_SYNC_SECRET`), ran one-time `payload migrate` (`initial_postgres_schema` + `users_email_unique`) verified against `winter-forest-32703604`, and updated `GEMINI.md`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, and `README.md`.
  - **Support-group RBAC for `/tuki` and sync routes (`src/lib/akocoreproto-antigravity/tuki-auth.ts`, `ag_support_users`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/users/route.ts`, `TukiAccessGate.tsx`, `TukiSupportGroupCard.tsx`):** Restricted `/tuki`, `/akocoreproto-antigravity/tuki`, all `/api/akocoreproto-antigravity/tuki/*` endpoints, and interactive calls to `/api/akocoreproto-antigravity/feeds/sync` (while keeping `CRON_SECRET` / `FEEDS_SYNC_SECRET` machine auth) to an authorized support group: Payload CMS `admins`, Google OAuth users listed in `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS`, or active rows in PostgreSQL `ag_support_users` (fail-closed in production and Vercel Preview).
  - **Explicit dynamic page rendering (`force-dynamic`):** Added `export const dynamic = 'force-dynamic'` to all Antigravity UI pages (`src/app/(frontend)/tuki/page.tsx`, `src/app/(frontend)/akocoreproto-antigravity/page.tsx`, `src/app/(frontend)/akocoreproto-antigravity/tuki/page.tsx`) alongside existing `runtime = 'nodejs'` + `dynamic = 'force-dynamic'` on all 8 `/api/akocoreproto-antigravity/*` route handlers.
  - **Serverless timeout headroom (`maxDuration = 60`) & bounded awaited GenAI batching:** Added `export const maxDuration = 60` to long-running external sync and Gemini diagnostic endpoints (`src/app/(frontend)/api/akocoreproto-antigravity/feeds/sync/route.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/diagnose/route.ts`) and capped awaited uncached gray-area Gemini classification in `src/lib/akocoreproto-antigravity/classifier-genai.ts` at `15` events per sync call (`DEFAULT_GENAI_MAX_EVENTS_PER_SYNC = 15`, overrideable via `GENAI_MAX_EVENTS_PER_SYNC`, reporting `deferredCount`) so cold Vercel Preview syncs never hit serverless timeouts or rely on fire-and-forget background work.
- **Changed:**
  - **Shared `globalThis`-cached PostgreSQL pool helper (`src/lib/akocoreproto-antigravity/db/pool.ts`):** Consolidated lazy `DATABASE_URL` / `POSTGRES_URL` resolution and `globalThis.__agPostgresPoolPromise` caching across `db/repository.ts` and `db/adminRepository.ts`, reusing Payload's single Neon-ready SSL pool (`max: 5` on Vercel, `idleTimeoutMillis: 10_000`, `sslmode=verify-full` for remote hosts) with zero filesystem writes.
  - **Gemini environment variable fallback (`GEMINI_API_KEY` / `GOOGLE_API_KEY`):** Updated `src/lib/akocoreproto-antigravity/classifier-genai.ts`, `src/lib/akocoreproto-antigravity/admin-assistant.ts`, and `src/lib/akocoreproto-antigravity/db/adminRepository.ts` to fall back to `GOOGLE_API_KEY` before `deterministic-fallback`, keeping all PostgreSQL pool (`getPayload`) and `@google/genai` client instantiations strictly lazy.
- **Fixed:**
  - **Frontpage live-source banner & accurate `Lähellä.fi` counts (`src/app/(frontend)/akotestaa/shellproto/{useEventsFeed.ts,page.tsx,DebugMonitorPanels.tsx}`, `src/app/(frontend)/api/events/route.ts`):** Connected the frontpage event feed to prefer `/api/akocoreproto-antigravity/events?limit=350&category=perhe-ja-harrastus` (with exact returned counts for `Linked Events`, `Lähellä.fi`, and `Seurakunnat`, plus `Lähde: Lähellä.fi` attribution) with automatic fallback to `/api/events`; fixed legacy `/api/events` to compute `lahellaCount`, `karoCount`, and `linkedEventsCount` from the actual returned `combined` events; unified the banner separator from `+` to `•`.
- **Verified:**
  - Confirmed zero TypeScript errors (`tsc --noEmit`) and clean `pnpm run build` (`next build`) with unreachable dummy `DATABASE_URL`/`POSTGRES_URL` and empty Gemini keys (all 11 Antigravity routes built as `ƒ Dynamic`).

---

## [ag-d1.0 - feat/akocoreproto-antigravity] (2026-11-29 / Haaran päivä 1)

### Support Console (`/tuki`), Parish Adapter (`seurakunnat`), Attribution & Architecture Docs
- **Added:**
  - **Unified non-coder support console (`/tuki`):** Added `src/app/(frontend)/tuki/{page.tsx,UnifiedSupportConsole.tsx,TukiEventsAndComparePanel.tsx}` combining feed configuration (`ag_feed_configs`), full FTS event & geo-quality browser, side-by-side comparison (`akocoreproto-antigravity` vs. legacy `/api/events`), dedicated **Seurakunnat vs. EventPulse** 1:1 coordinate diff tab (Haversine meters + Markdown export), manual venue coordinate verification (`ag_venues.verified_manually`), event moderation (`ag_events`), and live **Gemini troubleshooting assistant** (`src/lib/akocoreproto-antigravity/admin-assistant.ts` + `/api/akocoreproto-antigravity/tuki/{overview,config,venues,events,diagnose}`). Preserved earlier `/akocoreproto-antigravity` and `/akocoreproto-antigravity/tuki` views intact.
  - **Persistent feed configuration (`ag_feed_configs`):** Extended `docs/sql/001_akocoreproto_antigravity_schema.sql`, `src/lib/akocoreproto-antigravity/db/schema.ts`, `db/adminRepository.ts`, and `db/repository.ts` so support staff can toggle sources, timeouts, page sizes, GenAI usage, and custom exclude keywords from PostgreSQL.
  - **Dual-branch `seurakunnat` adapter (`src/lib/akocoreproto-antigravity/adapters/seurakunnat.ts`):** Implemented open `kirkontapahtumat.fi` KML (`d=0..2`, `c=1,2`) + `vantaanseurakunnat.fi` WP-JSON (`/events`, `/venues`) ingestion to replace `karo-eventpulse-feed` without bypassing Cloudflare challenges.
  - **Documentation & Architecture-as-Code:** Added `docs/SEURAKUNNAT_API.md`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `docs/arkkitehtuuri_antigravity_localhost.puml`, and `docs/arkkitehtuuri_antigravity_moduulit.puml`, plus a unified project-wide Mermaid overview in `README.md`.
- **Changed:**
  - **`Lähellä.fi` Attribution Rule #5 compliance:** Enforced visible `"Lähde: Lähellä.fi"` attribution and direct public activity URLs (`https://www.lahella.fi/fi-FI/activities/<key>/`) across `lahella.ts`, `jsonLdSerializer.ts`, `AntigravityComparisonView.tsx`, and `/tuki`.
  - **Accessible terracotta favicon (`public/favicon.svg`):** Replaced the Figma Make placeholder with a WCAG AA terracotta (`#9E4B16`, `--color-accent`, 6.05:1 contrast) SVG using the app's `lucide-react` `Users` icon.

---

## [Unreleased]

### Core Event Aggregation, Community & Local Persistence (`shellproto` / `Junailijat_ako_coreproto`)
- **Added:**
  - **File-backed atomic local persistence (`localDemoStore.ts`):** Implemented atomic temp-file writes for local demo storage, client-side `localStorage` fallback IDs, and `.gitignore` exclusions for `data/` so local runtime state stays out of version control.
  - **Community, family directory, and messaging features:** Added `/api/families` endpoint, `Keskustelut` tab, read receipts, floating event chat (`EventChatWindow.tsx`, `useEventChatAndParticipations.ts`), and `Data & Tietosuoja` user guidance prompts inside `CommunityHubPanel.tsx`.
  - **Multi-source municipal & external event ingestion:** Integrated municipal Linked Events APIs across Helsinki, Espoo, Vantaa, and Kauniainen alongside the external EventPulse JSON-LD feed (`KARO_EVENTPULSE_URL`) and open `Lähellä.fi` event feeds.
- **Changed:**
  - **Dynamic event & participation routing:** Configured `/api/events` with `cache: 'no-store'` and normalized slug-based Kauniainen event IDs. Synchronized participation counts around a canonical `eventId` with forced dynamic routing so `countsByEventId` updates immediately on event cards without full-page reloads.
  - **Geographic & area resolution:** Consolidated Capital Region (`PKS`) coordinate and district mapping helpers into `mapGeoResolver.ts` and `pksAreas.ts`.
- **Fixed:**
  - **Linked Events & route type diagnostics:** Resolved Linked Events pagination and municipality filtering issues, fixed TypeScript errors in `chat/route.ts` and `participations/route.ts`, and validated builds cleanly with `npx tsc --noEmit` and `git diff --check`.
  - **External JSON-LD feed coordinate anomalies:** Audited `/api/events` and `KARO_EVENTPULSE_URL` output, identifying and flagging AI location-inference anomalies in external feed items (such as `Korpirauhan leirikeskus` / `Korpirauhantie 117` in Siuntio).

---

### Parallel Ingestion Pipeline & Parish Source Discovery (`akocoreproto-antigravity`)
- **Added:**
  - **Isolated PostgreSQL-backed ingestion pipeline (`akocoreproto-antigravity`):** Built a parallel deterministic ingestion pipeline (`ag_events`) with Capital Region (`PKS`) municipality validation and coordinate confidence tracking (`geoConfidence`).
  - **Open parish event source mappings (`seurakunnat`):** Mapped open parish endpoints without Cloudflare challenges:
    - `kirkontapahtumat.fi/php/kml.php` (`d=0..2`, `c=1` family/children, `c=2` youth) covering Helsinki/Töölö, Espoo, and Kauniainen with WGS84 coordinates.
    - `vantaanseurakunnat.fi/wp-json/custom/v1/events` and `/venues` (Vantaa Lukkari REST JSON with street addresses and map coordinates).
- **Changed:**
  - **`Lähellä.fi` pagination and server-side PKS filtering (`lahella.ts`):** Switched from non-functional `page`/`pageSize` parameters to `limit`/`skip` pagination and added server-side `region=city/FI/...` filtering for Helsinki, Espoo, Vantaa, and Kauniainen instead of fetching unpaged nationwide results.
- **Fixed:**
  - **`Lähellä.fi` result count & scope leakage:** Resolved the issue where unpaged nationwide queries returned only a handful of local matches, and eliminated support-service leakage into family event listings.
  - **Parish source blocking:** Documented Cloudflare automated-request blocking on `seurakuntatoolo.fi` and redirected parish sourcing to open KML/REST endpoints.

---

### Hybrid Semantic & Deterministic Classification & QA (`akocoreproto-antigravity`)
- **Added:**
  - **Hybrid event classifier (`classifier-genai.ts`, `lahella.ts`, `linkedEvents.ts`):** Combined deterministic rule-based pre-filtering for clear family/hobby items (`perhe-ja-harrastus`) and support/mental health routing (`tuki-ja-mielenterveys`, including youth mental health, suicide prevention, and peer support for loved ones) with a background `@google/genai` (`v3.6.1`) classifier for gray-area events.
  - **Structured Output, SHA-256 caching & model fallback:** Configured Structured Output (JSON Schema), `.env.local` loading, dynamic model listing, SHA-256 `classification_hash` caching against `ag_events`, automatic `gemini-2.5-flash-lite` -> `gemini-3.5-flash-lite` fallback on `404`, and a safe `deterministic-fallback` path on missing API keys, timeouts, or errors.
  - **Database schema migration & API filtering (`001_akocoreproto_antigravity_schema.sql`, `schema.ts`, `types.ts`, `repository.ts`, `events/route.ts`, `feed.jsonld/route.ts`):** Added idempotent columns and indexes (`content_category`, `classification_tags`, `classification_method`, `classification_reason`, `classification_hash`) to `ag_events` and exposed `?category=perhe-ja-harrastus|tuki-ja-mielenterveys` filtering and category breakdown counts across both REST API and JSON-LD feeds.
  - **Side-by-side QA comparison view (`AntigravityComparisonView.tsx`):** Added category filtering, classification method badges (`deterministic`, `genai`, `fallback`), classification rationales, and comparison metrics against the legacy `/api/events` feed.
- **Changed:**
  - **Line endings & parallel isolation:** Standardized LF line endings across modified and created files while keeping `shellproto/`, `src/app/(frontend)/api/events/route.ts`, and `.env*` files isolated during parallel pipeline development.

---

### Lazy Enrollment Flow & Figma UI Alignment (`shellproto` / `Junailijat_ako_coreproto`)
- **Added:**
  - **Lazy enrollment state machine (`useEnrollmentFlow.ts`) & profile contract (`useFamilyProfileSync.ts`):** Implemented "browse first, authenticate & enroll on intent" flow with SSR-safe `sessionStorage` pending intent persistence (`junailijat_pending_intent` supporting `join_event`, `open_event_chat`, and `switch_tab`), `requireEnrolledAction`, post-OAuth redirect recovery, `completeEnrollment`, and `cancelEnrollment` using verified `isFamilyProfileComplete` and `saveFamilyProfile` helpers.
- **Changed:**
  - **Visual-only Figma Make / UI alignment:** Initiated visual styling updates aligned with the team Figma design (`globals.css`, `layout.tsx`, navigation frame, and event cards) in `shellproto` / `Junailijat_ako_coreproto` without altering state management or API contracts.

---

### Cloud, Database, Secret Synchronization & Architecture-as-Code
- **Added:**
  - **Google Cloud Secret Manager & Vercel sync (`scripts/sync-secrets-vercel.mjs`):** Automated retrieval of `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `AUTH_SECRET` from GCP project `junailijat` (`669364669939`) with LF-formatted `.env.local` updates (`--write-local`), preview/production environment sync, `--dry-run` preview mode, production confirmation prompt (`--yes`/`--force` bypass), `--skip-vercel` local-only mode, and Windows `cmd.exe` wrapping to avoid `DEP0190` deprecation warnings.
  - **Local Docker PostgreSQL 17 & developer tooling:** Documented local PostgreSQL 17 execution in Docker (`junailijat_dev` on `localhost:5432`) alongside `oxfmt`, Monaco Editor, PlantUML (`.puml`) and Mermaid diagram previews, and a 15-item GitHub Projects backlog with `CODEOWNERS` protection on `feat/ako`.
  - **Architecture-as-Code, Docs-as-Code & project attribution:** Synchronized `docs/ARKKITEHTUURI.md`, `arkkitehtuuri_shellproto.puml`, and `arkkitehtuuri_localhost.puml`; documented MIT licensing, data governance, and team attributions in `CONTRIBUTORS.md`.
- **Changed:**
  - **GCP project & billing isolation:** Separated the core application GCP project (`junailijat`, with Secret Manager enabled) from dedicated Google AI Studio / Gemini API projects.
  - **PostgreSQL & Payload CMS readiness:** Added `DATABASE_URL` / `POSTGRES_URL` fallback in `src/payload.config.ts`, `.vercelignore` exclusions, and Payload migrations so local Docker PostgreSQL and production Vercel/Neon PostgreSQL share the same configuration.
- **Fixed:**
  - **Secret value formatting & CLI deployment stability:** Prevented trailing `\r\n` and surrounding quote artifacts when writing secrets to Secret Manager (`process.stdout.write`), fixed `@vercel/analytics` build imports, and resolved Vercel CLI CRLF spawn failures (`exit code -2`) by relying on GitHub `main` branch continuous deployment.