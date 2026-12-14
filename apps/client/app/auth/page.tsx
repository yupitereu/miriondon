import { cookies } from 'next/headers';

import { readSessionHint } from '@/shared/lib';
import { AuthView } from '@/views/auth';

export default async function AuthPage() {
  const cookieStore = await cookies();
  const shouldCheckSession = readSessionHint(cookieStore);

  return <AuthView shouldCheckSession={shouldCheckSession} />;
}
