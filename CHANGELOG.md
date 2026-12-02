# Antigravity changelog

This log is scoped to `feat/akocoreproto-antigravity`. Shellproto releases are recorded separately in `CHANGELOG_SHELLPROTO.md`.

## [Unreleased] (next: `1.2.3`)

## [1.2.2-nly] - 2026-12-02 (Git tag `ag-v1.2.2-nly`)

### Map Marker Popup Emoji Removal & HTML Escaping
- **Fixed:**
  - **Map marker popups (`src/components/perhepiiri/PksMapView.tsx`):** Removed all remaining UI emojis (`✅`, `📅`, `☕`, `🕒`, `🫂`, `📍`, `🤝`) from Leaflet marker popups and ensured event/cafe popup titles and venues are HTML-escaped.
- **Changed:**
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-v1.2.2-nly`.

---

## [1.2.1-nly] - 2026-12-02 (Git tag `ag-v1.2.1-nly`)

### Codebase Modularization (`PerhepiiriApp` & `postgres-app-data`) & Idempotent SQL Privacy Backfill
- **Changed:**
  - **Modularized `PerhepiiriApp.tsx`:** Extracted event filtering (`eventFilterUtils.ts`), family directory matching helpers (`familyDirectoryUtils.ts`), and feed status badge helpers (`feedStatusUtils.ts`) into focused modules under `src/components/perhepiiri/`.
  - **Modularized `src/lib/postgres-app-data.ts`:** Split monolithic data layer into `postgres-app-shared.ts`, `postgres-family-data.ts`, `postgres-chat-data.ts`, and `postgres-participation-data.ts` behind a clean `server-only` barrel while preserving SQL-level discoverability and `isMutualMatch` guards.
  - **Idempotent SQL backfill (`src/lib/akocoreproto-antigravity/db/eu-privacy-schema.ts`):** Added automatic `ON CONFLICT (user_id) DO NOTHING` backfill in `ensureEuPrivacyTables()` so existing `users.family_profile` rows populate `ag_family_directory` and `ag_family_private_pii` immediately without waiting for a manual profile save.
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-v1.2.1-nly`.

---

## [1.2.0-nly] - 2026-12-02 (Git tag `ag-v1.2.0-nly`)

### Fresh First-Class Codebase Structure (`src/components/perhepiiri/` & `src/lib/perhepiiri/`)
- **Changed:**
  - **Retired `akotestaa/shellproto` path & `@shellproto/*` alias:** Moved all 5 core domain/geo/taxonomy modules (`pksAreas`, `eventTaxonomy`, `mapGeoResolver`, `protoData`, `googleCalendar`) into `src/lib/perhepiiri/` and all 22 active UI components & hooks (including `PerhepiiriApp.tsx`) into `src/components/perhepiiri/` via `git mv` (preserving full Git history).
  - **Root entry & legacy bookmark redirect (`src/app/(frontend)/page.tsx`, `next.config.ts`, `tsconfig.json`):** Wired `/` directly to `@/components/perhepiiri/PerhepiiriApp`, removed `@shellproto/*` from `tsconfig.json`, removed `src/app/(frontend)/akotestaa/`, and added a permanent `308` redirect from `/akotestaa/shellproto` → `/`.
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-v1.2.0-nly`.

---

## [1.1.0-nly] - 2026-12-02 (Git tag `ag-v1.1.0-nly`)

### EU Data Sovereignty Lock (`arn1` Stockholm, Vertex AI `europe-north1` Hamina) & SQL PII/Discovery Separation
- **Added:**
  - **EU Compute Region Lock (`vercel.json`):** Locked Vercel Serverless Functions strictly to `arn1` (Stockholm, EU), eliminating US East (`iad1`) function execution for all API, OAuth, and GDPR routes.
  - **Vertex AI EU Client (`src/lib/akocoreproto-antigravity/genai-client.ts`):** Added unified `@google/genai` client prioritizing EU-sovereign Vertex AI (`GOOGLE_GENAI_USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, default `europe-north1` Hamina, Finland) with residency status reporting in `/api/akocoreproto-antigravity/ai-chat` and clean fallback to `GEMINI_API_KEY`.
  - **SQL-level PII & Discovery Schema (`src/lib/akocoreproto-antigravity/db/eu-privacy-schema.ts`):** Added additive Postgres tables `ag_family_directory` (indexed `discoverable BOOLEAN` + coarse area/region only) and `ag_family_private_pii` (isolated exact location & co-parent vault), both referencing `users(id) ON DELETE CASCADE`, synced on `PUT /api/family-profile`, enforced in `listFamiliesForUser()` (preserving `isMutualMatch`), and backed by atomic savepoint-based `purgeUserAgDataTransactional()` in `gdpr/delete-account`.
- **Changed:**
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-v1.1.0-nly`.

---

## [1.0.1-nly] - 2026-12-02 (Git tag `ag-v1.0.1-nly`)

### Domain Redirect Config, Family Discovery Privacy & Mutual Match Preservation
- **Added:**
  - **Code-level canonical domain redirects (`next.config.ts`, `src/lib/domain-redirects.ts`, `scripts/domain-redirects.test.ts`):** Added validated permanent host redirects (`hoodeilla.fi`, `www.hoodeilla.fi`, `junailijat-ako-coreproto-ag.vercel.app` → `perhepiiri.hoodeilla.fi`) with punycode normalization and unit tests (`pnpm run test:domain-redirects`).
  - **Family discoverability filter (`src/lib/family-discoverability.ts`, `scripts/family-discoverability.test.ts`):** Excluded profiles with `privacy.discoverable === false` from new family discovery while preserving visibility for existing mutual matches (`isMutualMatch === true`) in `src/lib/postgres-app-data.ts` (`pnpm run test:family-discoverability`).
- **Changed:**
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-v1.0.1-nly`.

---

## [1.0.0-nly] - 2026-12-02 (Git tag `ag-v1.0.0-nly`, alias `ag-v1.0.0`)

### Public Production Milestone (`perhepiiri.hoodeilla.fi` & `kylillä.fi`), Platform Capabilities & GenAI Security Hardening
- **Added:**
  - **Server-side Gemini AI consent store & API (`src/lib/akocoreproto-antigravity/ai-consent-db.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/ai-consent/route.ts`):** Persisted per-user AI consent (`ag_ai_consents`, keyed by `user_id` with policy version and timestamp) in PostgreSQL and enforced it server-side on both `/api/akocoreproto-antigravity/ai-chat` and `/api/akocoreproto-antigravity/ai-nickname`.
  - **DB-backed `ai-nickname` rate limiting (`ag_ai_nickname_usage`):** Capped Gemini nickname generations to `15 / 24 h` per user with `pg_advisory_xact_lock`, falling back cleanly to deterministic unique generation when rate-limited or when AI consent is not granted.
- **Security & Reliability Fixes:**
  - **GenAI prompt-injection, PII & quota hardening (`family-ai-chat.ts`, `ai-chat/route.ts`, `ai-nickname/route.ts`, `deduplication.ts`):** Moved user profile & nearby event data out of `systemInstruction` into a delimited passive `<konteksti>` block; removed real `familyName` and free-text child labels from Gemini payloads; fixed TOCTOU race condition in `ai-chat` 10/24h quota via `pg_advisory_xact_lock` pre-reservation with rollback on error; added explicit timeouts, `maxDuration = 30`, `GOOGLE_API_KEY` fallback, fallback model retry, and defensive JSON fence stripping.
  - **Multi-domain OAuth platform support (`src/auth.ts`):** Removed forced `AUTH_URL` override from `NEXT_PUBLIC_SITE_URL` so Auth.js `trustHost: true` works cleanly across `https://perhepiiri.hoodeilla.fi`, `https://kylillä.fi`, and Vercel Preview deployments.
  - **GDPR Art. 15 & Art. 17 completeness (`gdpr/export/route.ts`, `gdpr/delete-account/route.ts`, `ProfileSettingsPanel.tsx`):** Included `aiConsent` and `anonymousNickname` in data exports; deleted `ag_ai_consents` and `ag_ai_nickname_usage` on account erasure with explicit warning logs instead of silent catches; cleared local consent cache on account deletion.
  - **Public URL cleanup (`email/invite-coparent/route.ts`, `DebugMonitorPanels.tsx`):** Pointed co-parent invite emails directly to the public root URL (removing legacy `/akotestaa/shellproto` path) and removed legacy `/akocoreproto-antigravity` dock link.
- **Changed:**
  - **1.0.0 release milestone (`UnifiedSupportConsole.tsx`):** Promoted release version to `1.0.0` (`ag-v1.0.0`) reflecting public custom-domain launch (`https://perhepiiri.hoodeilla.fi` with Cloudflare DNS + Vercel Hobby Edge TLS/308 redirects) and hardened full-stack platform capabilities.

---

## [0.4.2-nly] - 2026-12-02 (Git tag `ag-d4.2-nly`)

### Obsolete Shellproto & Legacy Prototype Cleanup
- **Removed (`obsolete`, archived locally to gitignored `archivebuilds/obsolete/`):**
  - Unused files inside `akotestaa/shellproto/` (`MapPinLayer.tsx`, `eventFeedClient.ts`) — note: the remaining 27 active UI/domain files under `akotestaa/shellproto/` are still imported by production `/`, `/tuki`, and `/api/akocoreproto-antigravity/*` and remain in place until refactored.
  - Dead `/akotestaa/*` prototype routes & helper (`allevents`, `eventdebug`, `gatherevents`, `kartta`, `matsit`, `UserProfileMenu.tsx`).
  - Unreachable/unused legacy API routes (`src/api/family/route.ts`, `src/app/(frontend)/api/route.tsx`, `src/app/(frontend)/api/allevents/route.ts`).
  - Unused legacy components & libs (`AuthControl`, `EventCard`, `FamilyCard`, `FamilyMatcher`, `GatherEvents`, `GatherHome`, `lib/googleCalendar.ts`, `lib/payload.ts`, `lib/preview-oauth-server.ts`).
  - Legacy docs & zero-byte artifacts (`CHANGELOG_SHELLPROTO.md`, `MUUTOSYHTEENVETO.txt`, `docs/arkkitehtuuri_shellproto.puml`, `tsc_*.txt`).
- **Changed:**
  - Added `archivebuilds/` to `.gitignore` and bumped `/tuki` badge to `ag-d4.2-nly`.

---

## [0.4.1-nly] - 2026-12-02 (Git tag `ag-d4.1-nly`)

### Frontpage Events Quick-Action Fix
- **Fixed:**
  - **Frontpage "Tapahtumat · Löydä tekemistä" button (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Routed the home quick-action button to `activeTab = 'tapahtumat'` (matching the bottom navigation bar) instead of no-oping on `'events'`.
- **Changed:**
  - **Support console badge (`src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Bumped version badge to `ag-d4.1-nly`.

---

## [0.4.0-nly] - 2026-12-02 (Git tag `ag-d4.0-nly`)

### Multi-Region `hoodeilla.fi` & `kylillä.fi` (Kajaani/Kainuu), Shared Unique Alias & UI Terminology (`Hoodit`, `Perhemätsit`)
- **Added:**
  - **Host-based multi-region support (`src/lib/akocoreproto-antigravity/regions.ts`, `geo/venueNormalizer.ts`, `adapters/lahella.ts`, `adapters/seurakunnat.ts`, `db/repository.ts`, `api/akocoreproto-antigravity/{events,feeds/sync}/route.ts`, `useEventsFeed.ts`, `PksMapView.tsx`):** Added `pks` (`hoodeilla.fi`) and `kajaani` (`kylillä.fi` / `xn--kylill-gua.fi`, plus `?region=kajaani` for local testing) region routing. `kylillä.fi` focuses the map on Kajaani and serves **Lähellä.fi** and **Kainuu parish** (`seurakunnat`) events while excluding Capital Region–only sources (`linked-events`, `karo-eventpulse`) and PKS MLL cafe pins.
  - **Shared globally-unique anonymous alias registry (`src/lib/akocoreproto-antigravity/anonymous-nicknames-db.ts`, `api/akocoreproto-antigravity/ai-nickname/route.ts`, `gdpr/delete-account/route.ts`, `CommunityHubPanel.tsx`, `FamilyAiChatPanel.tsx`):** Added PostgreSQL `ag_anonymous_nicknames` table with a case-insensitive `UNIQUE` index so the same anonymous alias is used across **Hoodit** and **Tralalero Taapero AI** chat and cannot duplicate any other user's active or previously chatted anonymous nickname (tombstoned without PII on GDPR erasure).
  - **UI terminology & brand glossary (`docs/KAYTTOLIITTYMAN_TERMISTO.md`):** Documented canonical UI terms (`hoodeilla.fi`, `kylillä.fi`, `Pääkaupunkiseutu`, `Hoodit`, `Perhemätsit`, `Tapahtumachat`, `Mätsien chat`, `Tralalero Taapero`) and linked from `GEMINI.md` and `README.md`.
- **Changed:**
  - **Brand & terminology alignment (`CommunityHubPanel.tsx`, `PksMapView.tsx`, `ProfileSettingsPanel.tsx`, `FamilyCard.tsx`, `page.tsx`, `saavutettavuus/page.tsx`, `tietosuoja/page.tsx`, `tuki/{page,UnifiedSupportConsole,TukiAccessGate}.tsx`, `docs/TAKSONOMIA.md`):** Updated `/tuki` header to `hoodeilla.fi · Tuki & Ylläpito` (removing the frontpage return link), added `hoodeilla.fi` & `tietosuoja@hoodeilla.fi` to `/tietosuoja`, standardized `Huudit` → `Hoodit` and `Perheosumat` → `Perhemätsit` across active UI and docs, and bumped `/tuki` badge to `ag-d4.0-nly`.
  - **Architecture docs, team attribution & governance (`docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `README.md`, `CONTRIBUTORS.md`, `SECURITY.md`, `GEMINI.md`, `CONTRIBUTING.md`):** Documented the Cloudflare Free DNS + Email Routing + Vercel Hobby multi-region architecture (`hoodeilla.fi` & `kylillä.fi`), credited Karo's EventPulse AI Studio demo in `CONTRIBUTORS.md`, clarified archived `shellproto` status in `SECURITY.md`, and aligned full `pnpm scan:secrets` runs to `main` merges / production releases while relying on the automatic `pre-commit` hook during feature development.

---

## [0.3.11-nly] - 2026-12-01 (Git tag `ag-d3.11-nly`)

### Gemini Italian Brainrot × La Famiglia Nickname Generator & Profile AI Block Reset
- **Added:**
  - **Gemini anonymous nickname generator (`src/app/(frontend)/api/akocoreproto-antigravity/ai-nickname/route.ts`, `CommunityHubPanel.tsx`):** Added `FI + Bearer` + auth-protected endpoint generating an anonymous **Italian Brainrot × La Famiglia** nickname and short motto from minimized non-PII profile hints (coarse area, age groups, favorite themes — never real name, email, or street address) with deterministic fallback; added first-time editable nickname card and re-roll button in `Huudit` / `Tapahtumachat`.
  - **Profile AI block reset (`ProfileSettingsPanel.tsx`, `FamilyAiChatPanel.tsx`):** Added **Nollaa AI-apurin käyttökielto** button in Profile privacy settings (resets `declined` → `pending` without enabling directly) while keeping AI activation strictly on the Yhteisö page after explicit consent.
- **Changed:**
  - **Late-night release tag (`GEMINI.md`, `UnifiedSupportConsole.tsx`):** Shortened the `22:00–06:00 Europe/Helsinki` late-night dev tag suffix from `-nightly` to `-nly`; bumped `/tuki` badge to `ag-d3.11-nly`.

---

## [0.3.10-nightly] - 2026-12-01 (Git tag `ag-d3.10-nightly`)

### Yhteisö Revamp (`Huudit` 14 Canonical Channels, `Tralalero Taapero` AI) & Gemini Privacy Consent Gate
- **Added:**
  - **14 canonical taxonomy channels in `Huudit` (`CommunityHubPanel.tsx`):** Replaced forum/room wording with Jodel-inspired youth terminology (`Huudit`, `Heitä huuto`, `Huutele nickillä`, `Huikkaa`) and opened `#yleinen` plus all 14 canonical PTV/OKM/YSO theme channels (`#liikunta`, `#uinti`, `#leikkipuistot`, `#luonto`, `#muskari`, `#sadut`, `#esitykset`, `#museot`, `#askartelu`, `#pelit`, `#koodaus`, `#kokkailu`, `#perhekahvilat`, `#kiertotalous`).
  - **Mandatory first-use AI privacy consent gate (`FamilyAiChatPanel.tsx`, `tietosuoja/page.tsx`, `CommunityHubPanel.tsx`):** Documented exact profile context and grounding data (up to 12 nearby events, max 8 session messages — never exact address, coordinates, email, or private chats) sent to Google Gemini API with direct links to official Gemini API Terms (`ai.google.dev/gemini-api/terms`) and Google Privacy Policy; added blocking first-use consent (`Hyväksyn` / `En hyväksy`) and one-click `Peru AI-lupa`.
- **Changed:**
  - **Yhteisö tab order, AI branding & privacy button (`CommunityHubPanel.tsx`, `FamilyAiChatPanel.tsx`):** Reordered tabs to **Tapahtumachat → Mätsien chat → Huudit → Tralalero Taapero** with updated assistant branding; moved **Data & Tietosuoja** out of the top tabs into a dark-charcoal bottom-right button inside the Yhteisö content flow (never overlapping the bottom nav bar).
  - **Nightly release governance & Security Policy (`GEMINI.md`, `SECURITY.md`, `UnifiedSupportConsole.tsx`):** Documented the `22:00–06:00 Europe/Helsinki` `-nightly` production push tag rule, updated `SECURITY.md` (clarifying best-effort student-prototype scope for the latest live Antigravity build while marking the earlier `shellproto` line as archived), and bumped `/tuki` badge to `ag-d3.10-nightly`.

---

## [0.3.9] - 2026-12-01 (Git tag `ag-d3.9`)

### New Tapahtumat Tab, Recipient Match Alerts, Debug-Only Floating Chat & Safari Map Sizing
- **Added:**
  - **Dedicated `Tapahtumat` tab (`page.tsx`, `protoData.ts`, `EventsTabPanel.tsx`, `PksMapView.tsx`):** Added **Tapahtumat** as the 2nd bottom-nav tab showing a larger events-only map (`mapOnlyHeight`) directly above the events listing (`hideMapPeek`), while hiding the bottom-bar **Profiili** button on narrow mobile viewports (`hidden sm:flex`).
  - **Recipient match notifications & `Perheet` attention badge (`page.tsx`):** Persisted per-user `seenMatchIds` so mutual match recipients automatically receive the floating match notification toast (**Avaa chat** / **Katso osumat**) and an unread match counter badge on the **Perheet** bottom-nav icon until viewed.
- **Changed:**
  - **100 px shorter map & Safari zoom stability (`PksMapView.tsx`):** Reduced `Löydä` and `Tapahtumat` map height by 100 px using `dvh` (`calc(40dvh-100px)`..`calc(48dvh-100px)`, `min-h-[190px]`, `max-h-[410px]`) and added post-layout `requestAnimationFrame` + `160 ms` `invalidateSize()` / `fitDefaultPksView()` synchronization for consistent default zoom on Safari; bumped `/tuki` badge to `ag-d3.9`.
- **Fixed:**
  - **Debug-only floating `EventChatWindow` (`page.tsx`):** Gated `<EventChatWindow />` strictly behind `debugPanelsEnabled` (`?debug=1`) and routed normal-mode event chat clicks directly into the in-shell **Yhteisö → Tapahtumachat** view.

---

## [0.3.8] - 2026-12-01 (Git tag `ag-d3.8`)

### Layered API Access Hardening & Security Documentation Hygiene
- **Added:**
  - **Centralized API route access guard (`src/lib/akocoreproto-antigravity/routeGuard.ts`):** Added server-only request guard supporting constant-time secret verification and configurable regional access filtering across `akocoreproto-antigravity` API routes.
- **Changed:**
  - **API route protection & documentation (`src/app/(frontend)/api/akocoreproto-antigravity/*`, `.gitignore`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `UnifiedSupportConsole.tsx`):** Applied layered access guards across Antigravity read/write endpoints (and added `karo-eventpulse` support to `events/feed.jsonld`), excluded local-only operational security notes (`docs/*_LOCAL.md`) via `.gitignore`, added a general-level security statement to `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, and bumped `/tuki` badge to `ag-d3.8`.

---

## [0.3.7] - 2026-12-01 (Git tag `ag-d3.7`)

### Deduplicated Venue/Organizer Link on EventCard
- **Changed:**
  - **Inline venue-to-organizer link (`src/app/(frontend)/akotestaa/shellproto/EventCard.tsx`, `UnifiedSupportConsole.tsx`):** For `linked-events`, `seurakunnat`, and `karo-eventpulse` events where the venue name matches the organizer name 1:1, the already-visible venue name itself links directly to the Organizer Card (with icon and favorite star) instead of rendering a duplicate organizer pill below; bumped `/tuki` badge to `ag-d3.7`.

---

## [0.3.6] - 2026-12-01 (Git tag `ag-d3.6`)

### Canonicalization & Normalization Documentation (`docs/KANONISOINTI.md`)
- **Added:**
  - **Data canonicalization & normalization specification (`docs/KANONISOINTI.md`):** Documented the full `akocoreproto-antigravity` pipeline — Canonical Data Model (CDM), Source Mapping (`linked-events`, `lahella`, `seurakunnat`, `karo-eventpulse`), `registrationStatus`, Digitransit 4-tier geocoding, cross-source deduplication (`SOURCE_RANK`), and organizer canonicalization (`organizerKey`) — cross-referenced alongside `docs/TAKSONOMIA.md`.
- **Changed:**
  - **Architecture & README terminology links (`docs/TAKSONOMIA.md`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `README.md`, `UnifiedSupportConsole.tsx`):** Added standard English architecture terms (`Taxonomy / Controlled Vocabulary`, `Canonical Data Model (CDM)`, `Normalization & Deduplication`) and direct cross-links from `README.md` and `docs/ARKKITEHTUURI_ANTIGRAVITY.md`; bumped `/tuki` badge to `ag-d3.6`.

---

## [0.3.5] - 2026-12-01 (Git tag `ag-d3.5`)

### Karo EventPulse Feed Source & Full-Shell Tabbed Organizer Card
- **Added:**
  - **Karo EventPulse JSON-LD feed adapter (`src/lib/akocoreproto-antigravity/adapters/karoEventPulse.ts`, `types.ts`, `index.ts`, `db/schema.ts`, `db/repository.ts`, `db/adminRepository.ts`, `deduplication.ts`):** Added `'karo-eventpulse'` as an official feed source (`KARO_EVENTPULSE_URL` / `https://eventpulsebyjunailijat.ai.studio/api/events/feed.jsonld?horizon=all`) mapped directly into our unified 14-theme Finnish taxonomy, 6-tier age groups, pricing, `registrationStatus` (`Drop-In` → `drop-in`), and Pääkaupunkiseutu geo-validation; ranked `'karo-eventpulse': 3` in cross-source deduplication so richer EventPulse events win cleanly over duplicate KML rows; updated `ag_events`/`ag_sync_runs`/`ag_feed_configs` constraints, API routes (`events`, `feeds/sync`, `tuki/config`), `favorite-organizers-db.ts`, and `/tuki` source metadata.
- **Changed:**
  - **Full-shell tabbed Organizer Card (`src/app/(frontend)/akotestaa/shellproto/OrganizerCardModal.tsx`, `page.tsx`, `UnifiedSupportConsole.tsx`):** Moved `OrganizerCardModal` inside the app shell (`absolute inset-0 z-40`) so it opens full-size inside the shell without overflowing; added event-source tabs (**Seurakunnat**, **Kunnat & kirjastot**, **Järjestöt (Lähellä.fi)**, **EventPulse**, **Suosikit**) with search and inline favorite toggles for all organizer types; bumped `/tuki` badge to `ag-d3.5`.

---

## [0.3.4] - 2026-12-01 (Git tag `ag-d3.4`)

### Event Registration Status (`Avoin · ei ilmoittautumista` / `Ilmoittautuminen vaaditaan`)
- **Added:**
  - **Deterministic registration classifier & DB persistence (`types.ts`, `classification.ts`, `db/schema.ts`, `db/repository.ts`):** Added 3-state `RegistrationStatus` (`'drop-in' | 'registration-required' | 'unknown'`), `classifyRegistrationStatus()`, idempotent `ag_events.registration_status` column, and read-time fallback classification for already-synced rows.
  - **Feed adapter extraction (`adapters/linkedEvents.ts`, `adapters/lahella.ts`, `adapters/seurakunnat.ts`):** Extracted structured registration signals (`enrolment_start_time`/`enrolment_end_time`, `traits.registrationUrl`, Vantaa Lukkari `meta`/description, and KML open club/cafe titles).
  - **EventCard registration pill (`EventCard.tsx`, `protoData.ts`, `useEventsFeed.ts`, `UnifiedSupportConsole.tsx`):** Rendered WCAG AA **Avoin · ei ilmoittautumista** (forest green) and **Ilmoittautuminen vaaditaan** (amber) pills on event cards (omitted when `unknown`); bumped `/tuki` badge to `ag-d3.4`.

---

## [0.3.3] - 2026-12-01 (Git tag `ag-d3.3`)

### Favorite Event Organizers (Parishes Pilot), Organizer Card & Nearby Parishes List
- **Added:**
  - **Capital Region parish directory & Postgres favorites (`src/lib/akocoreproto-antigravity/organizers-directory.ts`, `favorite-organizers-db.ts`, `api/akocoreproto-antigravity/favorite-organizers/route.ts`):** Added deterministic Pääkaupunkiseutu parish directory with verified church coordinates, lazy-initialized `ag_favorite_organizers` PostgreSQL table, live `ag_events` event-count enrichment, distance-filtered `GET` endpoint, authenticated `POST` toggle endpoint, and GDPR Art. 17 cleanup in `gdpr/delete-account/route.ts`.
  - **Organizer Card modal & nearby parishes list (`src/app/(frontend)/akotestaa/shellproto/OrganizerCardModal.tsx`):** Added accessible organizer detail card with favorite toggle, upcoming organizer events, map jump, and a distance-filtered **Lähiseurakunnat (`≤ maxDistanceKm km`)** list with inline favorite buttons.
- **Changed:**
  - **Clickable organizer pill & favorites filter (`EventCard.tsx`, `EventsTabPanel.tsx`, `PksMapView.tsx`, `protoData.ts`, `useEventsFeed.ts`, `page.tsx`, `UnifiedSupportConsole.tsx`):** Exposed `organizerName`/`organizerUrl` on event cards as a clickable pill (with star badge for favorited organizers) that opens `OrganizerCardModal`, added **Suosikkijärjestäjät** quick filter pill to the Events feed, and bumped `/tuki` version badge to `ag-d3.3`.

---

## [0.3.2] - 2026-12-01 (Git tag `ag-d3.2`)

### Explicit Google Account Chooser & Shared Guest Profile Copy on Perheet / Yhteisö
- **Changed:**
  - **Google OAuth account selection (`src/auth.ts`):** Added `authorization.params.prompt = 'select_account'` to the Google provider so browsers with an existing Google session cookie always display Google's account chooser instead of silently signing in.
  - **Guest `Perheet` & `Yhteisö` preview cards (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Added the guest `Profiili` overview block (`Luo oma perheprofiili` — home location, children's age groups, interests, visibility, and GDPR privacy controls) to the signed-out `Perheet` and `Yhteisö` views; bumped `/tuki` version badge to `ag-d3.2`.

---

## [0.3.1] - 2026-12-01 (Git tag `ag-d3.1`)

### Privacy Policy Draft (`/tietosuoja`), Cleaner Signed-In Footer & Guest Tab Preview Flow
- **Added:**
  - **Privacy Policy draft page (`src/app/(frontend)/tietosuoja/page.tsx`):** Added WCAG AA accessible Finnish `Tietosuojaseloste (luonnos)` incorporating the community `Data & Tietosuoja` tiers (private match chat `family:<matchId>`, pseudonymized room forum with `Poistunut käyttäjä` anonymization, event chat `event:<eventId>`), location minimization, GDPR Art. 15/17/20 export & erasure, AI/email 24h quotas, `/tuki` technical minimization, EU Neon PostgreSQL hosting, and cookies; linked from guest footer, `ProfileSettingsPanel.tsx`, and `CommunityHubPanel.tsx`.
- **Changed:**
  - **Footer links visibility (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Removed the bottom `Evästeet` / `Saavutettavuusseloste` link strip completely for signed-in users (controls remain in Profile settings) and added `Tietosuojaseloste` alongside `Evästeet` and `Saavutettavuusseloste` for signed-out visitors.
  - **Guest `Perheet` & `Yhteisö` navigation (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Updated bottom-bar `Perheet` and `Yhteisö` buttons to open each tab's tailored preview page first (matching `Profiili`) before prompting Google sign-in / enrollment.
  - **Versioning governance & `/tuki` badge (`GEMINI.md`, `UnifiedSupportConsole.tsx`):** Documented Finnish midnight (`00:00 Europe/Helsinki`) dev-day rollover and mandatory CHANGELOG/tag updates on every push; bumped `/tuki` badge to `ag-d3.1`.

---

## [0.3.0] - 2026-12-01 (Git tag `ag-d3.0`)

### Privacy-Minimized `/tuki` User Profiles & Auth Audit Log
- **Added:**
  - **Auth audit log (`src/lib/akocoreproto-antigravity/auth-audit.ts`, `src/auth.ts`):** Added lazy-initialized `ag_auth_events` PostgreSQL table and fail-safe `recordAuthAuditEvent()` logging in Google OAuth `signIn` callback to track successful logins and `syncGoogleUser` failures without modifying Payload CMS core collections.
  - **Privacy-minimized support profiles API (`src/app/(frontend)/api/akocoreproto-antigravity/tuki/profiles/route.ts`):** Added RBAC-protected (`requireTukiApiAccess`) endpoint returning only technical account metadata (`id`, `familyCode`, `email`, `displayName`, `familyName`, `accountType`, `providerKind`, `onboardingCompleted`, `discoverable`, `coarseCity`, `hasExactLocationSaved`, `childrenCount`, usage/quota counts, login counts, `lastLoginAt`, and login error logs) — never fetching or exposing exact street addresses, coordinates, children's ages/genders/names, close relatives, co-parent emails, or free-text bios.
  - **`/tuki` Käyttäjät review tab (`src/app/(frontend)/tuki/TukiProfilesPanel.tsx`, `src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Added **Käyttäjät** tab with privacy notice, 4 KPI cards, filters (`Oikeat käyttäjät`, `Demoprofiilit`, `Virheitä`, `Kaikki`), search, technical metadata table, and recent login error log; bumped `/tuki` version badge to `ag-d3.0`.
- **Changed:**
  - **Documentation and architecture governance:** Separated human, agent, UI, architecture, and release-history documentation; made branch-specific Architecture-as-Code synchronization part of Definition of Done.

---

## [0.2.5] - 2026-11-30 (Git tag `ag-d2.5`)

### Warm Brand Palette Alignment in Yhteisö & Account Menu Polish
- **Changed:**
  - **Account menu `Profiili` status color (`src/app/(frontend)/akotestaa/shellproto/page.tsx`):** Simplified the account dropdown label to `Profiili` (removing `(valmis)` / `Täydennä` suffixes), styled forest green (`#2F5D50`) when complete and WCAG AA amber (`#B45309`) when incomplete.
  - **Yhteisö & AI-apuri warm brand palette (`CommunityHubPanel.tsx`, `FamilyAiChatPanel.tsx`):** Replaced pale cool blue-grey / `#E7F1EF` pill backgrounds across the Yhteisö tab bar, AI-apuri tab, quota pill, `Kokeile esimerkiksi` prompt pills, and chat log surface with warm brand surfaces (`var(--color-bg)` `#F0EEE9`, `var(--color-accent)` terracotta, and `var(--color-ink)` dark text).

---

## [0.2.4] - 2026-11-30 (Git tag `ag-d2.4`)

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

## [0.2.3] - 2026-11-30 (Git tag `ag-d2.3`)

### Vercel-Compatible Transactional Email via Resend (`resend.anakana.fi`)
- **Added:**
  - **Resend HTTP API email module & Postgres quota (`src/lib/akocoreproto-antigravity/email.ts`):** Implemented Vercel serverless-compatible transactional email delivery via native `fetch('https://api.resend.com/emails')` (always `await`-ed with a 15 s timeout, zero extra npm packages), defaulting to `PerhePiiri <no-reply@resend.anakana.fi>` (overridable via `AG_EMAIL_FROM` and `AG_EMAIL_REPLY_TO`) with automatic safe `log-only` fallback when `RESEND_API_KEY` is unset. Added lazy-initialized `ag_email_log` PostgreSQL table with minimized metadata logging (`recipient_domain`, `template`, `provider`, `status`, `external_id`) and a sliding **10 emails / 24h / user** rate limit.
  - **Transactional & support email API routes (`src/app/(frontend)/api/akocoreproto-antigravity/email/invite-coparent/route.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/test-email/route.ts`):** Added authenticated `POST /api/akocoreproto-antigravity/email/invite-coparent` for co-parent invitations and RBAC-protected `GET`/`POST /api/akocoreproto-antigravity/tuki/test-email` for support console delivery testing.
  - **Payload CMS Resend email adapter (`src/lib/payload-resend-email.ts`, `src/payload.config.ts`):** Configured a zero-dependency Resend HTTP API `EmailAdapter` in Payload CMS using the same `RESEND_API_KEY` / `AG_EMAIL_FROM` (`resend.anakana.fi`) env vars with `log-only` fallback, eliminating Payload's `No email adapter provided` build/runtime warning and enabling `/admin` password-reset emails.
- **Changed:**
  - **Co-parent invite & `/tuki` email wiring (`src/app/(frontend)/akotestaa/shellproto/page.tsx`, `src/app/(frontend)/tuki/UnifiedSupportConsole.tsx`):** Connected `sendCoParentInvite` and `resendCoParentInvite` to dispatch real invitation emails with status feedback, and added a one-click **Testisähköposti** action button in the `/tuki` header bar.
  - **Architecture documentation (`docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `docs/arkkitehtuuri_antigravity_moduulit.puml`, `README.md`):** Documented the Resend transactional email architecture (`resend.anakana.fi`, EU `eu-west-1`), `ag_email_log` schema, API routes, and Vercel environment variables.

---

## [0.2.2] - 2026-11-30 (Git tag `ag-d2.2`)

### Cross-Source Event Deduplication Log, Onepager `/tuki` Layout & Card Polish
- **Added:**
  - **Deterministic + Gemini cross-source event deduplication (`src/lib/akocoreproto-antigravity/deduplication.ts`, `db/schema.ts`, `db/repository.ts`):** Added idempotent `ag_events` dedup columns (`duplicate_of_id`, `dedup_group_key`, `dedup_method`, `dedup_confidence`, `dedup_reason`), automatic post-sync deterministic deduplication (retaining all raw rows in Postgres while hiding duplicates from the public feed by default), and optional Gemini Structured Output verification for gray-area event pairs.
  - **Searchable `/tuki` deduplication log (`src/app/(frontend)/api/akocoreproto-antigravity/tuki/duplicates/route.ts`, `src/app/(frontend)/tuki/TukiDuplicatesPanel.tsx`, `UnifiedSupportConsole.tsx`):** Added read-only **Duplikaatit** tab in `/tuki` with full-text search, method/source/municipality filters, decision-log table & grouped card views, and manual deterministic/Gemini re-run triggers.
- **Changed:**
  - **Onepager `/tuki` layout (`UnifiedSupportConsole.tsx`):** Expanded console width to full width below `1200px` and `80%` width on `1200px+` screens, restructured the header into 3 clean rows so titles never compress, and made the tab bar sticky.
- **Fixed:**
  - **CLS & card header polish (`EventCard.tsx`, `FamilyCard.tsx`):** Removed `[content-visibility:auto]` / `[contain-intrinsic-size:112px]` from `EventCard` to eliminate `0.0322` layout shift in 2-column grids, and flattened the seam between the terracotta header and card body on `FamilyCard`.

---

## [0.2.1] - 2026-11-30 (Git tag `ag-d2.1`)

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

## [0.2.0] - 2026-11-30 (Git tag `ag-d2.0`)

### Dedicated Vercel Deployment (`junailijat-ako-coreproto-ag`), Serverless Readiness & Support Group RBAC (`akocoreproto-antigravity` & `/tuki`)
- **Added:**
  - **Provisioned dedicated Vercel project & isolated Neon DB (`junailijat-ako-coreproto-ag` / `junailijat-ag-db`):** Created standalone Vercel project `junailijat-ako-coreproto-ag` (`prj_Xk5eZVCLadL8vKIrcGU0E8Q3Vptt`, Next.js, Node 24.x, GitHub `bdh283ako/Junailijat_ako_coreproto`), provisioned dedicated EU Free Neon resource `junailijat-ag-db` (`store_1DEygyOn5zBrxsev` / `winter-forest-32703604`, `fra1`) connected exclusively to `junailijat-ako-coreproto-ag`, configured Production env vars (Google OAuth from GCP Secret Manager `junailijat`, `NEXT_PUBLIC_SITE_URL`, `AUTH_URL`, `KARO_EVENTPULSE_URL`, `TUKI_ALLOWED_EMAILS`, dedicated `PAYLOAD_SECRET` & `FEEDS_SYNC_SECRET`), ran one-time `payload migrate` (`initial_postgres_schema` + `users_email_unique`) verified against `winter-forest-32703604`, and updated `GEMINI.md`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, and `README.md`.
  - **Support-group RBAC for `/tuki` and sync routes (`src/lib/akocoreproto-antigravity/tuki-auth.ts`, `ag_support_users`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/users/route.ts`, `TukiAccessGate.tsx`, `TukiSupportGroupCard.tsx`):** Restricted `/tuki`, `/akocoreproto-antigravity/tuki`, all `/api/akocoreproto-antigravity/tuki/*` endpoints, and interactive calls to `/api/akocoreproto-antigravity/feeds/sync` (while keeping `CRON_SECRET` / `FEEDS_SYNC_SECRET` machine auth) to an authorized support group: Payload CMS `admins`, Google OAuth users listed in `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS`, or active rows in PostgreSQL `ag_support_users` (fail-closed in production and Vercel Preview).
  - **Explicit dynamic page rendering (`force-dynamic`):** Added `export const dynamic = 'force-dynamic'` to all Antigravity UI pages (`src/app/(frontend)/tuki/page.tsx`, `src/app/(frontend)/akocoreproto-antigravity/page.tsx`, `src/app/(frontend)/akocoreproto-antigravity/tuki/page.tsx`) alongside existing `runtime = 'nodejs'` + `dynamic = 'force-dynamic'` on all 8 `/api/akocoreproto-antigravity/*` route handlers.
  - **Serverless timeout headroom (`maxDuration = 60`) & bounded awaited GenAI batching:** Added `export const maxDuration = 60` to long-running external sync and Gemini diagnostic endpoints (`src/app/(frontend)/api/akocoreproto-antigravity/feeds/sync/route.ts`, `src/app/(frontend)/api/akocoreproto-antigravity/tuki/diagnose/route.ts`) and capped awaited uncached gray-area Gemini classification in `src/lib/akocoreproto-antigravity/classifier-genai.ts` at `15` events per sync call (`DEFAULT_GENAI_MAX_EVENTS_PER_SYNC = 15`, overrideable via `GENAI_MAX_EVENTS_PER_SYNC`, reporting `deferredCount`) so cold Vercel Preview syncs never hit serverless timeouts or rely on fire-and-forget background work.
- **Changed:**
  - **Shared `globalThis`-cached PostgreSQL pool helper (`src/lib/akocoreproto-antigravity/db/pool.ts`):** Consolidated lazy `DATABASE_URL` / `POSTGRES_URL` resolution and `globalThis.__agPostgresPoolPromise` caching across `db/repository.ts` and `db/adminRepository.ts`, reusing Payload's single Neon-ready SSL pool (`max: 5` on Vercel, `idleTimeoutMillis: 10_000`, `sslmode=verify-full` for remote hosts) with zero filesystem writes.
- **Fixed:**
  - **Frontpage live-source banner & accurate `Lähellä.fi` counts (`src/app/(frontend)/akotestaa/shellproto/{useEventsFeed.ts,page.tsx,DebugMonitorPanels.tsx}`, `src/app/(frontend)/api/events/route.ts`):** Connected the frontpage event feed to prefer `/api/akocoreproto-antigravity/events?limit=350&category=perhe-ja-harrastus` (with exact returned counts for `Linked Events`, `Lähellä.fi`, and `Seurakunnat`, plus `Lähde: Lähellä.fi` attribution) with automatic fallback to `/api/events`; fixed legacy `/api/events` to compute `lahellaCount`, `karoCount`, and `linkedEventsCount` from the actual returned `combined` events; unified the banner separator from `+` to `•`.
---

## [0.1.0] - 2026-11-29 (Git tag `ag-d1.0`)

### Support Console (`/tuki`), Parish Adapter (`seurakunnat`), Attribution & Architecture Docs
- **Added:**
  - **Unified non-coder support console (`/tuki`):** Added `src/app/(frontend)/tuki/{page.tsx,UnifiedSupportConsole.tsx,TukiEventsAndComparePanel.tsx}` combining feed configuration (`ag_feed_configs`), full FTS event & geo-quality browser, side-by-side comparison (`akocoreproto-antigravity` vs. legacy `/api/events`), dedicated **Seurakunnat vs. EventPulse** 1:1 coordinate diff tab (Haversine meters + Markdown export), manual venue coordinate verification (`ag_venues.verified_manually`), event moderation (`ag_events`), and live **Gemini troubleshooting assistant** (`src/lib/akocoreproto-antigravity/admin-assistant.ts` + `/api/akocoreproto-antigravity/tuki/{overview,config,venues,events,diagnose}`). Preserved earlier `/akocoreproto-antigravity` and `/akocoreproto-antigravity/tuki` views intact.
  - **Persistent feed configuration (`ag_feed_configs`):** Extended `docs/sql/001_akocoreproto_antigravity_schema.sql`, `src/lib/akocoreproto-antigravity/db/schema.ts`, `db/adminRepository.ts`, and `db/repository.ts` so support staff can toggle sources, timeouts, page sizes, GenAI usage, and custom exclude keywords from PostgreSQL.
  - **Dual-branch `seurakunnat` adapter (`src/lib/akocoreproto-antigravity/adapters/seurakunnat.ts`):** Implemented open `kirkontapahtumat.fi` KML (`d=0..2`, `c=1,2`) + `vantaanseurakunnat.fi` WP-JSON (`/events`, `/venues`) ingestion alongside `karo-eventpulse-feed` (inspired by Karo's EventPulse AI Studio demo) without bypassing Cloudflare challenges.
  - **Documentation & Architecture-as-Code:** Added `docs/SEURAKUNNAT_API.md`, `docs/ARKKITEHTUURI_ANTIGRAVITY.md`, `docs/arkkitehtuuri_antigravity_localhost.puml`, and `docs/arkkitehtuuri_antigravity_moduulit.puml`, plus a unified project-wide Mermaid overview in `README.md`.
- **Changed:**
  - **`Lähellä.fi` Attribution Rule #5 compliance:** Enforced visible `"Lähde: Lähellä.fi"` attribution and direct public activity URLs (`https://www.lahella.fi/fi-FI/activities/<key>/`) across `lahella.ts`, `jsonLdSerializer.ts`, `AntigravityComparisonView.tsx`, and `/tuki`.
  - **Accessible terracotta favicon (`public/favicon.svg`):** Replaced the Figma Make placeholder with a WCAG AA terracotta (`#9E4B16`, `--color-accent`, 6.05:1 contrast) SVG using the app's `lucide-react` `Users` icon.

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
