import type { Metadata } from 'next';
import { Literata, Plus_Jakarta_Sans } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import ThemeInit from '@/components/theme-init';
import ServiceWorkerRegister from '@/components/service-worker-register';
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

export const metadata: Metadata = {
  title: 'GoWord — Daily Bible reading & reflection',
  description:
    'A local-first Bible reading companion with full scripture, chapter-linked Learns, and habit streaks.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <ThemeInit />
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}