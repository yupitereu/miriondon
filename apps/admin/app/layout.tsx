import { CommonDialogHost, CommonToastHost } from '@repo/ui-composition';
import type { Metadata, Viewport } from 'next';

import '@repo/ui-core/globals.css';

export const metadata: Metadata = {
  title: '미리온돈 Admin',
  description: '미리온돈 로컬 관리 도구 (카드 상품 · 제보/피드백)',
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
    <html lang="ko" style={{ colorScheme: 'light' }}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {children}
        <CommonDialogHost />
        <CommonToastHost />
      </body>
    </html>
  );
}
