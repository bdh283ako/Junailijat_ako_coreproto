# Junailijat – Sovellus- ja moduuliarkkitehtuuri

Tämä dokumentti kuvaa `shellproto`-linjan Vercel-tuotantoa, paikallista kehitysympäristöä ja shellproto-moduulirakennetta. Antigravity on uudempi, erikseen kehitettävä versio omalla Vercel-projektilla ja tietokannalla; sen arkkitehtuuri on [omassa dokumentissaan](./ARKKITEHTUURI_ANTIGRAVITY.md). Älä tulkitse tämän dokumentin kaavioita yhteiseksi deployksi tai tietokannaksi.

| Linja | Haara | Julkaisu |
| --- | --- | --- |
| `shellproto` | `main` / `feat/ako` | Erillinen Vercel-tuotantoprojekti: https://junailijat-ako-coreproto-junailijat.vercel.app |
| `akocoreproto-antigravity` | `feat/akocoreproto-antigravity` | Kehityslinja omassa Vercel-projektissa: https://junailijat-ako-coreproto-ag.vercel.app |

Tarkemmat Architecture-as-Code-lähteet shellproton osalta sijaitsevat tiedostoissa [`docs/arkkitehtuuri_vercel.puml`](./arkkitehtuuri_vercel.puml), [`docs/arkkitehtuuri_localhost.puml`](./arkkitehtuuri_localhost.puml) ja [`docs/arkkitehtuuri_shellproto.puml`](./arkkitehtuuri_shellproto.puml).

---

## 1. Käyttöympäristöt: Vercel-demo (tuotanto) vs localhost-kehitys

`shellproto`-sovellus julkaistaan kokonaisuudessaan sen omassa Vercel-projektissa (`junailijat-ako-coreproto`): https://junailijat-ako-coreproto-junailijat.vercel.app — deploy tapahtuu GitHub-CD-putkella (`main` → Production). Paikallinen kehitys (`pnpm local:dev`) on erillinen kehitysympäristö. Antigravityn deploy on erillinen ja kuvattu `ARKKITEHTUURI_ANTIGRAVITY.md`-tiedostossa.

```mermaid
flowchart TB
    Dev([Kehittäjä]) -->|git push origin main| GH[(GitHub<br/>bdh283ako/Junailijat_ako_coreproto)]
    GH -->|CD: main → Production, PR → Preview| VB["Vercel build: pnpm install + pnpm run build (next build)<br/>.vercelignore + LF (.gitattributes)"]
    VB --> RT["Vercel Functions:<br/>Next.js 16 App Router + Payload CMS 4 + Auth.js + Vercel Analytics"]
    RT -->|"DATABASE_URL tai POSTGRES_URL"| Neon[("Neon PostgreSQL<br/>Vercel-integraatio")]
    DemoUser([Demokäyttäjä]) -->|"junailijat-ako-coreproto-junailijat.vercel.app"| RT

    subgraph Local["localhost-kehitys (ensisijainen)"]
        LD["pnpm local:dev<br/>(docker compose up --wait postgres + pnpm dev)<br/>.env.local"]
        DPG[("PostgreSQL 17 Docker<br/>127.0.0.1:5432, volume postgres_data")]
        LD -->|"DATABASE_URL (.env.local)"| DPG
    end
    Dev -->|pnpm local:dev| LD
```

### Ympäristömuuttujien kerrokset

| Muuttuja | localhost-dev | Vercel (Production / Preview / Development) |
| --- | --- | --- |
| `DATABASE_URL` | `.env.local` → Docker PostgreSQL `127.0.0.1:5432` | Vercel env (Neon-integraatio) |
| `POSTGRES_URL` | ei käytössä paikallisesti | Vercel env (Neon); koodi lukee `process.env.DATABASE_URL \|\| process.env.POSTGRES_URL` (`src/payload.config.ts`) |
| `PAYLOAD_SECRET`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | `.env.local` (gitignoretty) | Vercel Secret -muuttujat, ei commitoida |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Vercelin tuotanto/preview-URL |

- **Tietokannat ovat eri instansseja**: paikallinen Docker-PG ei ole sama kuin Vercelin Neon. Payload ajaa `push: false` -tilassa, joten skeemamigraatiot Vercelin tietokantaan ajetaan tarkoituksella erikseen (`payload migrate` oikeilla env-muuttujilla) — build ei muuta skeemaa.
- **Deploy-säännöt:** älä käytä `vercel --prod` -CLI:ta Windows-koneelta (CRLF-rivinvaihdot rikkovat buildin: `ELIFECYCLE -2` / `BUILD_UTILS_SPAWN_254`); `.gitattributes` (`* text=auto eol=lf`) pitää LF-muodon ja CD-putki (git push) on ensisijainen tapa. `.vercelignore` estää `.env.*`, `*.ps1`, `node_modules`, `.next` ym. päätymisen deployiin.
- PlantUML-lähde Vercel-näkymälle: [`docs/arkkitehtuuri_vercel.puml`](./arkkitehtuuri_vercel.puml).

---

## 2. Paikallinen kehitysympäristö

Shellproton localhost-kehitys käyttää Docker Compose -PostgreSQL-kantaa ja Next.js-kehityspalvelinta. Pelkkä `pnpm dev` ei käynnistä tietokantaa; käynnistyskomennot ja paikalliset tietovirrat on kuvattu erillisessä [localhost-arkkitehtuurissa](./ARKKITEHTUURI_LOCALHOST.md). Sen Mermaid-kaavio ja [PlantUML-lähde](./arkkitehtuuri_localhost.puml) kuvaavat paikallisen ympäristön ilman julkaistuja PNG/SVG-renderöintejä.

---

## 3. Shellproto-komponentti- ja moduuliarkkitehtuuri

Vihreät moduulit on eriytetty omiin tiedostoihinsa; kaikki suunnitellut paneeli- ja hook-erottelut on toteutettu.

```mermaid
flowchart LR
    classDef coordinator fill:#fefce8,stroke:#ca8a04,stroke-width:2px,color:#1e293b
    classDef extracted fill:#ecfdf5,stroke:#059669,stroke-width:1.5px,color:#064e3b
    classDef api fill:#f8fafc,stroke:#64748b,stroke-width:1.5px,color:#0f172a

    Page["page.tsx<br/>(Tilan, välilehtien ja callbackien koordinaattori)"]:::coordinator

    subgraph ExtractedPanels["Jo erotetut UI-paneelit"]
        HubPanel["CommunityHubPanel.tsx"]:::extracted
        ProfilePanel["ProfileSettingsPanel.tsx"]:::extracted
        MapView["PksMapView.tsx<br/>(Kartta, perhe-/tapahtumafeed)"]:::extracted
        DockWindow["FloatingDockWindow.tsx<br/>(Raahattava kehys)"]:::extracted
        DebugPanels["DebugMonitorPanels.tsx<br/>(Demo-Log & DB-Feed; debug=1/true)"]:::extracted
        InspectorPanel["StoreInspectorPanel.tsx<br/>(Backscroll & JSON)"]:::extracted
        EventsPanel["EventsTabPanel.tsx<br/>(Tapahtumalista & suodatus)"]:::extracted
        FamiliesPanel["FamiliesTabPanel.tsx<br/>(Perheiden selaus & osumat)"]:::extracted
        MembersPanel["FamilyMembersPanel.tsx<br/>(Vanhemmat, lapset & läheiset)"]:::extracted
        EventChatWindow["EventChatWindow.tsx<br/>(Kelluva tapahtumachat)"]:::extracted
        EventCard["EventCard.tsx"]:::extracted
        MapPinLayer["MapPinLayer.tsx"]:::extracted
    end

    subgraph ExtractedHooks["Jo erotetut hookit"]
        HookSession["useGoogleSession.ts"]:::extracted
        HookEvents["useEventsFeed.ts"]:::extracted
        HookProfileSync["useFamilyProfileSync.ts"]:::extracted
        HookEventChat["hooks/useEventChatAndParticipations.ts"]:::extracted
    end

    subgraph Helpers["Jaetut apumoduulit"]
        ProtoData["protoData.ts"]:::extracted
        FeedClient["eventFeedClient.ts"]:::extracted
        GeoResolver["mapGeoResolver.ts"]:::extracted
        GCalHelper["googleCalendar.ts"]:::extracted
        PksAreas["pksAreas.ts"]:::extracted
    end

    subgraph ExternalDeps["Ulkoiset riippuvuudet"]
        EnrollmentFlow["useEnrollmentFlow"]:::extracted
        EnrollmentModal["FamilyEnrollmentModal"]:::extracted
    end

    subgraph ApiLayer["Next.js App Router API-rajapinnat"]
        ApiAuth["/api/auth/[...nextauth]"]:::api
        ApiEvents["/api/events"]:::api
        ApiAllEvents["/api/allevents"]:::api
        ApiProfile["/api/family-profile"]:::api
        ApiFamilies["/api/families"]:::api
        ApiChat["/api/chat"]:::api
        ApiParticipations["/api/participations"]:::api
        ApiMatch["/api/match"]:::api
        ApiCommunityState["/api/community-state"]:::api
    end

    LocalStorage[("localStorage<br/>(transientti UI-tila)")]:::api

    Page --> HubPanel
    Page --> ProfilePanel
    Page -->|tapahtuma- ja osallistumiskäsittelijät| MapView
    Page --> ProtoData

    Page --> DebugPanels
    Page --> InspectorPanel
    Page --> EventsPanel
    Page --> FamiliesPanel
    Page --> MembersPanel

    DebugPanels --> DockWindow : käyttää kehystä
    EventChatWindow --> DockWindow : käyttää kehystä

    Page --> HookSession
    Page --> HookEvents
    Page --> HookProfileSync
    Page --> HookEventChat

    EventsPanel --> GCalHelper
    MapView --> GCalHelper
    MapView --> GeoResolver
    MapView --> MapPinLayer
    MapView --> PksAreas
    HookEvents --> FeedClient
    HookEventChat --> ApiChat
    HookEventChat --> ApiParticipations

    Page --> EnrollmentFlow
    Page --> EnrollmentModal

    HookSession --> ApiAuth : GET session / POST signin & signout
    HookEvents --> ApiEvents : GET /api/events
    HookProfileSync --> ApiProfile : GET & PUT /api/family-profile
    HookProfileSync --> LocalStorage : transientti UI-tila\n(ei PII-dataa)
```

### UI-koordinaattori, kerrokset ja tapahtumasuodatus

`page.tsx` koordinoi shellproton profiili- ja näkymätilaa, välilehtiä, valittuja suodattimia sekä paneeleille välitettäviä callbackeja. Paneelien renderöinti ja rajatut sivuvaikutukset kuuluvat erotetuille komponenteille ja hookeille; uutta toiminnallisuutta ei pidä kasata koordinaattoriin ilman perusteltua syytä.

Debug-monitorit ovat piilossa, ellei URL sisällä `debug=1` tai `debug=true`. Kelluvat debug-paneelit käyttävät `z-index`-kerrosta `2000`, jotta ne jäävät kartan ja muiden kelluvien käyttöliittymäelementtien päälle. Tämä on shellproton toteutustason kerrossääntö, ei yleinen UI-tyyliohje.

Tapahtumalistan suodatus etenee toteutuksessa seuraavasti:

1. Tapahtumille ratkaistaan karttakoordinaatit; sijainti- ja aluerajaus (`maxDistanceKm`, valitut kaupungit) sekä etäisyysjärjestys muodostavat pohjan.
2. Käyttäjän nopeat ikä- ja tekstihakusuodattimet rajataan pohjaan.
3. Oletusrajaus soveltaa asetettuja ikä-, maksuttomuus- ja viikonloppu-/iltapreferenssejä. Osumat järjestetään suosikkitoimintojen osumien ja etäisyyden mukaan.
4. Jos oletusrajaus poistaisi kaikki tulokset mutta nopeiden suodattimien jälkeen tuloksia on, näytetään nopeat suodattimet täyttävät tulokset fallbackina.

Karttanäkymän oletusrajaus tehdään erillisessä polussa. Jos se ei tuota yhtään osumaa, kartta näyttää kaikki käytettävissä olevat tapahtumat fallbackina. Älä oleta, että listan nopeat ikä- ja tekstisuodattimet rajaavat myös kartan tapahtumia samalla tavalla.

```mermaid
flowchart LR
    Feed["API-syöte"] --> Geo["Koordinaattien ratkaisu"]
    Geo --> Area["1. Etäisyys- ja aluerajaus"]
    Area --> Quick["2. Nopeat ikä- ja tekstisuodattimet"]
    Quick --> Preset["3. Oletusrajaus ja osumajärjestys"]
    Preset -->|osumia| Results["Tapahtumalista"]
    Preset -->|ei osumia, mutta quick-tuloksia on| Fallback["Quick-tulokset fallbackina"]
    Fallback --> Results
    Feed --> MapPreset["Kartta: oletusrajaus"]
    MapPreset -->|osumia| MapResults["Kartta"]
    MapPreset -->|ei osumia| MapFallback["Kaikki tapahtumat fallbackina"]
    MapFallback --> MapResults
```