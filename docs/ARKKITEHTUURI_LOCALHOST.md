# Shellproton localhost-kehitysympäristö

Tämä dokumentti kuvaa shellproton paikallisen kehitysympäristön palvelu- ja tietovirrat. Se täydentää [shellproton yleisarkkitehtuuria](./ARKKITEHTUURI.md); Antigravityn localhost-ympäristö on kuvattu [Antigravity-arkkitehtuurissa](./ARKKITEHTUURI_ANTIGRAVITY.md).

## Arkkitehtuurikaavio

Kaavio kuvaa kehittäjän localhost-ympäristöä, ei Vercel-julkaisua. Se käyttää yleisiä komponenttinimiä; ajantasaiset riippuvuusversiot ovat `package.json`- ja lukitustiedostoissa.

```mermaid
flowchart TB
    Developer([Kehittäjä]) -->|pnpm local:dev| DevCommand["Docker Compose + Next.js dev"]
    User([Käyttäjä]) --> Browser

    subgraph LocalMachine["Kehittäjän kone"]
        DevCommand --> AppRuntime

        subgraph AppRuntime["Next.js App Router"]
            UI["React-käyttöliittymä"]
            Routes["Sovelluksen API-reitit"]
            Auth["Auth.js / Google OAuth"]
            Payload["Payload CMS"]
            DBAdapter["PostgreSQL-adapteri"]
        end

        subgraph Docker["Docker Compose"]
            Postgres[("PostgreSQL")]
            PGVolume[("postgres_data-volume")]
        end

        LegacyJson["data/demo-store.json<br/>(vain vanhan datan tuontiin)"]
    end

    subgraph Browser["Käyttäjän selain"]
        BrowserStorage["localStorage<br/>(vain tilapäinen UI-tila)"]
    end

    Google(("Google Identity"))
    EventPulse(("EventPulse"))
    LinkedEvents(("Linked Events API"))
    Kauniainen(("Kauniaisten tapahtumalähde"))
    Lahella(("Lähellä.fi"))

    Browser -->|localhost:3000| UI
    UI --> Routes
    UI --> Auth
    UI --> BrowserStorage
    Auth --> Google
    Auth --> Payload
    Routes --> Payload
    Payload --> DBAdapter
    DBAdapter -->|DATABASE_URL| Postgres
    Postgres --> PGVolume
    Routes --> EventPulse
    Routes --> LinkedEvents
    Routes --> Kauniainen
    Routes --> Lahella
    DevCommand -.->|pnpm data:import-legacy| LegacyJson
```

## Käynnistys ja palvelurajat

- `pnpm local:dev` käynnistää paikallisen PostgreSQL-kontin ja Next.js-kehityspalvelimen. Pelkkä `pnpm dev` käynnistää Next.js:n, mutta ei tietokantaa.
- Docker Compose julkaisee PostgreSQL-portin vain paikalliseen osoitteeseen `127.0.0.1:5432`. `postgres_data`-volume säilyttää datan kontin uudelleenkäynnistyksen yli; se ei ole varmuuskopio.
- `DATABASE_URL` yhdistää sovelluksen paikalliseen kantaan; kokoonpano hyväksyy myös `POSTGRES_URL`-varamuuttujan. Luo `.env.local` paikallisen `.env.example`-mallin pohjalta. Älä commitoi ympäristötiedostoja tai salaisuuksia.
- Paikallinen Docker-tietokanta ja shellproton Vercel/Neon-tietokanta ovat eri ympäristöjä. Varmista migraatiota tai muuta tietokantatoimea ennen kohteen käyttöä.

## Käyttäjä- ja sovellusdata

- Auth.js käsittelee Google-kirjautumisen. Kirjautumista vaativat API-toiminnot johtavat käyttäjän palvelinpuolen istunnosta.
- Pysyvä käyttäjädata tallennetaan Payload CMS:n kautta PostgreSQL:ään. Build tai tavallinen kehityspalvelimen käynnistys ei korvaa hallittuja migraatioita.
- Selaimen `localStorage` on vain tilapäiselle, ei-arkaluonteiselle käyttöliittymätilalle, kuten prototyyppinäkymien valinnoille tai lukukuittauksille. Sinne ei tallenneta PII:tä tai pysyvää profiilidataa. Demoihin ei syötetä oikeita kotiosoitteita tai muita henkilötietoja.
- `data/demo-store.json` on vain vanhan datan tuonnin lähde, ei sovelluksen ajonaikainen tallennus.

## Tapahtumalähteet

Shellproton tapahtuma-API kokoaa tapahtumat ulkoisista lähteistä, kuten Linked Eventsistä, EventPulsesta, Kauniaisten tapahtumalähteestä ja Lähellä.fi:stä. Syötekohtaiset rajapinnat ja attribuutiovaatimukset kuvataan API-dokumenteissa:

- [Linked Events](./LINKED_EVENTS_API.md)
- [EventPulse](./EVENTPULSE_API.md)
- [Lähellä.fi](./LAHELLA_API.md)

## Kaaviolähteet

Tämän ympäristön ylläpidettävä PlantUML-lähde on [arkkitehtuuri_localhost.puml](./arkkitehtuuri_localhost.puml). Kaavioita ylläpidetään lähdetiedostoina; PNG- ja SVG-renderöinnit pidetään tarvittaessa työtilan `Misc`-kansiossa, eikä niitä lisätä tähän repositorioon.
