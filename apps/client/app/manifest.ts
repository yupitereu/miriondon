import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: '미리온돈',
    short_name: '미리온돈',
    description: '나갈 돈 미리 뺀 온전한 내 돈',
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
