# Junailijat — yhteiset agenttiohjeet

Nämä rajat koskevat kaikkia agentteja ja haaroja. Ihmiskehittäjien käynnistys-, testaus- ja selaintestausohjeet ovat [CONTRIBUTING.md](./CONTRIBUTING.md):ssä.

## Yhteiset operatiiviset rajat

- Tarkista työhaara ja muutosten kohde ennen muokkausta, pushia tai tietokantatoimia. `main` on shellproton tuotantolinja, `feat/ako` shellproton kehityslinja ja `feat/akocoreproto-antigravity` Antigravity-kehityslinja.
- Git-haara ei yksin eristä koodia, deployta tai tietokantaa. Älä käytä shellproton tuotantokantaa Antigravity-työssä tai päinvastoin. Antigravity-haaran tarkemmat sallitut ja suojatut polut ovat [GEMINI.md](./GEMINI.md):ssä.
- Älä avaa, tulosta, lokita tai commitoi salaisuuksia. Älä lisää `.env*`-tiedostoja, tunnisteita, avaimia tai tietokantasalaisuuksia versionhallintaan.
- Pysyvä käyttäjädata ja PII tallennetaan palvelinpuolen tietokantaan. `localStorage` on sallittu vain tilapäiselle, ei-arkaluonteiselle käyttöliittymätilalle — ei profiileille, henkilötiedoille tai pysyvälle datalle.
- Kirjautumista vaativien API-kirjoitusten käyttäjä johdetaan palvelinpuolen istunnosta, ei asiakkaan lähettämästä käyttäjätunnisteesta.
- UI-muutoksissa noudata [UI-suunnitteluperiaatteita](./docs/UI_DESIGN_PRINCIPLES.md). Älä muuta toiminnallisuutta, rajapintoja tai datakäyttäytymistä pelkän ulkoasupyynnön perusteella.
- `.clinerules/` on historiallinen Cline-arkisto, ei aktiivinen sääntölähde. Älä palauta sen sääntöjä aktiivisiksi ilman erillistä pyyntöä.

## Architecture-as-Code — pakollinen Definition of Done

Arkkitehtuurikaaviot ovat järjestelmän arkkitehtuurin **Single Source of Truth**: toteutuksen tulee vastata hyväksyttyä kuvausta. Ennen arkkitehtuuriin vaikuttavaa työtä lue kyseisen linjan kaaviot ja päivitä ne samassa muutoksessa. Jokaisen commitin ja yhdistämisen yhteydessä kaavioiden ja toteutuksen tulee pysyä synkronoituina.

Jos muutos vaikuttaa arkkitehtuuriin, reitteihin, tietokantaan, integraatioihin tai deployhin, Definition of Done sisältää nämä kohdat:

- [ ] Päivitä kaikki muutoksen kohteena olevan linjan PlantUML-lähteet: shellproto — `docs/arkkitehtuuri_localhost.puml`, `docs/arkkitehtuuri_vercel.puml`, `docs/arkkitehtuuri_shellproto.puml`; Antigravity — `docs/arkkitehtuuri_antigravity_localhost.puml`, `docs/arkkitehtuuri_antigravity_vercel.puml`, `docs/arkkitehtuuri_antigravity_moduulit.puml`. Päivitä molemmat sarjat, jos muutos koskee niiden yhteistä rajapintaa tai rajaa.
- [ ] Synkronoi vastaavat Mermaid-kaaviot: shellproto — [docs/ARKKITEHTUURI.md](./docs/ARKKITEHTUURI.md) ja [docs/ARKKITEHTUURI_LOCALHOST.md](./docs/ARKKITEHTUURI_LOCALHOST.md); Antigravity — [docs/ARKKITEHTUURI_ANTIGRAVITY.md](./docs/ARKKITEHTUURI_ANTIGRAVITY.md). Päivitä README:n yleiskuvakaavio, jos muutos muuttaa siinä näkyvää kokonaiskuvaa.
- [ ] Tarkista, että kaaviot, teksti ja toteutus ovat keskenään yhtäpitäviä; älä jätä vanhentunutta reittiä, tietokantaa, komponenttia tai deploy-yhteyttä.
- [ ] Päivitä muutokseen kuuluva linjakohtainen changelog lyhyellä `Added`, `Changed` tai `Fixed` -merkinnällä ja oikealla versiolla.
- [ ] Varmista oikea haara, Vercel-kohde ja tietokanta sekä suorita muutokseen sopivat tarkistukset. Tarkistuskomennot ja työnkulku ovat [CONTRIBUTING.md](./CONTRIBUTING.md):ssä.

## Next.js-ohje

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
