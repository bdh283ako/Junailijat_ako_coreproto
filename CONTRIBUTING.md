# Kehitysohjeet

Tämä dokumentti kuvaa ihmiskehittäjän työnkulun ja testauksen. Sovelluksen yleiskuva ja paikallinen käynnistys ovat [README.md](./README.md):ssä. Agenttien toimivaltarajat ovat [AGENTS.md](./AGENTS.md):ssä ja Antigravity-haaran rajat lisäksi [GEMINI.md](./GEMINI.md):ssä.

## Haarat ja tietoturvallinen työnkulku

- `main` on shellproton tuotantolinja, `feat/ako` sen kehityslinja ja `feat/akocoreproto-antigravity` Antigravity-kehityslinja.
- Tarkista oikea haara, työpuu ja muutosten kohde ennen työn aloittamista ja pushia:

  ```sh
  git status --short --branch
  ```

- Haaran nimi ei yksin eristä deployta tai tietokantaa. Älä siirrä muutoksia tai aja migraatioita tarkistamatta ensin kohdeympäristöä.
- Käytä LF-rivinvaihtoja. Älä lisää salaisuuksia, `.env*`-tiedostoja tai paikallisia data-/ajonaikaisia tiedostoja versionhallintaan.

## Kehittäjän tarkistukset

Suorita ennen pushia muutoksen laajuuteen sopivat tarkistukset:

```sh
pnpm exec tsc --noEmit
pnpm build
pnpm scan:secrets
git diff --check
```

`pnpm scan:secrets` ajaa `scripts/check-secrets.mjs --all`. Koska Gitin `pre-commit`-hook tarkistaa stagetut muutokset automaattisesti jokaisessa commitissa, täyttä `pnpm scan:secrets`-ajoa **ei tarvitse ajaa käsin jokaisen pienen kehitysmuutoksen yhteydessä** — aja se vain ennen `main`-mergeä, julkista tuotantojulkaisua tai kun muutat env-/auth-/integraatiotiedostoja. Tässä haarassa ei ole `scripts/check-feed.mjs`-tiedostoa, joten sitä ei käytetä eikä dokumentoida ajettavana komentona. Tietokanta- ja syötemuutoksissa varmista tulokset oikeassa, eristetyssä kehitysympäristössä; älä aja sync- tai migraatiokomentoja ennen tietokantakohteen varmistamista.

Payload-migraatiot tehdään hallitusti: luo tarvittaessa migraatio komennolla `pnpm db:migrate:create` ja aja se paikalliseen tietokantaan komennolla `pnpm db:migrate`. Älä aja migraatiota Vercelin tuotantokantaan osana buildia.

## Selain- ja saavutettavuustestaus

Testaa muutetut näkymät Chromium-selaimessa:

- **Chromium DevTools:** tarkista Network-välilehdeltä API-kutsut, vastaukset ja virhetilat; Console-välilehdeltä ajonaikaiset virheet ja hydratointivaroitukset; Elements- ja Device Toolbar -näkymillä mobiili- ja tablettiasettelu.
- **React DevTools:** tarkista muutettujen komponenttien tila, hookit ja renderöityminen.
- **axe DevTools:** käy läpi saavutettavuus keskeisissä ja dynaamisissa tiloissa, kuten valikoissa, dialogeissa, ilmoituksissa ja näppäimistökäytössä.
- **Lighthouse:** aja saavutettavuusarvio muutetulle näkymälle ja tarkista vakavat löydökset ennen yhdistämistä.
- Noudata [UI-suunnitteluperiaatteita](./docs/UI_DESIGN_PRINCIPLES.md). Kirjaa toteutunut muutos [UI-saavutettavuuslokiin](./docs/UI_ACCESSIBILITY_CHANGELOG.md), jos se muuttaa saavutettavuusratkaisua.

## Dokumentointi, Architecture-as-Code ja Definition of Done

Arkkitehtuurikaaviot ovat arkkitehtuurin Single Source of Truth. Arkkitehtuuriin, reitteihin, tietokantaan, integraatioihin tai deployhin vaikuttavan muutoksen Definition of Done sisältää nämä kohdat:

- [ ] Tarkista oikea kehityslinja sekä sitä vastaavat PlantUML- ja Mermaid-kaaviot ennen toteutusta.
- [ ] Päivitä kaikki muutoksen kohteena olevan linjan `.puml`-kaaviot ja niitä vastaavat Mermaid-kuvaukset [shellproton yleisarkkitehtuurissa](./docs/ARKKITEHTUURI.md), [shellproton localhost-arkkitehtuurissa](./docs/ARKKITEHTUURI_LOCALHOST.md) tai [Antigravityn arkkitehtuurissa](./docs/ARKKITEHTUURI_ANTIGRAVITY.md). Päivitä README:n yleiskuva, jos sen kuvaama rakenne muuttuu.
- [ ] Varmista toteutuksen, arkkitehtuuritekstin ja kaavioiden yhtäpitävyys.
- [ ] Lisää linjakohtaiseen changelogiinsa lyhyt merkintä oikealla versiolla ja `Added`, `Changed` tai `Fixed` -luokalla.
- [ ] Aja soveltuvat tarkistukset yllä olevasta kehittäjän tarkistuslistasta ja testaa muutetut käyttöliittymät.

Kaavioiden lähdetiedostot ja haarakohtainen Definition of Done on lueteltu myös [AGENTS.md](./AGENTS.md):ssä ja Antigravityn osalta [GEMINI.md](./GEMINI.md):ssä.

## Changelog ja versiointi

Linjoilla on erilliset muutoslokit: Antigravityn juuren [CHANGELOG.md](./CHANGELOG.md) ja shellproton [CHANGELOG_SHELLPROTO.md](./CHANGELOG_SHELLPROTO.md). Älä kirjaa toisen linjan muutoksia toisen lokiin.

Molemmat käyttävät sovittua `MAJOR.MINOR.PATCH`-kaavaa:

- **MAJOR** = arkkitehtuurivaihe.
- **MINOR** = juokseva päiväindeksi kehityksen aloituksesta.
- **PATCH** = saman päivän julkaisun tai pushin järjestysnumero.

Käytä vain luokkia `Added`, `Changed` ja `Fixed`. Pidä merkinnät muutoslokin kuvauksina, älä siirrä niihin arkkitehtuuriohjeita tai pitkiä toteutusselityksiä.
