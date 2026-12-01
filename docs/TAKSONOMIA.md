# PerhePiiri – Yhtenäinen ikäryhmä- ja harrastustaksonomia (Taxonomy / Controlled Vocabulary)

Tämä dokumentti määrittelee **PerhePiiri**-sovelluksen yhtenäisen kanonisen taksonomian Pääkaupunkiseudun perheiden tapahtumille, harrastuksille, kohtaamispaikoille ja perheprofiilien mieliaktiviteeteille.

> **Rinnakkaisdokumentti:** Tekninen datan kanonisointiputki (lähteiden muunnos, aikaleimat, ilmoittautumistila, Digitransit-geokoodaus, duplikaattien poisto ja järjestäjien normalisointi) on kuvattu tiedostossa [KANONISOINTI.md](./KANONISOINTI.md).

---

## 1. Miksi PTV + OKM + YSO -yhdistelmä?

Suomessa ei ole yhtä valmista kansallista ”perheiden harrastustaksonomiaa”, vaan julkiset ja järjestöjen tietolähteet käyttävät kolmea toisiaan täydentävää viitekehystä:

| Viitekehys | Ylläpitäjä / lähde | Rooli PerhePiirissä |
| --- | --- | --- |
| **PTV (Suomi.fi Palvelutietovaranto) & Lähellä.fi** | DVV / Lähellä.fi | Perhearjen palvelut, kohtaamispaikat, kirjastot, vertaistuki, kiertotalous ja arjen apu. |
| **Harrastamisen Suomen malli** | OKM / OPH / kunnat | Lasten ja nuorten harrastusten vakiintuneet pääkategoriat (liikunta, taide, musiikki, kädentaidot, luonto, tiede/digitaidot, ruoanlaitto). |
| **YSO (Yleinen suomalainen ontologia, Finto.fi)** | Kansalliskirjasto / DVV | Tekninen taustamäppäys **Linked Events** -rajapinnan (Helsinki, Espoo, Vantaa) `yso:p*`-asiasanoista. YSO:n ~62 ylätason ryhmää ovat liian laajoja suoraan käyttöliittymään, mutta yksittäiset YSO-tunnisteet osuvat tarkasti 14 pääteemaan. |

Yhdistämällä PTV:n ja Harrastamisen Suomen mallin 14 selkeäksi pääteemaksi — ja mäppäämällä YSO-koodit taustalla niihin — **samat kategoriat toimivat 1:1** tapahtumasuodatuksessa, karttanäkymässä, perheprofiilin mieliaktiviteeteissa, perhemätsien pisteytyksessä sekä AI-apurissa.

---

## 2. Kanoniset ikäryhmät (5 + 1)

Vauvaikäryhmä (`0–1v`) on eriytetty omaksi ryhmäkseen käyttäjäpersoonien tarpeiden pohjalta, ja yläikäraja `13–18v` vastaa kuntien nuorisopalveluiden, seurakuntien ja Lähellä.fi:n luokittelua.

| Kanoninen ikäryhmä (`eventTaxonomy.ts`) | Profiiliarvo (`protoData.ts`) | Lähdevastaavuudet |
| --- | --- | --- |
| **Vauvat (0–1v)** | `0-1v` | Lähellä.fi `ageGroup/range:0-1`, `ageGroup/baby`; Linked Events YSO `p11185` (vauvat), `audience_min_age <= 1`; Seurakunnat (*vauvakerho*, *vauvamuskari*). |
| **Taaperot (1–3v)** | `1-3v` | *Taapero*, *toddler*, ikävälit `1–3v` / `2–3v` (vanhat `0–3v`-merkinnät osuvat taaksepäin yhteensopivasti). |
| **Leikki-ikäiset (4–6v)** | `4-6v` | Lähellä.fi `ageGroup/range:4-6`; *leikki-ikäiset*, *eskari*, *preschool*. |
| **Kouluikäiset (7–12v)** | `7-12v` | Lähellä.fi `ageGroup/range:7-12`, `ageGroup/schoolAge`; *alakoulu*, *kouluikäiset*. |
| **Nuoret & teinit (13–18v)** | `13+v` | Lähellä.fi `ageGroup/range:13-18`, `ageGroup/young`; Linked Events *nuoret*; Seurakunnat *rippikoulu*, *nuortenilta*. |
| **Kaikenikäisille / Perheet** | *(yleinen)* | Kaikille avoimet perhetapahtumat, perhekahvilat ja koko perheen tapahtumat. |

---

## 3. Yhtenäinen 14 teeman harrastus- ja mielenkiintotaksonomia

| # | Kanoninen teema | PTV / Lähellä.fi | OKM (Harrastamisen Suomen malli) | YSO-esimerkkikoodit | Tyypillisiä avainsanoja / hakuosumia |
| --- | --- | --- | --- | --- | --- |
| 1 | **Liikunta & palloilu** | Liikunta ja urheilu | Liikunta & urheilu | `yso:p916` (liikunta), `yso:p965` (urheilu) | jalkapallo, koripallo, jumppa, parkour, kiipeily, tanssi, temppurata |
| 2 | **Uinti & vesiliikunta** | Liikuntapaikat | Uinti & vesilajit | `yso:p4384` (uinti) | uimahalli, uimakoulu, vauvauinti, vesileikki, maauimala |
| 3 | **Ulkoilu & leikkipuistot** | Ulkoilu ja virkistys | Ulkoilu | `yso:p2771` (ulkoilu), `yso:p8144` (leikkipuistot) | leikkipuisto, puistotreffit, pihaleikki, ulkoilutapahtuma |
| 4 | **Luonto, retket & eläimet** | Luonto ja ympäristö | Luonto & eläimet | `yso:p13084` (luontoretket), `yso:p2023` (eläimet) | metsäretki, luontopolku, kotieläinpiha, ponikerho, partio, nuotio |
| 5 | **Musiikki & muskari** | Kulttuuri / musiikki | Musiikki | `yso:p1808` (musiikki), `yso:p11185` + `p1808` | muskari, vauvamuskari, lauluhetki, perhekonsertti, soitin |
| 6 | **Kirjasto, sadut & lukeminen** | Kirjastopalvelut | Lukeminen & sanataide | `yso:p2787` (kirjastot), `yso:p8113` (kirjallisuus) | satutuokio, satuhetki, lukukoira, sanataide, kirjasto, lorutuokio |
| 7 | **Teatteri, sirkus & esitykset** | Esittävät taiteet | Teatteri & sirkus | `yso:p2625` (teatteri), `yso:p5007` (sirkus) | nukketeatteri, lastenteatteri, sirkus, konsertti, esitys, elokuva |
| 8 | **Museot & kulttuuri** | Kulttuuripalvelut | Kulttuuriperintö | `yso:p360` (kulttuuritapahtumat), `yso:p4934` (museot) | museo, näyttely, opastus, kulttuurikeskus, historia |
| 9 | **Kuvataide, askartelu & kädentaidot** | Harrastustoiminta | Kuvataide & kädentaidot | `yso:p2739` (kuvataide), `yso:p485` (käsityö) | askartelu, maalaus, piirustus, keramiikka, työpaja, käsityö |
| 10 | **Pelit, lautapelit & leikki** | Vapaa-aika | Pelit & kerhot | `yso:p6062` (pelit), `yso:p10727` (leikki) | lautapeli, pelikerho, roolipeli, lego, rakentelu, leikkitreffit |
| 11 | **Tiede, koodaus & digitaidot** | Osaaminen & harrastukset | Tiede, STEM & digitaidot | `yso:p1947` (tiede), `yso:p20405` (ohjelmointi) | koodaus, robotiikka, pelisuunnittelu, tiedekerho, 3D-tulostus, media |
| 12 | **Ruoanlaitto & leivonta** | Arjen taidot | Ruoanlaitto | `yso:p7147` (ruoanlaitto) | kokkikerho, leivonta, perhekokkaus, ruokapaja |
| 13 | **Perhekahvilat & vertaistuki** | Perheet & vertaistuki | Kohtaamispaikat | `yso:p13050` (perheet), `yso:p10218` (vertaistuki) | perhekahvila, perhekerho, avoin päiväkoti, vertaisryhmä, kohtaamispaikka |
| 14 | **Kiertotalous & arjen apu** | Arjen tuki & kierrätys | — *(PTV / Lähellä.fi)* | `yso:p18499` (kierrätys) | kierrätys, vaihtotori, lastenvaatekirppis, ruoka-apu, lainaamo |

---

## 4. Sisältökategoriat (erottelu perhe- ja tukisisällöille)

Tapahtumatietokerros (`akocoreproto-antigravity`) jakaa tapahtumat lisäksi kahteen ylimmän tason sisältökategoriaan:
- **`perhe-ja-harrastus`**: Pääkaupunkiseudun perheiden tapahtumat, harrastukset, kerhot ja kohtaamispaikat (näkyy etusivulla, tapahtumalistassa ja kartalla).
- **`tuki-ja-mielenterveys`**: Kriisi-, päihde- ja mielenterveystuki perheille ja nuorille (eroteltu omaan kategoriaansa, hallittavissa `/tuki`-konsolista).

---

## 5. Käyttö sovelluksen eri kerroksissa

1. **Tapahtumaluokittelu (`src/lib/akocoreproto-antigravity/classification.ts`):** Deterministinen sääntömoottori mäppää Linked Eventsin YSO-asiasanat, Lähellä.fi:n teemat sekä Seurakuntien otsikot/kuvaukset näihin 14 teemaan ja 5 + 1 ikäryhmään.
2. **Profiilin mieliaktiviteetit (`ProfileSettingsPanel.tsx`):** Käyttäjä valitsee enintään 5 suosikkiteemaa samasta 14 teeman joukosta; valinnat **painottavat** tapahtumalistan järjestystä (eivät piilota muita lähitapahtumia) ja pisteyttävät perhemätsejä (`calcFamilyMatch`).
3. **Kartta ja suodattimet (`PksMapView.tsx`, `EventsTabPanel.tsx`):** Käyttävät samoja kanonisia ikäryhmiä ja teemoja suodatukseen ja merkintöihin.
4. **AI-apuri (`family-ai-chat.ts`):** Saa käyttäjän valitsemat kanoniset teemat ja lasten ikäryhmät kontekstina (ilman kotiosoitetta) täsmällisten lähivinkkien antamiseen.
