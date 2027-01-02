import type { Metadata } from 'next';
import { Literata, Plus_Jakarta_Sans } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import ThemeInit from '@/components/theme-init';
import ServiceWorkerRegister from '@/components/service-worker-register';
import OtaUpdateManager from '@/components/ota-update-manager';
import NativeAuthBridge from '@/components/native-auth-bridge';
import AppDownloadBanner from '@/components/app-download-banner';
import './globals.css';

const sans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
  weight: ['500', '600', '700', '800'],
});

const serif = Literata({
  subsets: ['latin'],
  variable: '--font-literata',
  display: 'swap',
  weight: ['400', '700'],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://goword-4.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'GoWord',
  title: 'GoWord — Daily Bible reading & reflection',
  description:
    'A local-first Bible reading companion with full scripture, chapter-linked Learns, and habit streaks.',
  keywords: [
    'Bible',
    'reading',
    'reflection',
    'devotional',
    'local-first',
    'scripture',
  ],
  classification: 'Religious',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    type: 'website',
    siteName: 'GoWord',
    title: 'GoWord — Daily Bible reading & reflection',
    description:
      'A local-first Bible reading companion with full scripture, chapter-linked Learns, and habit streaks.',
    url: '/',
    images: [
      {
        url: '/og.png',
        width: 1200,
        height: 630,
        alt: 'GoWord — Daily Bible reading & reflection',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GoWord — Daily Bible reading & reflection',
    description:
      'A local-first Bible reading companion with full scripture, chapter-linked Learns, and habit streaks.',
    images: ['/og.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <ThemeInit />
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegister />
        <OtaUpdateManager />
        <NativeAuthBridge />
        <AppDownloadBanner />
      </body>
    </html>
  );
}