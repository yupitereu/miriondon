import { cookies } from 'next/headers';

import { createRouteMetadata, siteUrl } from './route-metadata';

import { readProfileHint, readSessionHint } from '@/shared/lib';
import { HomeView } from '@/views/home';

export const metadata = createRouteMetadata({
  title: '미리온돈 | 카드값·할부를 미리 빼는 가계부',
  description: '통장 잔액에 속지 마세요. 쓴 카드값·할부·고정 지출을 미리 반영해 지금 마음 편히 쓸 수 있는 남은 예산을 확인하세요.',
  path: '/'
});

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: '미리온돈',
      url: siteUrl,
      email: 'miriondon.support@gmail.com'
    },
    {
      '@type': 'WebSite',
      name: '미리온돈',
      url: siteUrl,
      description: '쓴 카드값과 할부, 고정 지출을 미리 반영해 마음 편히 쓸 수 있는 남은 예산을 확인하세요.',
      inLanguage: 'ko-KR'
    }
  ]
};

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionHint = readSessionHint(cookieStore);
  const profileHint = readProfileHint(cookieStore);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomeView hasSessionHint={hasSessionHint} profileHint={profileHint} />
    </>
  );
}
