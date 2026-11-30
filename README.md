# Junailijat – Perheiden tapahtuma- ja yhteisöprototyyppi (`shellproto`)

> **Huomio:** Tämä repositorio on Haaga-Helian opintojaksoon **`DIG002AS2A-3021`** liittyvä kehitys- ja arkkitehtuuriprototyyppi. Älä syötä demo- tai kehitysympäristöön oikeita kotiosoitteita tai arkaluonteisia henkilötietoja.

## Kurssiyhteys ja tiimi

* **Opintojakso:** **Innovointi ja prototyypin rakentaminen** (`DIG002AS2A-3021`, `5 op`, suomi, Haaga-Helia ammattikorkeakoulu – IT-tradenomi, Digitaaliset palvelut)
* **Toteutuksen opettajat:** Heikki Hietala ja Pekka Karimaa
* **Tiimi (`Junailijat`):** Antti, Karo, Jutta ja Niina
* **Demo ja pitch:** 8.12.2026

### Kurssin ydin ja osaamistavoitteet (`DIG002AS2A`)

Opintojakson ytimessä on käytännön ongelman tunnistaminen, ideointi ja konseptointi tiimissä sekä toimivan prototyypin rakentaminen, testaaminen ja vakuuttava esittäminen (pitchaus) visuaalisia apuvälineitä hyödyntäen. Keskeisiä sisältöalueita ovat:

* Innovointiprosessi ja luova ongelmanratkaisu
* Ideointi- ja konseptointimenetelmät
* Prototypointi ja testaaminen
* Tiimityö, vuorovaikutus ja reflektio
* Pitchaus ja innovaatioiden esittäminen

*(Valinnainen täydennys Moodlesta: lisätään tähän, jos Moodlen toteutuskohtaisessa kuvauksessa on tarkempia tehtävä- tai arviointikohtia.)*

---

## Arkkitehtuuri ja dokumentaatio

### Kokonaiskuva (Mermaid)

Alla oleva kaavio yhdistää koko projektin kaksi rinnakkaista kerrosta: tuotantoprototyypin (`shellproto` + Payload CMS + Vercel/Neon) sekä uuden deterministisen tapahtumatietokerroksen ja tukikonsolin (`akocoreproto-antigravity` + `/tuki`).

```mermaid
flowchart TB
    User([Perhekäyttäjä]) -->|"/ (shellproto)"| AppUI["Next.js 16 App Router<br/>Perheet · Tapahtumat · Yhteisö · Kartta"]
    Support([Tukihenkilö]) -->|"/tuki"| TukiUI["Tukikonsoli (/tuki)<br/>Syötteet · Haku · Vertailu<br/>Seurakunnat vs. EventPulse · Moderointi"]
    Admin([CMS-ylläpitäjä]) -->|"/admin"| PayloadAdmin["Payload CMS 4 Admin"]

    subgraph CoreProto["Tuotantoprototyyppi (shellproto)"]
        AppUI --> LegacyApi["/api/events · /api/families · /api/chat<br/>/api/family-profile · /api/match"]
        AppUI --> Auth["Auth.js Google OAuth 2.0"]
        LegacyApi --> Payload["Payload CMS 4 Local API"]
        PayloadAdmin --> Payload
    end

    subgraph Antigravity["Uusi tietokerros (akocoreproto-antigravity)"]
        TukiUI --> AgSync["/api/akocoreproto-antigravity/feeds/sync"]
        TukiUI --> AgEvents["/api/akocoreproto-antigravity/events<br/>+ /feed.jsonld"]
        TukiUI --> AgTuki["/api/akocoreproto-antigravity/tuki/*"]
        AppUI --> AgEmail["/api/akocoreproto-antigravity/email/invite-coparent"]
        TukiUI -.->|"rinnakkaisvertailu (vain luku)"| LegacyApi
    end

    subgraph Databases["PostgreSQL 17"]
        MainDB[("junailijat / Neon<br/>Payload CMS -kokoelmat")]
        AgDB[("junailijat_antigravity<br/>ag_venues · ag_events · ag_sync_runs<br/>ag_feed_configs · ag_email_log")]
    end

    subgraph ExternalFeeds["Ulkoiset tietolähteet, AI & sähköposti"]
        LE(("Linked Events API<br/>Hki · Espoo · Vantaa"))
        Lahella(("Lähellä.fi v1/integration<br/>Lähde: Lähellä.fi"))
        Seurakunnat(("Seurakunnat<br/>Kirkontapahtumat KML +<br/>Vantaan seurakunnat WP-JSON"))
        EventPulse(("EventPulse (Karo)<br/>siirtymä-benchmark"))
        Gemini(("Google Gemini API<br/>harmaa alue + tukiapuri"))
        Resend(("Resend HTTP API<br/>EU · resend.anakana.fi"))
    end

    Payload --> MainDB
    AgSync --> AgDB
    AgEvents --> AgDB
    AgTuki --> AgDB
    AgEmail --> AgDB

    AgSync --> LE
    AgSync --> Lahella
    AgSync --> Seurakunnat
    AgSync --> Gemini
    AgTuki --> Gemini
    AgTuki --> Resend
    AgEmail --> Resend
    LegacyApi --> LE
    LegacyApi --> Lahella
    LegacyApi -.-> EventPulse
```

### Arkkitehtuuri- ja rajapintadokumentit (Architecture-as-Code)

Sovelluksen rakenne ja kehitysympäristö kuvataan **Architecture-as-Code**-periaatteella suoraan versionhallinnassa:

* **[Sovellus- ja moduuliarkkitehtuuri (Mermaid)](./docs/ARKKITEHTUURI.md)** – GitHubissa suoraan renderöityvät kaaviot paikallisesta `localhost`-ympäristöstä, Vercel-demosta sekä `shellproto`-moduulijaosta.
* **[`akocoreproto-antigravity` & `/tuki` -arkkitehtuuri (Mermaid)](./docs/ARKKITEHTUURI_ANTIGRAVITY.md)** – Uuden deterministisen tapahtumatietokerroksen, hybridiluokittelun, tukikonsolin ja PostgreSQL-skeeman (`ag_*`) kuvaus.
* **PlantUML-lähteet (`.puml`) omaan jatkokehitykseen:**
  * **[Paikallinen kehitysympäristö (`shellproto`)](./docs/arkkitehtuuri_localhost.puml)**
  * **[Vercel-demo ja CD-putki](./docs/arkkitehtuuri_vercel.puml)**
  * **[Shellproto-komponenttikaavio](./docs/arkkitehtuuri_shellproto.puml)**
  * **[Antigravity paikallinen arkkitehtuuri (portti 3001)](./docs/arkkitehtuuri_antigravity_localhost.puml)**
  * **[Antigravity erillinen Vercel-projekti (`junailijat-ako-coreproto-ag`)](./docs/arkkitehtuuri_antigravity_vercel.puml)**
  * **[Antigravity moduuli- ja komponenttikaavio](./docs/arkkitehtuuri_antigravity_moduulit.puml)**
* **Ulkoisten syötteiden rajapintakuvaukset:**
  * **[Linked Events API](./docs/LINKED_EVENTS_API.md)** · **[Lähellä.fi API](./docs/LAHELLA_API.md)** · **[Seurakunnat API (KML + WP-JSON)](./docs/SEURAKUNNAT_API.md)** · **[EventPulse (siirtymä-benchmark)](./docs/EVENTPULSE_API.md)**
* **[Yhtenäinen ikäryhmä- ja harrastustaksonomia (PTV + OKM + YSO)](./docs/TAKSONOMIA.md)**
* **[Käyttöliittymän suunnittelu- ja saavutettavuusperiaatteet](./docs/UI_DESIGN_PRINCIPLES.md)** & **[AI-agenttisäännöt (`.clinerules`)](./.clinerules)**

---

## Teknologiapino

* **Frontend & Fullstack:** Next.js `16.4.6` (App Router), React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS, Vercel Web Analytics (`@vercel/analytics`)
* **CMS & Tietokanta:** Payload CMS `4.0.0-beta.8` (`@payloadcms/db-postgres`), PostgreSQL `17` (`postgres:17-alpine`) Docker Compose -kontissa
* **Autentikointi:** Auth.js / NextAuth (`5.0.0-beta.32`) Google OAuth 2.0 / OIDC
* **Ulkoiset tapahtumalähteet:** EventPulse (JSON-LD), Linked Events API (Helsinki, Espoo, Vantaa) sekä Kauniaisten tapahtumahaku

---

## Pika-aloitus paikallisesti (`localhost`)

### Esivaatimukset
* Node.js `>= 22.0.0` (kehityksessä käytetty `26.13.1`)
* `pnpm` (`9`, `10` tai `11`; kehityksessä käytetty `10.34.9`)
* Docker ja Docker Compose

### Käynnistysvaiheet

1. **Siirry kehityshaaraan ja asenna riippuvuudet:**
   ```bash
   git checkout main
   pnpm install
   ```

2. **Käynnistä paikallinen PostgreSQL 17 -tietokanta Dockerilla:**
   ```bash
   pnpm db:up   # tai koko paketti kerralla: pnpm local:dev
   ```

3. **Aseta ympäristömuuttujat:**
   Luo `.env.local` kopioimalla `.env.example` ja aseta sinne tietokantayhteys (`DATABASE_URL`, paikallisesti Docker-PG; Vercelillä toimii myös `POSTGRES_URL`), `AUTH_SECRET`, `PAYLOAD_SECRET` sekä Google OAuth -tunnisteet (älä koskaan commitoi `.env*`-tiedostoja).

4. **Käynnistä kehityspalvelin:**
   ```bash
   pnpm dev
   ```
   Sovellus avautuu osoitteessa `http://localhost:3000` (kokeilunäkymä polussa `/akotestaa/shellproto`).

5. **Valinnainen kertaluonteinen vanhan datan tuonti:**
   ```bash
   pnpm data:import-legacy
   ```

---

## Ympäristöt ja deploy (Vercel-demo vs localhost)

Varsinainen **demoinstanssi pyörii nyt Vercelillä**: projekti `junailijat-ako-coreproto`, tuotanto-URL **https://junailijat-ako-coreproto-junailijat.vercel.app**.

- **CD-putki hoitaa deploymentin**: `git push origin main` → Production, PR/feature-haara → Preview. Älä deployaa `vercel --prod` -CLI:lla Windows-koneelta (CRLF-rivinvaihdot rikkovat buildin); `.gitattributes` (`* text=auto eol=lf`) pitää LF-muodon.
- **Build Vercelillä**: `pnpm run build` (= `next build`), ei `vercel.json`ia; `.vercelignore` rajaa pois `.env.*`, `*.ps1`, `node_modules`, `.next` ym.
- **Ympäristömuuttujat eri kerroksissa**: paikallisesti `.env.local` (kopio `.env.example`:stä) + Docker PostgreSQL `127.0.0.1:5432`; Vercelillä projektin env-asetuksissa (Production/Preview/Development): `DATABASE_URL`, `POSTGRES_URL` (Neon), `PAYLOAD_SECRET`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `NEXT_PUBLIC_SITE_URL`. Koodi lukee tietokannan: `process.env.DATABASE_URL || process.env.POSTGRES_URL` (`src/payload.config.ts`).
- **Eri tietokantainstanssit**: paikallinen Docker-PG ≠ Vercelin Neon; `push: false` → migraatiot hostatulle kannalle ajetaan tarkoituksella (`payload migrate`), ei buildissa.
- Devaamme pääasiassa **localhost-devissä** (`pnpm local:dev`); git push vie muutokset CD-putken kautta Verceliin.
- Kaaviot ja tarkempi kuvaus: [docs/ARKKITEHTUURI.md](./docs/ARKKITEHTUURI.md) (osio 1) ja [docs/arkkitehtuuri_vercel.puml](./docs/arkkitehtuuri_vercel.puml).

---

## Kehityskäytännöt

* Pidä `page.tsx` koordinaattorina ja pilko erilliset näkymät `*Panel.tsx` / `*View.tsx` -komponenteiksi sekä sivuvaikutukset `use*.ts`-hookeiksi.
* Säilytä `localStorage` vain kokeilunäkymien paikallisessa ja lukukuittausten kaltaisessa transientissa tilassa — pysyvä data kulkee Payloadin ja PostgreSQL:n kautta.
* Päivitä `.puml`-kaaviot ja `docs/ARKKITEHTUURI.md` aina kun rajapinnat, tietokanta tai moduulirakenne muuttuvat.
* Varmista tyyppiturvallisuus ennen muutosten viimeistelyä komennolla `npx tsc --noEmit`.