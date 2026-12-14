import { cookies } from 'next/headers';

import { readProfileHint, readSessionHint } from '@/shared/lib';
import { HomeView } from '@/views/home';

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionHint = readSessionHint(cookieStore);
  const profileHint = readProfileHint(cookieStore);

  return <HomeView hasSessionHint={hasSessionHint} profileHint={profileHint} />;
}
