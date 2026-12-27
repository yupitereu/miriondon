import { CommonDialogHost, CommonToastHost } from '@repo/ui-composition';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import '@repo/ui-core/globals.css';

import { Providers } from './providers';
import { APPLE_STARTUP_IMAGES } from './pwa-startup-images';
import { siteDescription, siteName, siteTitle, siteUrl } from './route-metadata';

import { THEME_INIT_SCRIPT } from '@/shared/lib';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  verification: { other: { 'naver-site-verification': 'f538100fd258bf5a474a2cdc426f82707e5f2f8e' } },
  title: {
    default: siteTitle,
    template: `%s | ${siteName}`
  },
  description: siteDescription,
  appleWebApp: {
    capable: true,
    title: siteName,
    statusBarStyle: 'default',
    startupImage: APPLE_STARTUP_IMAGES
  },
  other: {
    'apple-mobile-web-app-capable': 'yes'
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
      { url: '/icons/favicon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' }
    ],
    shortcut: ['/favicon.ico'],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]
  },
  openGraph: {
    siteName,
    locale: 'ko_KR',
    type: 'website',
    title: siteTitle,
    description: siteDescription,
    images: [{ url: '/opengraph-image.png', width: 1200, height: 630, alt: siteTitle }]
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
    images: ['/opengraph-image.png']
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f8f8f9'
};

export default async function RootLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  await connection();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans bg-background text-foreground antialiased">
        <Providers>{children}</Providers>
        <CommonDialogHost />
        <CommonToastHost />
      </body>
    </html>
  );
}
