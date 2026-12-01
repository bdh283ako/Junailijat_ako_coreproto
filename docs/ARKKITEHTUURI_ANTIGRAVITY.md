# Junailijat – `akocoreproto-antigravity` & `/tuki` -arkkitehtuuri

Tämä dokumentti kuvaa rinnakkaisen PostgreSQL-pohjaisen tapahtumatietokerroksen (`akocoreproto-antigravity`) ja tukihenkilön ylläpitokonsolin (`/tuki`) arkkitehtuurin GitHubissa suoraan renderöityvinä Mermaid-kaavioina. Olemassa olevan `shellproto`-prototyypin arkkitehtuuri on kuvattu erikseen dokumentissa [`docs/ARKKITEHTUURI.md`](./ARKKITEHTUURI.md).

Ylläpidettävät Architecture-as-Code PlantUML-lähteet tälle kerrokselle:
- [`docs/arkkitehtuuri_antigravity_localhost.puml`](./arkkitehtuuri_antigravity_localhost.puml) — Paikallinen kehitysympäristö (portti 3001, eristetty `junailijat_antigravity`-kanta, ulkoiset lähteet & Gemini API)
- [`docs/arkkitehtuuri_antigravity_vercel.puml`](./arkkitehtuuri_antigravity_vercel.puml) — Tuotantoarkkitehtuuri: ensisijainen juuridomain `https://hoodeilla.fi` (rinnakkaisosoite `kylillä.fi` / `xn--kylill-gua.fi` → 301 `hoodeilla.fi`), Cloudflare DNS (CNAME flattening) & Email Routing (`tuki@hoodeilla.fi`, `tietosuoja@hoodeilla.fi`), erillinen Vercel-projekti (`junailijat-ako-coreproto-ag.vercel.app`, `prj_Xk5eZVCLadL8vKIrcGU0E8Q3Vptt`, Production Branch `feat/akocoreproto-antigravity`) ja eristetty Neon-resurssi (`junailijat-ag-db` / `store_1DEygyOn5zBrxsev`)
- [`docs/arkkitehtuuri_antigravity_moduulit.puml`](./arkkitehtuuri_antigravity_moduulit.puml) — Moduuli- ja komponenttiarkkitehtuuri (`src/lib/akocoreproto-antigravity/`, `/api/akocoreproto-antigravity/*`, `/tuki`)
- Kanoninen tietomalli ja normalisointiputki (**Canonical Data Model (CDM), Normalization & Deduplication**): [`docs/KANONISOINTI.md`](./KANONISOINTI.md)
- Yhtenäinen luokittelu (**Taxonomy / Controlled Vocabulary**): [`docs/TAKSONOMIA.md`](./TAKSONOMIA.md)
- Syötekohtainen kuvaus seurakunnille: [`docs/SEURAKUNNAT_API.md`](./SEURAKUNNAT_API.md)
- SQL-skeema: [`docs/sql/001_akocoreproto_antigravity_schema.sql`](./sql/001_akocoreproto_antigravity_schema.sql)

> **Tietoturva ja pääsynhallinta (yleiskuvaus):** Sovelluskerrokset, ympäristökonfiguraatiot, eristetty tietokanta, ylläpito- ja synkronointirajapinnat sekä datan käsittely on suojattu kerrostetuilla palvelinpuolen pääsynhallinta-, rajaus- ja kiintiömekanismeilla. Yksityiskohtaisia operatiivisia suojauskonfiguraatioita ei julkaista julkisessa repositoriossa.

---

## 0. Tuotanto- ja domain-arkkitehtuuri (`hoodeilla.fi` & `kylillä.fi`)

Sama Next.js 16 + Payload CMS 4 -sovellus palvelee **kahta aluetta domain-pohjaisesti (`Host`-otsikko / `regions.ts`)**:
- **`https://hoodeilla.fi` (Pääkaupunkiseutu):** karttafokus Helsinki–Espoo–Vantaa–Kauniainen; datalähteet **Linked Events**, **Lähellä.fi**, **Seurakunnat** ja **Karo EventPulse**.
- **`https://kylillä.fi` (`xn--kylill-gua.fi`, Kajaani & Kainuu):** karttafokus Kajaani; datalähteet **Lähellä.fi (Kajaani/Kainuu)** ja **Seurakunnat (Kainuun seurakunnat)**. Pääkaupunkiseutu-kohtaiset **Linked Events** ja **Karo EventPulse** rajataan pois.

DNS-hallinta ja saapuvan sähköpostin edelleenlähetys (mm. `tuki@hoodeilla.fi`, `tietosuoja@hoodeilla.fi`) hoidetaan **Cloudflare Free** -kerroksessa, ja sovellus ajetaan **Vercel Hobby** -ympäristössä eristettyä **Neon PostgreSQL** -tietokantaa vasten.

```mermaid
flowchart LR
    UserPks([Perhekäyttäjä · PKS]) -->|"https://hoodeilla.fi"| CF["Cloudflare DNS (Free)<br/>CNAME flattening → Vercel<br/>+ Email Routing (tuki / tietosuoja)"]
    UserKaj([Perhekäyttäjä · Kajaani]) -->|"https://kylillä.fi (xn--kylill-gua.fi)"| CF
    Support([Tukihenkilö]) -->|"https://hoodeilla.fi/tuki"| CF

    CF -->|"DNS / Edge"| Vercel["Vercel (junailijat-ako-coreproto-ag)<br/>Next.js 16.4.6 + Payload CMS 4<br/>Host-pohjainen aluetunnistus (regions.ts)"]
    CF -->|"Email Routing (inbound)"| Inbox["Ylläpidon / toiminimen<br/>sähköpostilaatikko"]

    Vercel --> Neon[("Neon PostgreSQL (EU fra1)<br/>junailijat-ag-db")]
    Vercel --> FeedsPks(("PKS: Linked Events · Lähellä.fi<br/>Seurakunnat · Karo EventPulse"))
    Vercel --> FeedsKaj(("Kajaani/Kainuu: Lähellä.fi<br/>+ Kainuun seurakunnat"))
    Vercel --> Gemini(("Google Gemini API"))
    Vercel --> Resend(("Resend HTTP API (EU)<br/>ulosmenevät kutsut"))
```

---

## 1. Eristetty kehitys- ja ajonäkymä (portti 3001 vs. portti 3000)

`akocoreproto-antigravity` pyörii rinnakkain alkuperäisen `shellproto`-sovelluksen kanssa omassa eristetyssä tietokannassaan (`junailijat_antigravity`) samassa Docker PostgreSQL 17 -kontissa koskematta alkuperäiseen `junailijat`-kantaan tai Neonin tuotantokantaan.

```mermaid
flowchart TB
    Support([Tukihenkilö]) -->|"http://localhost:3001/tuki"| TukiUI["/tuki — Yhtenäinen tukikonsoli<br/>(syötteet, haku, rinnakkaisvertailu,<br/>Seurakunnat vs. EventPulse, moderointi, Gemini)"]
    Dev([Kehittäjä]) -->|"pnpm dev:antigravity"| Runtime

    subgraph Runtime["Next.js 16.4.6 Dev (portti 3001)"]
        TukiUI --> ApiTuki["/api/akocoreproto-antigravity/tuki/*<br/>overview · config · venues · events · duplicates · diagnose · test-email"]
        TukiUI --> ApiSync["/api/akocoreproto-antigravity/feeds/sync<br/>POST"]
        TukiUI --> ApiEvents["/api/akocoreproto-antigravity/events<br/>+ /feed.jsonld (GET)"]
        ApiEmail["/api/akocoreproto-antigravity/email/invite-coparent<br/>POST (kirjautunut käyttäjä)"]
        TukiUI -.->|"rinnakkaisvertailu (vain luku)"| LegacyEvents["/api/events (shellproto)<br/>sis. karo-eventpulse-feed"]
    end

    subgraph DockerPG["Docker PostgreSQL 17 (127.0.0.1:5432)"]
        AgDB[("junailijat_antigravity<br/>ag_venues · ag_events · ag_sync_runs<br/>ag_feed_configs · ag_support_users · ag_email_log")]
        MainDB[("junailijat (koskematon)<br/>Payload CMS -taulut")]
    end

    ApiSync --> AgDB
    ApiEvents --> AgDB
    ApiTuki --> AgDB
    ApiEmail --> AgDB

    ApiSync --> LE(("Linked Events<br/>Hki · Espoo · Vantaa"))
    ApiSync --> Lahella(("Lähellä.fi v1/integration<br/>+ Lähde: Lähellä.fi"))
    ApiSync --> KML(("Kirkontapahtumat.fi KML<br/>Hki/Töölö · Espoo · Kauniainen"))
    ApiSync --> Vantaa(("Vantaan seurakunnat<br/>WP-JSON /events & /venues"))
    ApiSync --> Gemini(("Google Gemini API<br/>@google/genai"))
    ApiTuki --> Gemini
    ApiTuki --> Resend(("Resend HTTP API<br/>EU eu-west-1 · resend.anakana.fi"))
    ApiEmail --> Resend
    LegacyEvents -.->|"rinnakkaisvertailu"| KaroEP(("EventPulse (Karo)<br/>virallinen rinnakkaislähde & benchmark"))
```

### Kerrosrajat ja pyyntöpolku

Antigravityn käyttöliittymä ei käytä tietokantaa suoraan. `/tuki`-reitin palvelinsivu tekee pääsynhallinnan; `UnifiedSupportConsole` vastaa tukinäkymän käyttöliittymästä. Käyttöliittymä kutsuu App Routerin API-reittejä, jotka käyttävät `src/lib/akocoreproto-antigravity/`-palvelu- ja tietokerrosta. Adapterit ovat ainoa ulkoisten tapahtumalähteiden sisääntulokerros.

Syötteen synkronoinnissa kerrosjärjestys on adapterin raakadata → deterministinen geo- ja kuntavalidointi → sääntöpohjainen hyväksyntä/hylkäys → valinnainen GenAI vain harmaan alueen luokitteluun → idempotentti PostgreSQL-upsert. Julkinen tapahtumasyöte ja `/tuki` lukevat tietoa API-reittien kautta. Älä ohita näitä rajoja tekemällä selainpuolen tietokantayhteyttä tai antamalla GenAI:lle geo-validointia.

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

    ag_email_log {
        bigserial id PK
        text user_id
        text recipient_domain
        text template
        text provider
        text status
        text external_id
        text error
        timestamptz created_at
    }
```

### Pääsynhallinta (`/tuki` ja `feeds/sync`)
- **Tuotanto & Vercel Preview (fail-closed):** `/tuki`, `/akocoreproto-antigravity/tuki`, `/api/akocoreproto-antigravity/tuki/*` sekä selaimen `POST /api/akocoreproto-antigravity/feeds/sync` vaativat valtuutetun tukiryhmän jäsenyyden (`src/lib/akocoreproto-antigravity/tuki-auth.ts`): **Payload CMS `admins`**, Google OAuth -sähköpostin ympäristömuuttujassa `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS` tai aktiivisen rivin `ag_support_users`-taulussa.
- **Automaatio:** `feeds/sync` hyväksyy lisäksi `Authorization: Bearer <CRON_SECRET>` tai `x-sync-secret: <FEEDS_SYNC_SECRET>` -otsikon.

### Transaktiosähköposti (Vercel & Resend — `resend.anakana.fi`)
- **HTTP API ilman SMTP:tä:** Vercel ei tarjoa omaa SMTP-palvelinta ja estää uloslähtevän portin 25; lisäksi serverless-funktiot sammuvat heti vastauksen palauttamisen jälkeen. Sähköpostit lähetetään siksi `src/lib/akocoreproto-antigravity/email.ts`-moduulista suoraan Resendin HTTP API:lla (`await fetch('https://api.resend.com/emails')`, 15 s aikakatkaisu) ennen `NextResponse`-palautusta.
- **Oma lähetysalidomaini:** Oletuslähettäjä on `PerhePiiri <no-reply@resend.anakana.fi>` (ylikirjoitettavissa muuttujilla `AG_EMAIL_FROM` ja `AG_EMAIL_REPLY_TO`), jolloin päädomainin DNS ja mahdollinen Google Workspace -sähköposti pysyvät erillään. Resendin EU-alue (`eu-west-1` Ireland) + DKIM/SPF/MX/DMARC-tietueet varmistavat toimitettavuuden ja tietosuojan.
- **Turvallinen varatila & kiintiö:** Jos `RESEND_API_KEY` ei ole asetettu, moduuli toimii `log-only`-tilassa kaatamatta sovellusta. Kaikki lähetykset kirjataan minimoituna (`recipient_domain`, ei vastaanottajan täyttä osoitetta) `ag_email_log`-tauluun ja kiintiö rajoitetaan **10 viestiin / 24 h / käyttäjä**.
- **Käyttökohteet:** Toisen vanhemman perhekutsu (`POST /api/akocoreproto-antigravity/email/invite-coparent`) sekä `/tuki`-konsolin **Testisähköposti**-toiminto (`GET`/`POST /api/akocoreproto-antigravity/tuki/test-email`).

---

## 4. Arkkitehtuurivertailu: `shellproto` vs. `akocoreproto-antigravity`

| Osa-alue | `shellproto` (`/api/events`) | `akocoreproto-antigravity` (`/tuki`) |
| --- | --- | --- |
| **Tapahtumien tallennus** | Kevyt lennossa tehtävä haku + 60 s palvelinvälimuisti | Pysyvä PostgreSQL (`ag_venues`, `ag_events`, suomen FTS) |
| **Paikkatietojen tarkistus** | Kevyt paikkatietoratkaisu ja alue-fallbackit | Deterministinen geo- ja kuntavalidointi (`exact` / `fallback` / `unverified`) + manuaalinen varmennus |
| **Seurakunnat & EventPulse** | `karo-eventpulse-feed` (Karon EventPulse-syöte, arvokas inspiraatio ja benchmark) | Rinnakkainen kokonaisuus: `karo-eventpulse` (prioriteetti 1 deduplikoinnissa) + avoin `seurakunnat`-adapteri |
| **Luokittelu** | Avainsanapohjainen | Hybridi deterministinen + harmaan alueen Gemini-luokittelu (`perhe-ja-harrastus` vs. `tuki-ja-mielenterveys`) |
| **Ylläpito & tuki** | Konfigurointi kooditasolla | Selaimessa toimiva `/tuki`-konsoli: asetukset, moderointi, vertailut & Gemini-tukiapuri |
