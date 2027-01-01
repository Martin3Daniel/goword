import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GoWord — Daily Bible reading & reflection',
    short_name: 'GoWord',
    description:
      'A local-first Bible reading companion with full scripture, chapter-linked Learns, and habit streaks.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fbf7f1',
    theme_color: '#8a5a1e',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}