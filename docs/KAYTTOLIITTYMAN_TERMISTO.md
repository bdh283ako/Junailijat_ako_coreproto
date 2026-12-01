# Käyttöliittymän termistö ja brändisanasto (`UI Terminology & Brand Copy Glossary`)

Tämä dokumentti määrittelee **`hoodeilla.fi`**- ja **`kylillä.fi`**-palveluiden yhtenäisen käyttöliittymätermistön. Kaikkien UI-tekstien, painikkeiden, välilehtien, ohjetekstien ja dokumentaation on noudatettava tätä sanastoa.

---

## 1. Brändi ja alueelliset domainit

| Termi / Osoite | Käyttö | Älä käytä |
| --- | --- | --- |
| **`hoodeilla.fi`** | Palvelun ensisijainen juuridomain Pääkaupunkiseudulla (Helsinki, Espoo, Vantaa, Kauniainen). | `perhepiiri.hoodit.fi`, vanha `.vercel.app`-osoite käyttäjäteksteissä |
| **`kylillä.fi`** (`xn--kylill-gua.fi`) | Alueellinen domain Kajaanin & Kainuun seudulle (karttafokus Kajaani; syötteet Lähellä.fi & Kainuun seurakunnat). | Älä ohjaa 301:llä pois `hoodeilla.fi`:hin — toimii omana alueversionaan |
| **Pääkaupunkiseutu** | Aina kokonaan auki kirjoitettuna kaikissa käyttäjälle näkyvissä teksteissä. | **`PKS`** (kielletty lyhenne käyttöliittymässä!) |

---

## 2. Yhteisö ja keskustelut (`Yhteisö`-välilehti)

| Virallinen UI-termi | Merkitys ja järjestys | Älä käytä |
| --- | --- | --- |
| **`Hoodit`** | Jodel-tyylinen alueellinen keskustelupalsta (`#yleinen · Lähi-hoodit` + 14 kanonista teemakanavaa). Vastaa palvelun `hoodeilla.fi`-brändiä. | **`Huudit`**, **`Lähihuudit`**, `Foorumi`, `Keskustelupalsta` välilehden nimenä |
| **`Tapahtumachat`** | Yhteisön 1. välilehti — tapahtumakohtainen keskustelu tapahtumaan ilmoittautuneille. | `Event chat` |
| **`Mätsien chat`** | Yhteisön 2. välilehti — yksityinen 1-to-1-keskustelu molemminpuolisesti mätsänneiden perheiden kesken. | `DM`, `Privaattichat` |
| **`Tralalero Taapero`** | Yhteisön 4. välilehti — Google Gemini API -pohjainen perheiden AI-apuri (pilke silmäkulmassa, 0 % Vauva.fi-draamaa, pakollinen tietosuojahyväksyntä ennen käyttöä). | `Perhepiiri AI` (vanha nimi) |
| **Anonyymi nimimerkki** | Yhteinen, globaalisti uniikki **Italian Brainrot × La Famiglia** -nimimerkki, joka on sama sekä **Hoodit**-palstalla että **Tralalero Taapero** -AI-chatissa (`ag_anonymous_nicknames`). | Eri nimimerkki AI-chatissa ja palstalla |

---

## 3. Päänavigaatio ja hallinta

| Virallinen UI-termi | Merkitys |
| --- | --- |
| **`Löydä`** | Päänäkymä: kartta, lähitapahtumat ja perhesuositukset. |
| **`Tapahtumat`** | Tapahtumakeskeinen kartta- ja listanäkymä (2. välilehti alavalikossa). |
| **`Perheet`** | Perhemätsäys ja uusien perheiden löytäminen (sis. lukemattomien mätsikutsujen laskurin). |
| **`Perhemätsit`** | Molemminpuolisesti yhdistyneet perheet kartalla, karusellissa, profiilissa ja ilmoituksissa. **Älä käytä** sanaa `perheosumat` tai `perheosuma`. |
| **`Yhteisö`** | Keskustelut järjestyksessä: `Tapahtumachat` → `Mätsien chat` → `Hoodit` → `Tralalero Taapero`. |
| **`Profiili`** | Perheprofiili, sijaintiasetukset, suosikkijärjestäjät ja tietosuoja-asetukset. |
| **`Data & Tietosuoja`** | Tummanharmaa tietosuoja- ja GDPR-painike näkymän oikeassa alakulmassa. |
| **`hoodeilla.fi · Tuki & Ylläpito`** | Tukikonsolin (`/tuki`) tunniste (ilman etusivulle palaavaa linkkiä). |

---

## 4. Saavutettavuus- ja tyylisäännöt UI-teksteille

- **Ei emojeja** käyttöliittymäelementeissä, otsikoissa tai napeissa — käytä `lucide-react`-ikoneja (`strokeWidth={2}`).
- **WCAG 2.1/2.2 AA -kontrasti** kaikissa teksti- ja painikeyhdistelmissä (vähintään 4.5:1 tekstille, 3:1 suurille elementeille).
- **Kanoninen tapahtumataksonomia:** ikäryhmät (5 + 1) ja 14 teemakanavaa tulevat aina dokumentista [TAKSONOMIA.md](./TAKSONOMIA.md).
- Lisää visuaalisia suunnitteluperiaatteita: [UI_DESIGN_PRINCIPLES.md](./UI_DESIGN_PRINCIPLES.md).
