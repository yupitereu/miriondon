import { CommonDialogHost, CommonToastHost } from '@repo/ui-composition';
import type { Metadata, Viewport } from 'next';
import { Noto_Sans_KR } from 'next/font/google';

import '@repo/ui-core/globals.css';

const notoSansKr = Noto_Sans_KR({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-noto-sans-kr'
});

export const metadata: Metadata = {
  title: '미리온돈 Admin · 카드 상품 관리',
  description: '미리온돈 공용 카드 상품 및 실적 조건 로컬 관리 도구',
  robots: {
    index: false,
    follow: false
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={notoSansKr.variable} style={{ colorScheme: 'light' }}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {children}
        <CommonDialogHost />
        <CommonToastHost />
      </body>
    </html>
  );
}
