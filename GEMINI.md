# Antigravity-haaran rajat — `feat/akocoreproto-antigravity`

Tämä tiedosto sisältää vain Antigravity-kehityslinjan erityisrajat. Kaikkien haarojen yhteiset agenttiohjeet ja Architecture-as-Code Definition of Done ovat [AGENTS.md](./AGENTS.md):ssä.

## Haara, deploy ja tietokanta

- Työskentele Antigravity-tehtävissä haarassa `feat/akocoreproto-antigravity`. Sen oma Vercel-projekti on `junailijat-ako-coreproto-ag`; sen Neon-tietokanta on eristetty shellproton tuotannosta. Projektien ja tietokantojen yksityiskohtaiset yhteydet ovat [Antigravity-arkkitehtuurissa](./docs/ARKKITEHTUURI_ANTIGRAVITY.md) ja PlantUML-kaavioissa.
- Älä suorita kyselyitä, synkronointeja tai migraatioita shellproton tuotantokantaan tai `main`-haaran Neon-kantaan. Varmista kohde ennen jokaista tietokantatoimea.
- Pidä Antigravityn reitit ja UI-palvelinpuolen suojauksineen tuotantokäyttöön sopivina: stateless, idempotentit ja fail-closed. Älä siirrä kehitystilan oletuksia tuotantoon.
- **Salaisuusskannaus (`pnpm scan:secrets`):** Gitin `pre-commit`-hook tarkistaa stagetut muutokset automaattisesti jokaisessa commitissa. Erillistä täyttä `pnpm scan:secrets` (`--all`) -ajoa **ei tarvitse ajaa käsin joka muutoksella** — aja se vain ennen `main`-mergeä, julkista tuotantojulkaisua tai kun lisäät uusia env-/auth-/integraatiotiedostoja.

## Sallittu ja suojattu työskentelyalue

Sallitut Antigravity-kohteet:

- `src/lib/akocoreproto-antigravity/`
- `src/app/(frontend)/api/akocoreproto-antigravity/`
- `src/app/(frontend)/akocoreproto-antigravity/`
- `src/app/(frontend)/tuki/`
- `docs/` ja linjan `CHANGELOG.md`
- `.agents/`
- Yhteiset ohjeet vain käyttäjän erikseen pyytämissä dokumentaatiohallinnan muutoksissa.

Älä muuta ilman nimenomaista pyyntöä:

- `src/app/(frontend)/akotestaa/shellproto/` — vain read-only-tuonnit `@shellproto/pksAreas`, `mapGeoResolver` ja `eventTaxonomy` ovat sallittuja.
- `src/app/(frontend)/api/events/route.ts`
- Payload CMS:n ydinkokoelmia tai migraatioita.
- `CONTRIBUTORS.md`, `LICENSE` tai `SECURITY.md`.

## Antigravityn geo- ja luokitteluraja

- Kaikki koordinaattien, osoitteiden ja sijainnin ratkaisu on determinististä. LLM ei saa päätellä tai muuttaa katuosoitteita tai koordinaatteja.
- GenAI on sallittu vain arkkitehtuurissa kuvatuille luokittelun harmaan alueen tapauksille ja tukitoiminnoille; deterministinen varatila säilyy.
- Käytä käyttöliittymässä [UI-suunnitteluperiaatteiden](./docs/UI_DESIGN_PRINCIPLES.md) ja [käyttöliittymän termistön](./docs/KAYTTOLIITTYMAN_TERMISTO.md) mukaisia termejä ja saavutettavuusrajoja:
  - Käytä keskustelupalstasta aina brändin mukaista muotoa **`Hoodit`** (ei koskaan `Huudit`).
  - Käytä yhdistyneistä perheistä aina sanaa **`Perhemätsit`** / **`perhemätsi`** (ei koskaan `perheosumat` / `perheosuma`).
  - Kirjoita käyttöliittymässä aina **Pääkaupunkiseutu** (ei koskaan lyhennettä `PKS`).
  - Palvelun ensisijainen juuridomain on **`hoodeilla.fi`** (Pääkaupunkiseutu) ja alueellinen Kajaani/Kainuu-domain on **`kylillä.fi`** (`xn--kylill-gua.fi`).

## Versionumerointi, tagit ja CHANGELOG pushissa

- Päivitä juuren `CHANGELOG.md`, `/tuki`-konsolin versiotunniste (`UnifiedSupportConsole.tsx`) ja Git-tagi **aina ennen pushia**.
- Kehityspäivä vaihtuu **Suomen aikaa klo 00:00 (`Europe/Helsinki`)**:
  - Päivä 1 (`2026-11-29`): `0.1.x` / Git-tagi `ag-d1.x`
  - Päivä 2 (`2026-11-30`): `0.2.x` / Git-tagi `ag-d2.x`
  - Päivä 3 (`2026-12-01`): `0.3.x` / Git-tagi `ag-d3.x` (ja vastaavasti seuraavat päivät `0.<päivä>.<julkaisu>` / `ag-d<päivä>.<julkaisu>`).
- Päivän ensimmäinen julkaisu alkaa numerosta `.0` (esim. `0.3.0` / `ag-d3.0`), ja saman vuorokauden seuraavat pushit kasvattavat patch-numeroa (`.1`, `.2`, ...).
- **Yödevausjulkaisut (`-nly`):** Klo **22:00–06:00 (`Europe/Helsinki`)** välillä tehdyt pushit saavat lyhyen `-nly`-päätteen (öinen devaus) Git-tagiin, `CHANGELOG.md`-otsikkoon ja `/tuki`-versiotunnisteeseen (esim. `0.3.11-nly` / Git-tagi `ag-d3.11-nly`).

## Antigravityn Architecture-as-Code Definition of Done

Arkkitehtuurimuutosta ei ole valmis ennen kuin toteutus ja tämän haaran kuvaus vastaavat toisiaan:

- [ ] Lue ennen muutosta [docs/ARKKITEHTUURI_ANTIGRAVITY.md](./docs/ARKKITEHTUURI_ANTIGRAVITY.md), asiaankuuluvat `docs/*.puml`-kaaviot ja muutosalueeseen liittyvät skeema-/API-dokumentit.
- [ ] Päivitä muutoksen vaikutuksen mukaan kaikki kolme Antigravity-PlantUML-lähdettä: `docs/arkkitehtuuri_antigravity_localhost.puml`, `docs/arkkitehtuuri_antigravity_vercel.puml` ja `docs/arkkitehtuuri_antigravity_moduulit.puml`.
- [ ] Synkronoi vastaavat Mermaid-kaaviot ja teksti tiedostossa `docs/ARKKITEHTUURI_ANTIGRAVITY.md`; päivitä README:n yleiskuva vain, jos muutos vaikuttaa siinä näkyvään linjojen väliseen rakenteeseen.
- [ ] Päivitä juuren `CHANGELOG.md` aikajärjestyksessä oikealla `MAJOR.MINOR.PATCH`-versiolla ja `Added`, `Changed` tai `Fixed` -luokalla. Älä kirjaa shellproto-muutoksia Antigravityn lokiin.
- [ ] Noudata myös [AGENTS.md](./AGENTS.md):n yhteistä arkkitehtuurikaavioiden DoD-tarkistuslistaa.
