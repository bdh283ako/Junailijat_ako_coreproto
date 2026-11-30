import React from 'react'
import type { Metadata } from 'next'
import { Inter, Momo_Trust_Display, Mynerve } from 'next/font/google'
import { CookieConsentManager } from '@/components/CookieConsentManager'
import './styles.css'

// Mynerve is limited to the brand title and event date numerals.
const inter = Inter({
  subsets: ['latin', 'latin-ext'], // skandinaavisten merkkien tuki
  variable: '--font-inter',
  display: 'swap',
})

const momoTrustDisplay = Momo_Trust_Display({
  weight: '400', // Momo Trust Display saatavilla vain painolla 400
  subsets: ['latin', 'latin-ext'], // skandinaavisten merkkien tuki
  variable: '--font-momo',
  display: 'swap',
  // Momo Trust Displaylle ei ole bundlattuja fallback-metriikoita,
  // joten estetään turha "Failed to find font override values" -varoitus.
  adjustFontFallback: false,
})

const mynerve = Mynerve({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-date-numeral',
  display: 'swap',
})

const title = 'Junailijat — perheiden tapahtumat'
const description = 'Löydä tapahtumia ja seuraa pääkaupunkiseudun perheille.'
const googleAnalyticsId = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title,
  description,
  icons: { icon: '/favicon.svg' },
  openGraph: { title, description },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fi">
      <body
        className={`${inter.variable} ${momoTrustDisplay.variable} ${mynerve.variable} min-h-screen bg-[var(--color-bg)] text-[var(--color-ink)] antialiased`}
      >
        <a className="skip-link" href="#main-content">
          Siirry sisältöön
        </a>
        <div id="root" tabIndex={-1}>
          {children}
        </div>
        <CookieConsentManager googleAnalyticsId={googleAnalyticsId} />
      </body>
    </html>
  )
}
