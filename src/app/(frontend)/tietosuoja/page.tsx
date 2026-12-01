import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowLeft,
  CalendarDays,
  Database,
  ExternalLink,
  FileText,
  Handshake,
  Info,
  Lock,
  MapPin,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react'

export const metadata: Metadata = {
  title: 'Tietosuojaseloste (luonnos) — hoodeilla.fi',
  description:
    'EU:n yleisen tietosuoja-asetuksen (GDPR, EU 2016/679) mukainen tietosuojaselosteen luonnos hoodeilla.fi (PerhePiiri / Junailijat) -verkkopalvelulle.',
}

export default function TietosuojaPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8 text-[var(--color-ink)] sm:px-6"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
        >
          <ArrowLeft aria-hidden="true" size={15} strokeWidth={2} />
          Takaisin etusivulle
        </Link>
        <Link
          href="/saavutettavuus"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
        >
          <FileText aria-hidden="true" size={15} strokeWidth={2} />
          Saavutettavuusseloste
        </Link>
      </div>

      <article className="space-y-6 rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-xs sm:p-8">
        <header className="space-y-2.5 border-b border-[var(--color-border)] pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F5D50]/65 bg-[var(--color-accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--color-on-accent-soft)]">
              <ShieldCheck aria-hidden="true" size={14} strokeWidth={2} />
              EU GDPR (2016/679) · Tietosuojalaki 1050/2018
            </span>
            <span className="inline-flex items-center rounded-lg border border-[#B45309]/40 bg-amber-50 px-2.5 py-1 text-xs font-bold text-[#92400E]">
              Luonnos · päivitetty 1.12.2026
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
            Tietosuojaseloste (luonnos)
          </h1>
          <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Tämä tietosuojaselosteen luonnos kuvaa, miten <strong>PerhePiiri / Junailijat</strong>{' '}
            -verkkopalvelu käsittelee henkilötietoja. Palvelu on kehitys- ja pilotointivaiheessa
            Pääkaupunkiseudun perheille suunnattujen tapahtumien ja perheyhteisön löytämiseen.
            Sovellusdata tallentuu EU-alueen PostgreSQL-tietokantaan.
          </p>
        </header>

        <section aria-labelledby="controller-heading" className="space-y-2">
          <h2 id="controller-heading" className="text-lg font-bold text-[var(--color-ink)]">
            1. Rekisterinpitäjä ja yhteystiedot
          </h2>
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-sm leading-relaxed text-[var(--color-ink)]">
            <p>
              <strong>Palvelu:</strong>{' '}
              <a
                href="https://hoodeilla.fi"
                className="font-semibold underline decoration-[#2F5D50]/50 underline-offset-2 hover:text-[#2F5D50]"
              >
                hoodeilla.fi
              </a>{' '}
              (PerhePiiri / Junailijat -verkkopalvelu; rinnakkaisosoite kylillä.fi)
            </p>
            <p className="mt-1">
              <strong>Tietosuojayhteydenotot:</strong>{' '}
              <a
                href="mailto:tietosuoja@hoodeilla.fi"
                className="font-semibold underline decoration-[#2F5D50]/50 underline-offset-2 hover:text-[#2F5D50]"
              >
                tietosuoja@hoodeilla.fi
              </a>
            </p>
            <p className="mt-1 text-[var(--color-ink-muted)]">
              <em>
                Luonnoshuomautus: Rekisterinpitäjän virallinen nimi ja Y-tunnus
                täydennetään tähän ennen julkista tuotantokäyttöönottoa.
              </em>
            </p>
          </div>
        </section>

        <section aria-labelledby="data-categories-heading" className="space-y-3">
          <h2 id="data-categories-heading" className="text-lg font-bold text-[var(--color-ink)]">
            2. Käsiteltävät henkilötiedot ja tietojen minimointi
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--color-ink)]">
            <li>
              <strong>Tunnistautumistiedot (Google OAuth):</strong> Google-tilin tunniste, nimi ja
              sähköpostiosoite käyttäjän tunnistamiseen. Sähköpostiosoitetta ei näytetä muille
              käyttäjille julkisena tietona.
            </li>
            <li>
              <strong>Perheprofiili:</strong> Näyttönimi, perhenimi, karkea kotikunta ja asuinalue,
              hakusäde, lasten ikäryhmät/iät sekä kiinnostuksen kohteet ja tapahtumailmoittautumiset.
            </li>
            <li>
              <strong>Sijaintitietojen minimointi:</strong> Muille perheille näytetään vain karkea
              alue ja hakusäde (esimerkiksi kunta, kaupunginosa ja enimmäisetäisyys). Tarkka
              kotikoordinaatti ja Digitransit-osoitehaulla haettu katuosoite näkyvät vain sinulle
              itsellesi — yksittäiselle perhemätsille tarkka sijainti jaetaan vain erillisellä
              luvallasi, jonka voit perua milloin tahansa.
            </li>
            <li>
              <strong>Tekniset loki- ja kiintiötiedot:</strong> Kirjautumistapahtumien ja
              kirjautumisvirheiden tekninen audit-loki tietoturvaa ja vianmääritystä varten sekä
              AI-apurin ja sähköpostikutsujen 24 tunnin kiintiötiedot (enintään 10 kpl / 24 h) ilman
              kotiosoitteita.
            </li>
          </ul>
        </section>

        <section aria-labelledby="community-channels-heading" className="space-y-3">
          <h2
            id="community-channels-heading"
            className="text-lg font-bold text-[var(--color-ink)]"
          >
            3. Keskustelupalsta, tapahtumachat ja mätsikeskustelut
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Yhteisötoiminnot on eriytetty kolmeen erilliseen luottamustasoon, jotta yksityiset
            keskustelut eivät sekoitu julkisempiin huoneisiin:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-ink)]">
                <Handshake
                  aria-hidden="true"
                  size={15}
                  strokeWidth={2}
                  className="shrink-0 text-[#2F5D50]"
                />
                Mätsien chat — luottamuspiiri
              </h3>
              <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                Kanava <code>family:&lt;matchId&gt;</code> on vain kahden perheen välinen
                yksityiskeskustelu. Se avautuu vasta molemminpuolisen hyväksynnän jälkeen, ja
                viestit poistuvat pysyvästi profiilin poiston yhteydessä.
              </p>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-ink)]">
                <MessageSquare
                  aria-hidden="true"
                  size={15}
                  strokeWidth={2}
                  className="shrink-0 text-[#2F5D50]"
                />
                Huonepalsta — nimimerkki
              </h3>
              <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                Palstaviestit ovat erillään mätsikeskusteluista. Nimimerkkitilassa muille näytetään
                esimerkiksi <code>KotiKetunPerhe</code>, ei sähköpostiosoitetta eikä oikeaa
                perhenimeä. Profiilin poiston yhteydessä yhteisöviestit jäävät keskusteluihin
                anonymisoituna (<strong>Poistunut käyttäjä</strong>).
              </p>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-ink)]">
                <CalendarDays
                  aria-hidden="true"
                  size={15}
                  strokeWidth={2}
                  className="shrink-0 text-[#2F5D50]"
                />
                Tapahtumachat
              </h3>
              <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                <code>event:&lt;eventId&gt;</code>-kanava kuuluu vain kyseiselle tapahtumalle.
                Osallistuminen on oletuksena anonyymiä, ja profiilin poisto irrottaa sähköpostisi ja
                vaihtaa nimellä kirjoitetut viestit muotoon <strong>Poistunut käyttäjä</strong>.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="legal-basis-heading" className="space-y-2">
          <h2 id="legal-basis-heading" className="text-lg font-bold text-[var(--color-ink)]">
            4. Käsittelyn tarkoitus, oikeusperuste ja pääsynhallinta
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--color-ink)]">
            <li>
              <strong>Palvelun tuottaminen (GDPR 6 art. 1 b):</strong> Perheprofiilin,
              tapahtumasuositusten, mätsien, keskustelujen ja toisen huoltajan kutsujen toteutus.
            </li>
            <li>
              <strong>Suostumus (GDPR 6 art. 1 a):</strong> Tarkan kotikoordinaatin jakaminen
              yksittäiselle perhemätsille sekä mahdolliset valinnaiset evästeet.
            </li>
            <li>
              <strong>Oikeutettu etu (GDPR 6 art. 1 f):</strong> Palvelun tietoturva,
              kirjautumisvirheiden vianmääritys ja väärinkäytösten ehkäisy.
            </li>
            <li>
              <strong>Ylläpidon tietosuojaminimointi:</strong> Tukikäyttöliittymään pääsy on rajattu
              valtuutetulle tukiryhmälle. Ylläpitonäkymä näyttää käyttäjistä vain teknisen
              metatiedon (tunnus, näyttönimi, viimeisin kirjautuminen, kirjautumisvirheet, karkea
              kunta ja lasten lukumäärä) — ei koskaan tarkkaa katuosoitetta, koordinaatteja tai
              lasten yksityiskohtaisia tietoja.
            </li>
          </ul>
        </section>

        <section aria-labelledby="processors-heading" className="space-y-2">
          <h2 id="processors-heading" className="text-lg font-bold text-[var(--color-ink)]">
            5. Tietojen sijainti, käsittelijät ja säilytysajat
          </h2>
          <div className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-sm leading-relaxed text-[var(--color-ink)]">
            <div className="flex items-start gap-2">
              <Database
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <p>
                <strong>Tietokanta ja isännöinti:</strong> Käyttäjä- ja tapahtumatiedot tallennetaan
                EU-alueella sijaitsevaan Neon PostgreSQL -tietokantaan (Frankfurt, Saksa).
                Sähköpostikutsut toimitetaan EU-alueen Resend-palvelun kautta ilman kotiosoitteita.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <MapPin
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <p>
                <strong>Osoitehaku (Digitransit):</strong> Osoitehaku käyttää Digitransit-rajapintaa
                ilman käyttäjätunnisteita.
              </p>
            </div>
            <div className="space-y-1.5 rounded-xl border border-[#2F5D50]/30 bg-[var(--color-surface)] p-3">
              <p className="font-bold text-[var(--color-ink)]">
                AI-apuri (Tralalero Taapero / Google Gemini API) — konteksti, grounding ja suostumus
              </p>
              <p className="text-xs leading-relaxed text-[var(--color-ink)]">
                AI-apurin käyttö on vapaaehtoista ja edellyttää erillisen suostumuksen ensimmäisellä
                käyttökerralla. Jos suostumusta ei anneta, AI-apuri on estetty eikä tietoja välitetä
                Google Gemini API:in.
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--color-ink)]">
                <li>
                  <strong>Gemini API:in välitettävä konteksti ja grounding:</strong> perhenimi,
                  karkea kotialue/kunta, lasten ikämerkinnät ja ikäryhmät, läheisten tukiverkostoroolit
                  (ilman nimiä, esim. isovanhempi), mieliaktiviteetit ja kiinnostukset, hakuasetukset
                  (kaupunkirajaus, hakusäde km, ikäryhmä- ja maksuttomuustoiveet), enintään{' '}
                  <strong>12 lähialueen julkista tapahtumaa</strong> grounding-datana (otsikko,
                  paikka/kunta, aika, ikäryhmä, hinta, pyöristetty etäisyys km) sekä käyttäjän oma
                  kysymys ja enintään 8 viimeisintä saman istunnon viestiä.
                </li>
                <li>
                  <strong>EI koskaan välitetä Gemini API:in:</strong> tarkkaa kotiosoitetta tai
                  kotikoordinaatteja, sähköpostiosoitetta, toisen huoltajan tietoja, yksityisiä
                  mätsi- tai yhteisöviestejä eikä kirjautumistunnuksia.
                </li>
                <li>
                  <strong>Miten Google käyttää Gemini API -tietoja:</strong> Käsittely määräytyy
                  Googlen virallisten Gemini API -ehtojen mukaan (maksullisella API-tasolla Google ei
                  käytä syötteitä mallien kouluttamiseen; maksuttomalla tasolla Google voi käyttää
                  syötteitä tuotteidensa ja mallien kehittämiseen — älä syötä arkaluonteisia
                  henkilötietoja chat-kenttään):{' '}
                  <a
                    href="https://ai.google.dev/gemini-api/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#2F5D50] underline underline-offset-2 hover:text-[#9E4B16]"
                  >
                    Gemini API Additional Terms of Service
                    <ExternalLink aria-hidden="true" size={12} strokeWidth={2} />
                  </a>{' '}
                  ja{' '}
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#2F5D50] underline underline-offset-2 hover:text-[#9E4B16]"
                  >
                    Google Privacy Policy
                    <ExternalLink aria-hidden="true" size={12} strokeWidth={2} />
                  </a>
                  .
                </li>
              </ul>
            </div>
            <div className="flex items-start gap-2">
              <Info
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[var(--color-accent)]"
              />
              <p>
                <strong>Säilytysaika:</strong> Profiilitietoja säilytetään niin kauan kuin tili on
                aktiivinen. Voit poistaa profiilisi ja henkilötietosi milloin tahansa itse
                profiiliasetuksista.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="rights-heading" className="space-y-2">
          <h2 id="rights-heading" className="text-lg font-bold text-[var(--color-ink)]">
            6. Oikeutesi (GDPR 15–22 art.) ja itsepalvelutoiminnot
          </h2>
          <div className="space-y-2 rounded-2xl border border-[#2F5D50]/35 bg-[#E7F1EF]/55 p-4 text-sm leading-relaxed text-[var(--color-ink)]">
            <p className="inline-flex items-center gap-1.5 font-bold text-[#1A3C34]">
              <Lock aria-hidden="true" size={15} strokeWidth={2} />
              Hallitse tietojasi suoraan Profiili-asetuksista kirjautuneena:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--color-ink)]">
              <li>
                <strong>Omien tietojen tarkastus ja vienti (15 &amp; 20 art.):</strong> Voit ladata
                koneluettavan JSON-kopion omasta profiilistasi, ilmoittautumisistasi, minimoiduista
                mätsiviitteistä sekä <strong>vain itse lähettämistäsi viesteistä</strong> (muiden
                käyttäjien viestejä ei luovuteta).
              </li>
              <li>
                <strong>Oikeus tietojen poistamiseen (17 art.):</strong> Profiilin poisto poistaa
                pysyvästi perheprofiilisi, mätsit, kahdenväliset perhemätsien chatit,
                tapahtumailmoittautumiset ja käyttölokit sekä anonymisoi huonepalsta- ja
                tapahtumachat-viestisi muotoon <strong>Poistunut käyttäjä</strong>.
              </li>
              <li>
                <strong>Oikeus oikaisuun, rajoittamiseen ja suostumuksen peruuttamiseen:</strong>{' '}
                Voit muokata profiilitietojasi, kytkeä profiilin näkyvyyden pois päältä tai perua
                tarkan sijainnin jakamisen yksittäiseltä perhemätsiltä milloin tahansa.
              </li>
              <li>
                <strong>Valitusoikeus valvontaviranomaiselle:</strong> Sinulla on oikeus tehdä
                valitus Tietosuojavaltuutetun toimistolle, jos katsot henkilötietojesi käsittelyn
                rikkovan tietosuojalainsäädäntöä:{' '}
                <a
                  href="https://tietosuoja.fi/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#2F5D50] underline underline-offset-2 hover:text-[#9E4B16]"
                >
                  tietosuoja.fi
                  <ExternalLink aria-hidden="true" size={13} strokeWidth={2} />
                </a>
                .
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="cookies-heading" className="space-y-2">
          <h2 id="cookies-heading" className="text-lg font-bold text-[var(--color-ink)]">
            7. Evästeet ja selaimen paikallinen tallennus
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-ink)]">
            Palvelu käyttää välttämättömiä istunto- ja tietoturvaevästeitä kirjautumisen
            ylläpitämiseen sekä selainasetuksia käyttäjän omien suodattimien ja evästevalintojen
            tallentamiseen. Palvelussa ei käytetä kolmansien osapuolten mainosseurantaevästeitä.
            Voit tarkastella ja muuttaa evästevalintojasi milloin tahansa evästeasetuksista.
          </p>
        </section>
      </article>
    </main>
  )
}
