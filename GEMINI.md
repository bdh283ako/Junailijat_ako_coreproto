# Antigravity-haaran rajat — `feat/akocoreproto-antigravity`

Tämä tiedosto sisältää vain Antigravity-kehityslinjan erityisrajat. Kaikkien haarojen yhteiset agenttiohjeet ja Architecture-as-Code Definition of Done ovat [AGENTS.md](./AGENTS.md):ssä.

## Haara, deploy ja tietokanta

- Työskentele Antigravity-tehtävissä haarassa `feat/akocoreproto-antigravity`. Sen oma Vercel-projekti on `junailijat-ako-coreproto-ag`; sen Neon-tietokanta on eristetty shellproton tuotannosta. Projektien ja tietokantojen yksityiskohtaiset yhteydet ovat [Antigravity-arkkitehtuurissa](./docs/ARKKITEHTUURI_ANTIGRAVITY.md) ja PlantUML-kaavioissa.
- Älä suorita kyselyitä, synkronointeja tai migraatioita shellproton tuotantokantaan tai `main`-haaran Neon-kantaan. Varmista kohde ennen jokaista tietokantatoimea.
- Pidä Antigravityn reitit ja UI-palvelinpuolen suojauksineen tuotantokäyttöön sopivina: stateless, idempotentit ja fail-closed. Älä siirrä kehitystilan oletuksia tuotantoon.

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
- Käytä käyttöliittymässä [UI-suunnitteluperiaatteiden](./docs/UI_DESIGN_PRINCIPLES.md) termejä ja saavutettavuusrajoja.

## Antigravityn Architecture-as-Code Definition of Done

Arkkitehtuurimuutosta ei ole valmis ennen kuin toteutus ja tämän haaran kuvaus vastaavat toisiaan:

- [ ] Lue ennen muutosta [docs/ARKKITEHTUURI_ANTIGRAVITY.md](./docs/ARKKITEHTUURI_ANTIGRAVITY.md), asiaankuuluvat `docs/*.puml`-kaaviot ja muutosalueeseen liittyvät skeema-/API-dokumentit.
- [ ] Päivitä muutoksen vaikutuksen mukaan kaikki kolme Antigravity-PlantUML-lähdettä: `docs/arkkitehtuuri_antigravity_localhost.puml`, `docs/arkkitehtuuri_antigravity_vercel.puml` ja `docs/arkkitehtuuri_antigravity_moduulit.puml`.
- [ ] Synkronoi vastaavat Mermaid-kaaviot ja teksti tiedostossa `docs/ARKKITEHTUURI_ANTIGRAVITY.md`; päivitä README:n yleiskuva vain, jos muutos vaikuttaa siinä näkyvään linjojen väliseen rakenteeseen.
- [ ] Päivitä juuren `CHANGELOG.md` aikajärjestyksessä oikealla `MAJOR.MINOR.PATCH`-versiolla ja `Added`, `Changed` tai `Fixed` -luokalla. Älä kirjaa shellproto-muutoksia Antigravityn lokiin.
- [ ] Noudata myös [AGENTS.md](./AGENTS.md):n yhteistä arkkitehtuurikaavioiden DoD-tarkistuslistaa.
