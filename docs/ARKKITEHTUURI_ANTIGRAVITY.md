# Junailijat – `akocoreproto-antigravity` & `/tuki` -arkkitehtuuri

Tämä dokumentti kuvaa rinnakkaisen PostgreSQL-pohjaisen tapahtumatietokerroksen (`akocoreproto-antigravity`) ja tukihenkilön ylläpitokonsolin (`/tuki`) arkkitehtuurin GitHubissa suoraan renderöityvinä Mermaid-kaavioina. Olemassa olevan `shellproto`-prototyypin arkkitehtuuri on kuvattu erikseen dokumentissa [`docs/ARKKITEHTUURI.md`](./ARKKITEHTUURI.md).

Ylläpidettävät Architecture-as-Code PlantUML-lähteet tälle kerrokselle:
- [`docs/arkkitehtuuri_antigravity_localhost.puml`](./arkkitehtuuri_antigravity_localhost.puml) — Paikallinen kehitysympäristö (portti 3001, eristetty `junailijat_antigravity`-kanta, ulkoiset lähteet & Gemini API)
- [`docs/arkkitehtuuri_antigravity_vercel.puml`](./arkkitehtuuri_antigravity_vercel.puml) — Erillinen Vercel-projekti (`junailijat-ako-coreproto-ag.vercel.app`, `prj_Xk5eZVCLadL8vKIrcGU0E8Q3Vptt`, Production Branch `feat/akocoreproto-antigravity`, eristetty Neon-resurssi `junailijat-ag-db` / `store_1DEygyOn5zBrxsev`)
- [`docs/arkkitehtuuri_antigravity_moduulit.puml`](./arkkitehtuuri_antigravity_moduulit.puml) — Moduuli- ja komponenttiarkkitehtuuri (`src/lib/akocoreproto-antigravity/`, `/api/akocoreproto-antigravity/*`, `/tuki`)
- Syötekohtainen kuvaus seurakunnille: [`docs/SEURAKUNNAT_API.md`](./SEURAKUNNAT_API.md)
- SQL-skeema: [`docs/sql/001_akocoreproto_antigravity_schema.sql`](./sql/001_akocoreproto_antigravity_schema.sql)

---

## 1. Eristetty kehitys- ja ajonäkymä (portti 3001 vs. portti 3000)

`akocoreproto-antigravity` pyörii rinnakkain alkuperäisen `shellproto`-sovelluksen kanssa omassa eristetyssä tietokannassaan (`junailijat_antigravity`) samassa Docker PostgreSQL 17 -kontissa koskematta alkuperäiseen `junailijat`-kantaan tai Neonin tuotantokantaan.

```mermaid
flowchart TB
    Support([Tukihenkilö]) -->|"http://localhost:3001/tuki"| TukiUI["/tuki — Yhtenäinen tukikonsoli<br/>(syötteet, haku, rinnakkaisvertailu,<br/>Seurakunnat vs. EventPulse, moderointi, Gemini)"]
    Dev([Kehittäjä]) -->|"pnpm dev:antigravity"| Runtime

    subgraph Runtime["Next.js 16.4.6 Dev (portti 3001)"]
        TukiUI --> ApiTuki["/api/akocoreproto-antigravity/tuki/*<br/>overview · config · venues · events · diagnose"]
        TukiUI --> ApiSync["/api/akocoreproto-antigravity/feeds/sync<br/>POST"]
        TukiUI --> ApiEvents["/api/akocoreproto-antigravity/events<br/>+ /feed.jsonld (GET)"]
        TukiUI -.->|"rinnakkaisvertailu (vain luku)"| LegacyEvents["/api/events (shellproto)<br/>sis. karo-eventpulse-feed"]
    end

    subgraph DockerPG["Docker PostgreSQL 17 (127.0.0.1:5432)"]
        AgDB[("junailijat_antigravity<br/>ag_venues · ag_events<br/>ag_sync_runs · ag_feed_configs")]
        MainDB[("junailijat (koskematon)<br/>Payload CMS -taulut")]
    end

    ApiSync --> AgDB
    ApiEvents --> AgDB
    ApiTuki --> AgDB

    ApiSync --> LE(("Linked Events<br/>Hki · Espoo · Vantaa"))
    ApiSync --> Lahella(("Lähellä.fi v1/integration<br/>+ Lähde: Lähellä.fi"))
    ApiSync --> KML(("Kirkontapahtumat.fi KML<br/>Hki/Töölö · Espoo · Kauniainen"))
    ApiSync --> Vantaa(("Vantaan seurakunnat<br/>WP-JSON /events & /venues"))
    ApiSync --> Gemini(("Google Gemini API<br/>@google/genai"))
    ApiTuki --> Gemini
    LegacyEvents -.->|"vain luku -benchmark"| KaroEP(("EventPulse (Karo)<br/>korvataan seurakunnat-lähteellä"))
```

---

## 2. Tapahtumaputki: deterministinen geo & hybridi luokittelu

Paikkatieto- ja aikalogiikka pysyy **100 % deterministisenä** (`venueNormalizer.ts`), eikä LLM koskaan arvaa koordinaatteja tai katuosoitteita. Semanttinen luokittelu jakaa hyväksytyt tapahtumat kahteen kategoriaan: `perhe-ja-harrastus` sekä `tuki-ja-mielenterveys` (nuorten mielenterveys- ja perheiden kriisituki).

```mermaid
flowchart LR
    subgraph Sources["Avoimet lähteet"]
        S1["Linked Events"]
        S2["Lähellä.fi"]
        S3["Seurakunnat<br/>(KML + Vantaa WP-JSON)"]
    end

    subgraph Pipeline["synkronointiputki (repository.ts)"]
        Cfg["ag_feed_configs<br/>(aikakatkaisu, sivukoko,<br/>estosanat, kytkimet)"]
        Geo["1. Deterministinen geo<br/>(venueNormalizer.ts:<br/>PKS-rajat & kuntavalidointi)"]
        Det["2. Sääntöpohjainen suodatus<br/>(perhe/nuoriso vs. aikuiskielto<br/>& tukipalvelut)"]
        AI["3. Harmaan alueen GenAI<br/>(classifier-genai.ts +<br/>SHA-256-välimuisti)"]
        Upsert["4. PostgreSQL UPSERT<br/>(suojaa verified_manually)"]
    end

    S1 --> Geo
    S2 --> Geo
    S3 --> Geo
    Cfg -.-> Pipeline
    Geo --> Det
    Det -->|"selvä hyväksyntä / hylkäys"| Upsert
    Det -->|"harmaa alue"| AI
    AI -->|"perhe-ja-harrastus /<br/>tuki-ja-mielenterveys / hylatty"| Upsert
```

---

## 3. Tietokantaskeema (`junailijat_antigravity`)

```mermaid
erDiagram
    ag_venues ||--o{ ag_events : "venue_id"
    ag_feed_configs ||--o{ ag_sync_runs : "source"

    ag_venues {
        serial id PK
        text venue_key UK
        text name
        text street_address
        text postal_code
        text municipality
        double lat
        double lon
        text geo_confidence
        boolean verified_manually
        timestamptz updated_at
    }

    ag_events {
        text id PK
        text source
        text source_id
        integer venue_id FK
        text title
        timestamptz start_time
        timestamptz recurrence_end
        text content_category
        text classification_method
        text classification_hash
        boolean is_active
        tsvector search_vector
    }

    ag_sync_runs {
        serial id PK
        text source
        text status
        integer raw_count
        integer filtered_count
        integer upserted_count
        integer expired_count
        integer duration_ms
        text error_message
        timestamptz fetched_at
    }

    ag_feed_configs {
        text source PK
        boolean enabled
        integer timeout_ms
        integer page_size
        integer max_pages
        boolean include_general_fallback
        boolean physical_places_only
        boolean genai_enabled
        text[] extra_exclude_keywords
        text notes
        timestamptz updated_at
    }

    ag_support_users {
        serial id PK
        text email UK
        text display_name
        text role
        boolean is_active
        text added_by
        text notes
        timestamptz updated_at
    }
```

### Pääsynhallinta (`/tuki` ja `feeds/sync`)
- **Tuotanto & Vercel Preview (fail-closed):** `/tuki`, `/akocoreproto-antigravity/tuki`, `/api/akocoreproto-antigravity/tuki/*` sekä selaimen `POST /api/akocoreproto-antigravity/feeds/sync` vaativat valtuutetun tukiryhmän jäsenyyden (`src/lib/akocoreproto-antigravity/tuki-auth.ts`): **Payload CMS `admins`**, Google OAuth -sähköpostin ympäristömuuttujassa `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS` tai aktiivisen rivin `ag_support_users`-taulussa.
- **Automaatio:** `feeds/sync` hyväksyy lisäksi `Authorization: Bearer <CRON_SECRET>` tai `x-sync-secret: <FEEDS_SYNC_SECRET>` -otsikon.

---

## 4. Ero nykyiseen `shellproto`-toteutukseen (vertailu)

| Osa-alue | Nykyinen `shellproto` (`/api/events`) | `akocoreproto-antigravity` (`/tuki`) |
| --- | --- | --- |
| **Tapahtumien tallennus** | Haetaan lennossa + 60 s palvelinvälimuisti | Pysyvä PostgreSQL (`ag_venues`, `ag_events`, suomen FTS) |
| **Paikkatietojen laatu** | Fallback-koordinaatit; vääriä kuntia voi vuotaa | Deterministinen PKS- ja kuntavalidointi (`exact` / `fallback` / `unverified`) + manuaalinen varmennus |
| **Seurakunnat** | `karo-eventpulse-feed` (AI Studio -proto, Helsinki/Töölö) | Avoin kaksihaarainen `seurakunnat`-adapteri (Helsinki, Espoo, Vantaa, Kauniainen) |
| **Luokittelu** | Avainsanapohjainen | Hybridi deterministinen + harmaan alueen Gemini-luokittelu (`perhe-ja-harrastus` vs. `tuki-ja-mielenterveys`) |
| **Ylläpito & tuki** | Koodimuutoksia vaativa | Selaimessa toimiva `/tuki`-konsoli: asetukset, moderointi, vertailut & Gemini-tukiapuri |
