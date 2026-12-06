import { CommonDialogHost, CommonToastHost } from '@repo/ui-composition';
import type { Metadata, Viewport } from 'next';
import { Noto_Sans_KR } from 'next/font/google';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import '@repo/ui-core/globals.css';

import { Providers } from './providers';

const notoSansKr = Noto_Sans_KR({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-noto-sans-kr'
});

export const metadata: Metadata = {
  title: '미리온돈 | 나갈 돈 미리 뺀 온전한 내 돈',
  description: '쓴 카드값과 할부, 고정 지출을 미리 반영해 마음 편히 쓸 수 있는 남은 예산을 확인하세요.'
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false
};

export default async function RootLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  await connection();
  return (
    <html lang="ko" className={notoSansKr.variable} style={{ colorScheme: 'light' }}>
      <body className="font-sans bg-background text-foreground antialiased">
        <Providers>{children}</Providers>
        <CommonDialogHost />
        <CommonToastHost />
      </body>
    </html>
  );
}
