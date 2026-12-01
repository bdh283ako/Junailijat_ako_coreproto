# Junailijat

Junailijat auttaa pääkaupunkiseudun lapsiperheitä löytämään tapahtumia ja yhteisöjä. Tämä repositorio sisältää kaksi erillistä kehityslinjaa:

- **shellproto** on perheille suunnattu julkaistu prototyyppi. `main` on sen tuotantolinja ja `feat/ako` sen kehityslinja.
- **akocoreproto-antigravity** (`https://hoodeilla.fi`, rinnakkaisosoite `kylillä.fi` / `xn--kylill-gua.fi`) on uudempi kehityslinja, jossa kehitetään tapahtumatietokerrosta, perheyhteisöä ja tukikonsolia. Se toimii haarassa `feat/akocoreproto-antigravity`.

Linjat käyttävät omia Vercel-projektejaan ja tietokantojaan. **Git-haara ei yksin eristä deployta tai kantaa**: varmista ennen pushia ja tietokantatoimia oikea haara, Vercel-kohde ja tietokanta.

## Arkkitehtuurin yleiskuva

Molemmat linjat ovat samassa Git-repositoriossa, mutta niiden julkaisut ja datavarastot ovat erilliset.

```mermaid
flowchart LR
    User([Perhekäyttäjä]) --> ShellUI["shellproto-käyttöliittymä"]
    ShellUI --> ShellAPI["Shellproton API ja Payload CMS"]
    ShellAPI --> ShellDB[("Shellproton oma PostgreSQL")]

    Support([Tukihenkilö / Käyttäjä]) --> CF["Cloudflare DNS<br/>hoodeilla.fi (PKS) · kylillä.fi (Kajaani)"]
    CF --> AgUI["Antigravity (hoodeilla.fi & /tuki)"]
    AgUI --> AgAPI["Antigravityn API ja tietokerros"]
    AgAPI --> AgDB[("Antigravityn oma PostgreSQL")]
    AgAPI --> Feeds["Linked Events · Lähellä.fi · Seurakunnat · EventPulse"]

    ShellUI -. "oma Vercel-projekti" .-> ShellAPI
    AgUI -. "oma Vercel-projekti" .-> AgAPI
```

Yksityiskohtaiset kaaviot ja järjestelmärajat ovat [shellproton arkkitehtuurissa](./docs/ARKKITEHTUURI.md), [Antigravityn arkkitehtuurissa](./docs/ARKKITEHTUURI_ANTIGRAVITY.md) ja niiden PlantUML-lähteissä. Käyttöliittymän nykyiset ulkoasu- ja saavutettavuusvaatimukset ovat [UI-suunnitteluperiaatteissa](./docs/UI_DESIGN_PRINCIPLES.md).

## Käynnistys paikallisesti

Edellytykset: Node.js, pnpm sekä Docker ja Docker Compose.

1. Valitse työstettävän linjan haara ja asenna riippuvuudet:

   ```sh
   pnpm install
   ```

2. Luo paikallinen `.env.local` oman ympäristösi `.env.example`-mallin pohjalta. Älä commitoi ympäristötiedostoja tai salaisuuksia.
3. Käynnistä tietokanta ja sovellus:

   ```sh
   # Shellproto, portti 3000
   pnpm local:dev

   # Antigravity, eristetty paikallinen kanta ja portti 3001
   pnpm local:dev:antigravity
   ```

Pelkkä `pnpm dev` käynnistää Next.js-kehityspalvelimen, ei tietokantaa. Tietokannan voi käynnistää erikseen komennolla `pnpm db:up`.

## Ympäristömuuttujat

Shellproton paikallinen ajo käyttää tyypillisesti `DATABASE_URL`, `PAYLOAD_SECRET`, `AUTH_SECRET`, `AUTH_GOOGLE_ID` ja `AUTH_GOOGLE_SECRET` -muuttujia. Antigravityn integraatiot voivat lisäksi tarvita esimerkiksi `GEMINI_API_KEY` (tai `GOOGLE_API_KEY`), `TUKI_ALLOWED_EMAILS` / `TUKI_ALLOWED_DOMAINS`, syötteiden ajoavaimia ja sähköpostiasetuksia. Käytä vain valitun haaran `.env.example`-mallia ja sen arkkitehtuuridokumenttia; älä jaa tai lisää salaisuuksia versionhallintaan.

## Julkaisu- ja tietokantarajat

- Shellproton tuotanto ja kehitys julkaistaan shellproton omassa Vercel-projektissa.
- Antigravitylla on erillinen Vercel-projekti ja eristetty Neon-tietokanta.
- Älä suorita shellproton tuotantokantaan migraatioita tai synkronointeja Antigravity-haarasta. Tarkista kohde aina ennen tietokantatoimia.

## Dokumentit ja työskentelyohjeet

- [CONTRIBUTING.md](./CONTRIBUTING.md) — haaratyönkulku, tarkistukset ja selain-/saavutettavuustestaus.
- [AGENTS.md](./AGENTS.md) — kaikkien agenttien yhteiset operatiiviset rajat ja Definition of Done.
- [GEMINI.md](./GEMINI.md) — Antigravity-haaran erityiset rajat.
- [ARKKITEHTUURI.md](./docs/ARKKITEHTUURI.md), [ARKKITEHTUURI_LOCALHOST.md](./docs/ARKKITEHTUURI_LOCALHOST.md) ja [ARKKITEHTUURI_ANTIGRAVITY.md](./docs/ARKKITEHTUURI_ANTIGRAVITY.md) — linjakohtaiset tekniset kaaviot ja toteutuskuvaukset.
- [UI_DESIGN_PRINCIPLES.md](./docs/UI_DESIGN_PRINCIPLES.md) — aktiivinen UI- ja saavutettavuusperiaatteiden lähde.
- [KAYTTOLIITTYMAN_TERMISTO.md](./docs/KAYTTOLIITTYMAN_TERMISTO.md) (**UI Terminology & Brand Copy Glossary**) — virallinen käyttöliittymäsanasto (`Hoodit`, `hoodeilla.fi`, `kylillä.fi`, `Pääkaupunkiseutu`, `Tralalero Taapero`).
- [TAKSONOMIA.md](./docs/TAKSONOMIA.md) (**Taxonomy / Controlled Vocabulary**) — yhtenäiset 5 + 1 ikäryhmää ja 14 PTV/OKM/YSO-pääteemaa.
- [KANONISOINTI.md](./docs/KANONISOINTI.md) (**Canonical Data Model (CDM), Source Mapping, Normalization & Deduplication**) — tapahtumadatan normalisointiputki, Digitransit-geokoodaus, duplikaattien poisto ja järjestäjien yhdistäminen.
- [API-dokumentit](./docs/) — ulkoisten lähteiden rajapintakuvaukset (mm. [SEURAKUNNAT_API.md](./docs/SEURAKUNNAT_API.md)).
- [CHANGELOG.md](./CHANGELOG.md) — Antigravityn historia; [CHANGELOG_SHELLPROTO.md](./CHANGELOG_SHELLPROTO.md) — shellproton historia.
- `.clinerules/` sisältää Cline-kokeilun historialliset säännöt, eikä ole aktiivinen ohjeiden lähde.
