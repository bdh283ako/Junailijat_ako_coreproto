# Archived Cline boundaries — not active

This file records the boundaries used during the Cline trial. Cline is no longer an active project agent. For current boundaries, follow `AGENTS.md` and, on `feat/akocoreproto-antigravity`, `GEMINI.md`.

- **Own Scope:** `src/app/(frontend)/akotestaa/shellproto/`, `src/app/(frontend)/api/events/route.ts`, shared Payload/app features, and architecture diagrams (`docs/*.puml`, `docs/ARKKITEHTUURI.md`).
- **Off-Limits (Antigravity):** Never read, modify, refactor, or delete files in:
  - `src/lib/akocoreproto-antigravity/`
  - `src/app/(frontend)/api/akocoreproto-antigravity/`
  - `src/app/(frontend)/akocoreproto-antigravity/`
  - `docs/sql/001_akocoreproto_antigravity_schema.sql`
  - `GEMINI.md`
- **Database Boundary:** Never target the `junailijat_antigravity` database or modify `.env.local` database settings belonging to the `akocoreproto-antigravity` branch.