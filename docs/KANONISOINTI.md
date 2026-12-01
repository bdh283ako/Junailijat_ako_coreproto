# PerhePiiri – Tapahtumadatan kanonisointi ja normalisointiputki (Canonical Data Model, Normalization & Deduplication)

Tämä dokumentti kuvaa **Canonical Data Model (CDM)** -kohderakenteen, lähdekohtaiset muunnokset (**Source Mapping / ETL Contracts**) sekä **Normalization**, **Entity Resolution** ja **Deduplication** -säännöt, joilla PerhePiirin tietokerros (`akocoreproto-antigravity`) muuntaa useiden tapahtumalähteiden raakadatan yhtenäiseksi **`CanonicalEvent` + `CanonicalVenue`** -malliksi.

> **Rinnakkaisdokumentti:** Kanoniset luokat (**Taxonomy / Controlled Vocabulary**: 5 + 1 ikäryhmää, 14 PTV/OKM/YSO-teemaa ja 2 sisältökategoriaa) on määritelty tiedostossa [TAKSONOMIA.md](./TAKSONOMIA.md). Ajonaikaisena sopimuksena (**Data Contract**) toimivat TypeScript-tyypit ([types.ts](../src/lib/akocoreproto-antigravity/types.ts)) ja PostgreSQL `CHECK`-rajoitteet ([schema.ts](../src/lib/akocoreproto-antigravity/db/schema.ts)).

---

## 1. Kokonaisputki

```mermaid
flowchart TD
    S1["Linked Events REST<br/>(Helsinki, Espoo, Vantaa)"] --> A1["linkedEvents.ts"]
    S2["Lähellä.fi REST<br/>(Pääkaupunkiseutu)"] --> A2["lahella.ts"]
    S3["Seurakunnat<br/>(Kirkontapahtumat KML + Vantaa WP-JSON)"] --> A3["seurakunnat.ts"]
    S4["Karo EventPulse<br/>(Schema.org JSON-LD)"] --> A4["karoEventPulse.ts"]

    A1 & A2 & A3 & A4 --> C1["1. Kenttien siivous & aikaleimat<br/>(stripHtml, ISO-8601, 2 h marginaali)"]
    C1 --> C2["2. Taksonomia & metatiedot (classification.ts)<br/>Ikäryhmät (5+1) · Teemat (14) · Hinta · Ilmoittautumistila"]
    C2 --> C3["3. Semanttinen luokittelu<br/>Deterministinen + välimuistitettu GenAI harmaalle alueelle"]
    C3 --> C4["4. Paikan normalisointi & geo (venueNormalizer.ts)<br/>venueKey · Pääkaupunkiseutu-rajaus · WGS84-validointi"]
    C4 --> DB[("PostgreSQL<br/>ag_venues & ag_events")]
    DB --> G1["5. Jälkigeokoodaus (geocoder.ts)<br/>4-portainen Digitransit Pelias + ag_geocode_log"]
    G1 --> D1["6. Lähteiden välinen deduplikaatio (deduplication.ts)<br/>SOURCE_RANK · duplicate_of_id · /tuki Duplikaatit-loki"]
    D1 --> UI["Julkinen syöte (/api/akocoreproto-antigravity/events)<br/>Tapahtumakortit · Kartta · Järjestäjäkortti · AI-apuri"]
```

---

## 2. Tapahtumalähteet ja lähdekohtainen muunnos

Kaikki neljä aktiivista adapteria tuottavat saman `CanonicalEvent`-rakenteen ([types.ts](../src/lib/akocoreproto-antigravity/types.ts)):

| Lähdetunnus (`FeedSourceId`) | Adapteri | Raakamuoto | Tunniste (`id`) | Erityishuomiot kanonisoinnissa |
| --- | --- | --- | --- | --- |
| `linked-events` | `adapters/linkedEvents.ts` | REST JSON (Helsinki, Espoo, Vantaa) | `le-<sourceId>` | Mäppää YSO-asiasanat (`yso:p*`) ja `audience_min_age`/`max_age` -kentät; lukee `enrolment_start_time`/`end_time` ilmoittautumistilaan. |
| `lahella` | `adapters/lahella.ts` | REST JSON (`region=city/FI/...`) | `lahella-<key>` | Lukee `traits.registrationUrl`, `traits.format` ja `demographics`; säilyttää pakollisen `Lähde: Lähellä.fi` -attribuution ja julkisen linkin. |
| `seurakunnat` | `adapters/seurakunnat.ts` | `kirkontapahtumat.fi` KML (`d=0..2 × c=1..2`, ~7 vrk) + `vantaanseurakunnat.fi` WP-JSON | `srk-<sourceId>` | Hyväksyy vain Pääkaupunkiseudun seurakuntien verkkotunnukset; lukee Vantaan `srk_tax`-seurakuntanimet ja `meta`-kentät. |
| `karo-eventpulse` | `adapters/karoEventPulse.ts` | Schema.org JSON-LD (`ItemList`, `horizon=all`) | `karo-<sourceId>` | Kääntää englanninkieliset `keywords`-arvot (`Family Cafe`, `Music & Rhyme`, `Crafts & Play`, `Storytime`, `Drop-In`, `Free Entry`) deterministisesti suomenkielisiksi vihjeiksi ennen `buildCanonicalTags()`- ja `classifyRegistrationStatus()`-kutsua. |

---

## 3. Kanoninen tietomalli (`CanonicalEvent` & `CanonicalVenue`)

### Tapahtuman ydinkentät (`ag_events`)

| Kenttä | Kanoninen muoto / arvot | Miten määräytyy |
| --- | --- | --- |
| `id` | `<etuliite>-<sourceId>` | Deterministinen ja lähdekohtainen, takaa idempotentin `UPSERT`-tallennuksen. |
| `title`, `description` | Siivottu teksti (`stripHtml`) | HTML-tagit ja entiteetit poistetaan; menneet tapahtumat (> 2 h päättymisestä) suodatetaan pois. |
| `startTime`, `endTime`, `recurrenceEnd` | ISO-8601 UTC (`TIMESTAMPTZ`) | Paikalliset `Europe/Helsinki`-ajat (kesä-/talviaika) normalisoidaan yksiselitteisiksi aikaleimoiksi. |
| `ageGroup`, `ageGroups` | 5 + 1 kanonista ikäryhmää | `classifyCanonicalAgeLabels()` — tarkka määrittely tiedostossa [TAKSONOMIA.md](./TAKSONOMIA.md#2-kanoniset-ikäryhmät-5--1). |
| `tags` | 14 kanonista teemaa + lähde-/hinta-avainsanat | `buildCanonicalTags()` — tarkka 14 teeman taulukko tiedostossa [TAKSONOMIA.md](./TAKSONOMIA.md#3-yhtenäinen-14-teeman-harrastus--ja-mielenkiintotaksonomia). |
| `pricingStatus`, `isFree`, `priceText` | `'free' \| 'paid' \| 'unknown'` | `classifyPricing()` tarkistaa rakenteisen `is_free` / `isAccessibleForFree` / `offers.price` -kentän ja tekstin. |
| `registrationStatus` | `'drop-in' \| 'registration-required' \| 'unknown'` | `classifyRegistrationStatus()` — tarkempi sääntö alla luvussa 4. |
| `contentCategory` | `'perhe-ja-harrastus' \| 'tuki-ja-mielenterveys'` | Erottelee perhe- ja harrastustapahtumat kriisi-/mielenterveystuesta ([TAKSONOMIA.md](./TAKSONOMIA.md#4-sisältökategoriat-erottelu-perhe--ja-tukisisällöille)). |
| `organizerName`, `organizerUrl` | Järjestäjän nimi ja URL | Normalisoidaan käyttöliittymässä ja suosikeissa `organizerKey`-avaimeksi (`seurakunta:<slug>` tai `org:<slug>`). |

### Paikan ydinkentät (`ag_venues`)

| Kenttä | Kanoninen muoto | Rooli |
| --- | --- | --- |
| `venueKey` | `<kunta>\|<normalisoitu nimi>\|<katuosoite>` | Deterministinen deduplikointiavain, jotta useat tapahtumat samassa paikassa jakavat yhden `ag_venues`-rivin. |
| `municipality`, `district` | `Helsinki \| Espoo \| Vantaa \| Kauniainen` + kaupunginosa | Pääkaupunkiseudun ulkopuoliset kunnat ja varmistetut ulkopuoliset postinumerot rajataan pois. |
| `lat`, `lon`, `geoConfidence` | WGS84 + `'exact' \| 'municipality-fallback' \| 'unverified'` | Validoidaan kunnan rajauslaatikkoa vasten; puuttuvat koordinaatit geokoodataan Digitransitilla. |
| `verified_manually` | `BOOLEAN` | `/tuki`-konsolissa käsin varmennettuja koordinaatteja ei koskaan ylikirjoiteta myöhemmissä synkronoinneissa. |

---

## 4. Deterministiset luokittelusäännöt (`classification.ts`)

### 4.1 Ikäryhmät ja 14 teemaa
Kaikki lähteet kulkevat saman [classification.ts](../src/lib/akocoreproto-antigravity/classification.ts)-moottorin läpi, joka tuottaa [TAKSONOMIA.md](./TAKSONOMIA.md)-dokumentin mukaiset kanoniset arvot:
- **Vauvat vs. taaperot:** Esim. `karo-eventpulse`-syötteen `typicalAgeRange: "0-3"` tulkitaan otsikon perusteella tarkemmin (`Vauvakerho` → `Vauvat (0–1v)`), kun taas yleiset perhekerhot osuvat taaksepäin yhteensopivasti molempiin.
- **Englanti → Suomi -silta (`karoEventPulse.ts`):** Schema.orgin englanninkieliset avainsanat mäpätään ennen `buildCanonicalTags()`-kutsua suomenkielisiin avainsanavihjeisiin, jotta käyttöliittymässä ei koskaan näy sekakielisiä tägejä:
  - `Family Cafe` → `Perhekahvilat & vertaistuki`
  - `Music & Rhyme` → `Musiikki & muskari`
  - `Crafts & Play` → `Kuvataide, askartelu & kädentaidot` / `Pelit, lautapelit & leikki`
  - `Storytime` → `Kirjasto, sadut & lukeminen`
  - `Free Entry` → `pricingStatus: 'free'` (`Maksuton`)
  - `Drop-In` → `registrationStatus: 'drop-in'`

### 4.2 Ilmoittautumistila (`classifyRegistrationStatus`)
Kolmiarvoinen luokittelu **ei arvaile** — jos lähde ei kerro ilmoittautumisesta, tuloksena on `unknown` eikä tapahtumakortilla näytetä harhaanjohtavaa pilleriä:
1. **`drop-in` (*Avoin · ei ilmoittautumista*):** Ensisijaisesti suorat ilmaisut (*"ei ennakkoilmoittautumista"*, *"ilman ilmoittautumista"*, *"drop-in"*).
2. **`registration-required` (*Ilmoittautuminen vaaditaan*):** Rakenteiset kentät (`enrolment_start_time`, `enrolment_end_time`, `traits.registrationUrl`) tai suorat ilmaisut (*"ennakkoilmoittautuminen"*, *"ilmoittautuminen vaaditaan"*, *"varaa paikka"*, *"ilmoittaudu etukäteen"*).
3. **`drop-in` (avoin yhteisötoiminta):** Selkeästi avoimet otsikot (*"Avoin perhekerho"*, *"Avoin muskari"*, *"Perhekahvila"*, *"Iltaperhekerho"*, *"Avoimet ovet"*), ellei edellinen sääntö vaadi ilmoittautumista.
4. **`unknown`:** Kaikki muut tapaukset.

### 4.3 Semanttinen sisältöluokittelu ja GenAI-raja
- Deterministiset säännöt ratkaisevat selvät perhe- ja harrastustapahtumat (`perhe-ja-harrastus`) sekä kriisi-, päihde- ja mielenterveyspalvelut (`tuki-ja-mielenterveys`).
- Vain epäselvät harmaan alueen kohteet (esim. Lähellä.fi:n yleiset yhdistysilmoitukset) ohjataan [classifier-genai.ts](../src/lib/akocoreproto-antigravity/classifier-genai.ts)-moduulille.
- Päätös välimuistitetaan SHA-256-tiivisteellä (`classification_hash`), eräkoko on rajattu (`15` tapahtumaa / synkki) ja virhetilanteessa palataan aina deterministiseen varatilaan (`deterministic-fallback`).

---

## 5. Geokoodaus ja sijaintitiedon eheys

**Kova arkkitehtuurisääntö:** LLM ei koskaan päättele, muokkaa tai keksi katuosoitteita eikä koordinaatteja.

1. **Validointi (`geo/venueNormalizer.ts`):** Raakakoordinaatit tarkistetaan Pääkaupunkiseudun ja kyseisen kunnan rajauslaatikkoa vasten. Null Island `(0, 0)` ja väärän kunnan koordinaatit hylätään.
2. **4-portainen Digitransit Pelias -geokoodaus (`geo/geocoder.ts`):** Synkronoinnin jälkeen `municipality-fallback`- ja `unverified`-paikoille ajetaan deterministinen haku järjestyksessä:
   - `exact-address` → `cleaned-number` → `street-only` → `venue-name`
3. **Auditointi (`ag_geocode_log`):** Jokainen geokoodausyritys, osumataso, hylätty ulkopuolinen postinumero (`rejected-outside-pks`) ja lopputulos kirjataan `ag_geocode_log`-tauluun ja on vietävissä CSV/JSON-muodossa `/tuki`-konsolista.

---

## 6. Lähteiden välinen duplikaattien poisto (`deduplication.ts`)

Koska sama tapahtuma (esimerkiksi Töölön seurakunnan perhekerho) voi tulla sekä `seurakunnat`-KML:stä että `karo-eventpulse`-JSON-LD:stä tai `linked-events`-rajapinnasta, synkronoinnin lopussa ajetaan lähteiden välinen duplikaattitunnistus:

1. **Raakarivien säilytys:** Yhtään riviä ei tuhota `ag_events`-taulusta. Duplikaatiksi tunnistetulle riville asetetaan `duplicate_of_id`, `dedup_group_key`, `dedup_method`, `dedup_confidence` ja `dedup_reason`. Julkinen syöte suodattaa `duplicate_of_id IS NULL`.
2. **Kanonisen voittajan valinta (`SOURCE_RANK`):**
   - `linked-events` (**3**) ja `karo-eventpulse` (**3**)
   - `seurakunnat` (**2**) ja `kauniainen-web` (**2**)
   - `lahella` (**1**)
   - Lisäksi tarkempi `geoConfidence` (`exact` > `municipality-fallback` > `unverified`) ja rikkaampi kuvaus vaikuttavat voittajan valintaan. Näin esimerkiksi rikkaampi `karo-eventpulse`-tapahtuma (katuosoite, postinumero, kaupunginosa, kuvaus, `Drop-In`) voittaa vastaavan KML-rivin automaattisesti.
3. **Läpinäkyvyys `/tuki`-konsolissa:** Kaikki duplikaattipäätökset ja niiden perustelut näkyvät `/tuki`-konsolin **Duplikaatit**-välilehdellä.

---

## 7. Järjestäjien kanonisointi (`organizers-directory.ts`)

Eri lähteet voivat kirjoittaa saman järjestäjän hieman eri muodoissa tai jättää `organizerName`-kentän tyhjäksi. [organizers-directory.ts](../src/lib/akocoreproto-antigravity/organizers-directory.ts) normalisoi jokaisen tapahtuman yhtenäiseen muotoon (`resolveEventOrganizer()`):
- **Kanoninen avain (`organizerKey`):** `seurakunta:<slug>` (esim. `seurakunta:toolon-seurakunta`) tai `org:<slug>`.
- **Alias-yhdistäminen:** Pääkaupunkiseudun seurakuntahakemisto yhdistää aliakset ja eri lähteiden (`seurakunnat` + `karo-eventpulse`) tapahtumat samaan järjestäjäkorttiin, etäisyyslaskentaan sekä käyttäjän `ag_favorite_organizers`-suosikkeihin.

---

## 8. Liittyvät dokumentit ja tiedostot

- **Taksonomia:** [docs/TAKSONOMIA.md](./TAKSONOMIA.md)
- **Antigravity-arkkitehtuuri:** [docs/ARKKITEHTUURI_ANTIGRAVITY.md](./ARKKITEHTUURI_ANTIGRAVITY.md)
- **Seurakuntasyötteiden tekninen kuvaus:** [docs/SEURAKUNNAT_API.md](./SEURAKUNNAT_API.md)
- **Keskeinen lähdekoodi:** `src/lib/akocoreproto-antigravity/{types.ts,classification.ts,classifier-genai.ts,deduplication.ts,organizers-directory.ts}`, `geo/{venueNormalizer.ts,geocoder.ts}`, `adapters/{linkedEvents.ts,lahella.ts,seurakunnat.ts,karoEventPulse.ts}`, `db/{schema.ts,repository.ts}`.
