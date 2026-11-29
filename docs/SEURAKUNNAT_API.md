# Seurakunnat (`seurakunnat`-adapteri) — integraatiokuvaus

`seurakunnat`-adapteri (`src/lib/akocoreproto-antigravity/adapters/seurakunnat.ts`) korvaa deterministisesti aiemman AI Studio -prototyypin (`karo-eventpulse-feed`) ja laajentaa seurakuntien lapsi-, perhe- ja nuorisotapahtumien kattavuuden koko pääkaupunkiseudulle (**Helsinki, Espoo, Vantaa, Kauniainen**).

Adapteri käyttää yksinomaan avoimia, ilman API-avainta toimivia syötteitä eikä kierrä Cloudflare-suojauksia.

---

## Kaksihaarainen arkkitehtuuri

### Haara A — `kirkontapahtumat.fi` KML (Helsinki, Espoo, Kauniainen)

- **Päätepiste:** `https://www.kirkontapahtumat.fi/php/kml.php`
- **Tunnistautuminen:** Julkinen avoin syöte ilman API-avainta.
- **Kyselyparametrit:** Haetaan rinnakkain 6 pyyntöä:
  - `d=0`, `d=1`, `d=2` (rullaava 7 vuorokauden aikaikkuna)
  - `c=1` (*Lapsille ja perheille*) ja `c=2` (*Nuorille*)
  - `sv=0` (suomen- ja kaksikieliset tapahtumat)
- **Jäsennys:** KML-dokumentin `<Placemark>`-kohteista luetaan:
  - `<name>` (paikka / kohde)
  - `<Point><coordinates>lon,lat,0</coordinates></Point>` (koordinaatit KML-järjestyksestä `[lon, lat]` → `[lat, lon]`)
  - `<description>`-HTML:stä yksittäiset tapahtumarivit, ajankohdat ja seurakuntalinkit
- **Kuntarajaus (deterministinen domain-kartta):** Vain tunnettujen PKS-seurakuntien verkkotunnukset hyväksytään (`seurakuntatoolo.fi`, `helsinginseurakunnat.fi`, `kirkkohelsingissa.fi`, `olauspetri.fi`, `saksalainenseurakunta.fi`, `matteusforsamling.fi`, `johannesforsamling.fi`, `petrusforsamling.fi`, `espoonseurakunnat.fi`, `esboforsamlingar.fi`, `vantaanseurakunnat.fi`, `kirkkovantaalla.fi`, `vandaforsamling.fi`, `kauniaistenseurakunta.fi`, `grankullaforsamling.fi`). Ulkopuoliset kunnat (esim. Kerava, Nurmijärvi, Kirkkonummi) suodatetaan pois.

### Haara B — `vantaanseurakunnat.fi` WP-JSON (Vantaa)

- **Tapahtumat:** `https://www.vantaanseurakunnat.fi/wp-json/custom/v1/events`
- **Paikat (koordinaatit & osoitteet):** `https://www.vantaanseurakunnat.fi/wp-json/custom/v1/venues`
- **Tunnistautuminen:** Julkinen REST-rajapinta ilman API-avainta.
- **Yhdistäminen ja suodatus:**
  - Tapahtumat yhdistetään `venues`-taulukkoon sijaintitunnisteella, jolloin saadaan tarkka katuosoite ja koordinaatit.
  - Pelkästään aikuisille tai ikäihmisille suunnatut tapahtumat hylätään deterministisesti kohderyhmä- ja tekstisäännöillä; lapsi-, perhe-, nuoriso- ja kaikenikäisille sopivat tapahtumat säilytetään.
  - Rinnakkaiset duplikaatit KML-haaran ja WP-JSON-haaran välillä yhdistetään deterministisellä deduplikointiavaimella.

---

## Estetyt kohteet ja rajaukset

- **Cloudflare-suojatut seurakuntasivustot (`403`):** `seurakuntatoolo.fi`, `espoonseurakunnat.fi` ja `kauniaistenseurakunta.fi` ovat Cloudflare-suojauksen takana. Suoraa HTML-kaavintaa ei tehdä eikä estoja kierretä — tapahtumat tulevat avoimen `kirkontapahtumat.fi` KML -aggregaattorin kautta.
- **KML-aikaikkuna:** `kirkontapahtumat.fi` julkaisee kerrallaan rullaavan 7 vuorokauden ikkunan (`d=0..2`). Yli 7 päivän päässä olevat tapahtumat nousevat syötteeseen automaattisesti lähestyessään.

---

## Normalisointi, geo-validointi ja luokittelu

- **Deterministinen paikkatieto (`ag_venues`):** Kaikki koordinaatit tarkistetaan `validatePksCoordinates`- ja `normalizeVenue`-funktioilla PKS- ja kuntarajojen sisään. Tekoäly ei koskaan arvaa tai muokkaa osoitteita tai koordinaatteja.
- **Semanttinen luokittelu:**
  - `perhe-ja-harrastus`: perhekerhot, muskarit, pyhäkoulut, nuorten illat, joululaulut ja perhetapahtumat.
  - `tuki-ja-mielenterveys`: sururyhmät, kriisiapu, perheneuvonta, keskusteluapu ja nuorten mielenterveystuki.
- **Konfigurointi ja vianselvitys:** Aikakatkaisu (`SEURAKUNNAT_DEFAULT_TIMEOUT_MS = 10 000 ms`), päälle/pois-kytkin ja ylläpitäjän estosanat hallitaan tietokannan `ag_feed_configs`-taulun kautta tukikonsolissa (`/tuki`).

---

## Siirtymävertailu Karon EventPulse-syötettä vasten

- Siirtymävaiheessa tukikonsolin (`/tuki` → **Seurakunnat vs. EventPulse**) erillinen vertailuvälilehti vertaa uutta `seurakunnat`-syötettä vanhan `/api/events`-reitin `karo-eventpulse-feed`-vertailuaineistoon (1:1-osumat, sarjaosumat, `>7 vrk` KML-ikkuna ja Haversine-koordinaattiero metreinä).
- Kun rinnakkaisvertailu todetaan riittäväksi, `karo-eventpulse-feed` voidaan poistaa käytöstä ja korvata kokonaan `seurakunnat`-adapterilla.
