import type { MetadataRoute } from 'next';

import { siteDescription, siteName } from './route-metadata';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: siteName,
    short_name: siteName,
    description: siteDescription,
    start_url: '/settlement/monthly',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fbfaf9',
    theme_color: '#fbfaf9',
    lang: 'ko',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any'
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any'
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ]
  };
}
