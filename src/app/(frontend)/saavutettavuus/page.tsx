import type { Metadata } from 'next'
import Link from 'next/link'
import { Accessibility, ArrowLeft, CheckCircle2, ExternalLink, Info, Mail } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Saavutettavuusseloste — PerhePiiri / Junailijat',
  description:
    'EU:n saavutettavuusdirektiivin (EU) 2016/2102 ja digipalvelulain (306/2019) mukainen saavutettavuusseloste PerhePiiri / Junailijat -verkkopalvelulle.',
}

export default function SaavutettavuusPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8 text-[var(--color-ink)] sm:px-6"
    >
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
        >
          <ArrowLeft aria-hidden="true" size={15} strokeWidth={2} />
          Takaisin etusivulle
        </Link>
      </div>

      <article className="space-y-6 rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-xs sm:p-8">
        <header className="space-y-2 border-b border-[var(--color-border)] pb-5">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F5D50]/65 bg-[var(--color-accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--color-on-accent-soft)]">
            <Accessibility aria-hidden="true" size={14} strokeWidth={2} />
            EU (2016/2102) · Digipalvelulaki 306/2019 · WCAG 2.1 AA
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
            Saavutettavuusseloste
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">
            Tämä saavutettavuusseloste koskee <strong>PerhePiiri / Junailijat</strong>{' '}
            -verkkopalvelua ja on päivitetty <strong>30.11.2026</strong>. Palvelun saavutettavuus on
            arvioitu itsearviointina koodi- ja käyttöliittymäauditoinnilla WCAG 2.1 / 2.2 AA -kriteerejä
            sekä EN 301 549 -standardia vasten.
          </p>
        </header>

        <section aria-labelledby="status-heading" className="space-y-2">
          <h2 id="status-heading" className="text-lg font-bold text-[var(--color-ink)]">
            Digipalvelun saavutettavuuden tila
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-ink)]">
            Palvelu täyttää <strong>pääosin</strong> saavutettavuusvaatimukset (WCAG 2.1 taso AA).
            Käyttöliittymässä on kiinnitetty erityistä huomiota:
          </p>
          <ul className="space-y-1.5 pt-1 text-sm text-[var(--color-ink)]">
            <li className="flex items-start gap-2">
              <CheckCircle2
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <span>
                <strong>Värikontrastit:</strong> Kaikki teksti- ja käyttöliittymävärit täyttävät
                WCAG AA -kontrastivaatimukset (teksti vähintään 4,5:1, komponenttien rajat vähintään
                3:1), eikä tietoa välitetä pelkästään värillä.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <span>
                <strong>Näppäimistökäyttö ja fokus:</strong> Kaikki toiminnot ovat käytettävissä
                näppäimistöllä, sivun alussa on hyppylinkki suoraan pääsisältöön ja aktiivisella
                elementillä on korkean kontrastin 3 px fokuskehys (<code>:focus-visible</code>).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <span>
                <strong>Kosketusalueet ja skaalautuvuus:</strong> Mobiililaitteilla interaktiiviset
                painikkeet ja kentät ovat vähintään 44 × 44 px, ja sisältö mukautuu 200 %
                tekstisuurennokseen ilman vaakasuuntaista vieritystä.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#2F5D50]"
              />
              <span>
                <strong>Kartan tekstivastine:</strong> Karttanäkymässä näytetyt tapahtumat ja
                perhemätsit ovat aina selattavissa, suodatettavissa ja avattavissa myös rakenteisena
                tekstiluettelona suoraan kartan alapuolella.
              </span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="limitations-heading" className="space-y-2">
          <h2 id="limitations-heading" className="text-lg font-bold text-[var(--color-ink)]">
            Tunnetut rajoitteet ja ulkopuolinen sisältö
          </h2>
          <div className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-sm text-[var(--color-ink)]">
            <div className="flex items-start gap-2">
              <Info
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[var(--color-accent)]"
              />
              <div>
                <strong>Karttapohjat (Esri / OpenStreetMap / Leaflet):</strong> Karttakuvatiilet
                ovat kolmannen osapuolen visuaalista kartta-aineistoa (direktiivin 1(4)(d) artiklan
                mukainen karttapalvelupoikkeus). Kaikki tapahtuma- ja sijaintitiedot tarjotaan
                saavutettavassa tekstimuodossa kartan alla.
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Info
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[var(--color-accent)]"
              />
              <div>
                <strong>Kolmansien osapuolten tapahtumasyötteet:</strong> Tapahtumakuvaukset ja
                ulkoiset linkit tulevat Linked Events-, Lähellä.fi- ja seurakuntien rajapinnoista;
                ulkoisten sivustojen saavutettavuudesta vastaa kukin tapahtumanjärjestäjä.
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Info
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[var(--color-accent)]"
              />
              <div>
                <strong>Kehittäjän diagnostiikkanäkymät (<code>?debug=1</code>):</strong>{' '}
                Valinnaiset kehittäjäpaneelit on tarkoitettu vain tekniseen testaamiseen eikä niitä
                näytetä tavallisille käyttäjille.
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="feedback-heading" className="space-y-2">
          <h2 id="feedback-heading" className="text-lg font-bold text-[var(--color-ink)]">
            Huomasitko saavutettavuuspuutteen? Anna palautetta
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-ink)]">
            Pyrimme korjaamaan kaikki havaitut saavutettavuuspuutteet viipymättä. Voit ilmoittaa
            puutteesta sähköpostitse:
          </p>
          <p className="text-sm">
            <a
              href="mailto:saavutettavuus@junailijat.fi?subject=Saavutettavuuspalaute%20(PerhePiiri)"
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-accent)] underline hover:no-underline"
            >
              <Mail aria-hidden="true" size={15} strokeWidth={2} />
              saavutettavuus@junailijat.fi
            </a>
          </p>
        </section>

        <section
          aria-labelledby="authority-heading"
          className="space-y-2 border-t border-[var(--color-border)] pt-5"
        >
          <h2 id="authority-heading" className="text-lg font-bold text-[var(--color-ink)]">
            Valvontaviranomainen
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Jos huomaat sivustolla saavutettavuusongelmia, anna ensin palautetta meille. Vastauksessa
            voi mennä enintään 14 päivää. Jos et ole tyytyväinen saamaasi vastaukseen, voit tehdä
            ilmoituksen Liikenne- ja viestintävirasto Traficomille:
          </p>
          <p className="text-sm">
            <a
              href="https://www.saavutettavuusvaatimukset.fi"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-accent)] underline hover:no-underline"
            >
              Liikenne- ja viestintävirasto Traficom — Saavutettavuusvaatimukset.fi
              <ExternalLink aria-hidden="true" size={14} strokeWidth={2} />
            </a>
          </p>
        </section>
      </article>
    </main>
  )
}
