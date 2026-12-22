import { CommonDialogHost, CommonToastHost } from '@repo/ui-composition';
import type { Metadata, Viewport } from 'next';
import { Noto_Sans_KR } from 'next/font/google';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import '@repo/ui-core/globals.css';

import { Providers } from './providers';
import { APPLE_STARTUP_IMAGES } from './pwa-startup-images';
import { siteUrl } from './route-metadata';

const notoSansKr = Noto_Sans_KR({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-noto-sans-kr'
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  verification: { other: { 'naver-site-verification': 'f538100fd258bf5a474a2cdc426f82707e5f2f8e' } },
  title: {
    default: '미리온돈 | 나갈 돈 미리 뺀 온전한 내 돈',
    template: '%s | 미리온돈'
  },
  description: '쓴 카드값과 할부, 고정 지출을 미리 반영해 마음 편히 쓸 수 있는 남은 예산을 확인하세요.',
  appleWebApp: {
    capable: true,
    title: '미리온돈',
    statusBarStyle: 'default',
    startupImage: APPLE_STARTUP_IMAGES
  },
  other: {
    'apple-mobile-web-app-capable': 'yes'
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]
  },
  openGraph: {
    siteName: '미리온돈',
    locale: 'ko_KR',
    type: 'website',
    title: '미리온돈 | 나갈 돈 미리 뺀 온전한 내 돈',
    description: '쓴 카드값과 할부, 고정 지출을 미리 반영해 마음 편히 쓸 수 있는 남은 예산을 확인하세요.',
    images: [{ url: '/opengraph-image.png', width: 1200, height: 630, alt: '미리온돈 - 나갈 돈 미리 뺀 온전한 내 돈' }]
  },
  twitter: {
    card: 'summary_large_image',
    title: '미리온돈 | 나갈 돈 미리 뺀 온전한 내 돈',
    description: '쓴 카드값과 할부, 고정 지출을 미리 반영해 마음 편히 쓸 수 있는 남은 예산을 확인하세요.',
    images: ['/opengraph-image.png']
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#fbfaf9'
};

export default async function RootLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  await connection();
  return (
    <html lang="ko" className={notoSansKr.variable} style={{ colorScheme: 'light', backgroundColor: '#fbfaf9' }}>
      <body className="font-sans bg-background text-foreground antialiased" style={{ backgroundColor: '#fbfaf9' }}>
        <Providers>{children}</Providers>
        <CommonDialogHost />
        <CommonToastHost />
      </body>
    </html>
  );
}
