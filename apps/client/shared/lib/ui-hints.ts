type CookieReader = { get: (name: string) => { value: string } | undefined };

export type ProfileHint = {
  name?: string;
  email?: string;
  avatarSrc?: string;
  avatarColor?: string;
  hasAvatarImage?: boolean;
};

/** 프로필 표시 힌트의 JSON 형식과 이전 문자열 쿠키 형식을 모두 읽는다. */
export const parseProfileHint = (value?: string): ProfileHint | undefined => {
  if (!value) return undefined;

  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === 'object' && parsed !== null) {
      const hint = parsed as Record<string, unknown>;
      return {
        ...(typeof hint.name === 'string' ? { name: hint.name } : {}),
        ...(typeof hint.email === 'string' ? { email: hint.email } : {}),
        ...(typeof hint.avatarSrc === 'string' ? { avatarSrc: hint.avatarSrc } : {}),
        ...(typeof hint.avatarColor === 'string' ? { avatarColor: hint.avatarColor } : {}),
        ...(hint.hasAvatarImage === true ? { hasAvatarImage: true } : {})
      };
    }
  } catch {
    // 기존 쿠키는 JSON이 아닌 이미지 경로나 색상 문자열임.
  }

  if (value === 'image') return { hasAvatarImage: true };
  if (value.startsWith('/profile/avatar')) return { hasAvatarImage: true };
  return { avatarColor: value };
};

/** 기존 브라우저 쿠키를 새 UI 힌트 쿠키로 전환하는 동안 표시 상태를 읽는다. */
export const readSessionHint = (cookies: CookieReader) => cookies.get('session_hint')?.value === '1' || cookies.get('miriondon_session_hint')?.value === '1';

/** 프로필 이미지·색상·이름·이메일을 초기 화면에 표시하기 위한 힌트를 읽는다. */
export const readProfileHint = (cookies: CookieReader): ProfileHint | undefined => {
  const current = parseProfileHint(cookies.get('profile_hint')?.value);
  if (current) return current;
  if (cookies.get('miriondon_profile_avatar_image')?.value === '1') return { hasAvatarImage: true };
  const legacyColor = cookies.get('miriondon_profile_avatar_color')?.value;
  return legacyColor ? { avatarColor: legacyColor } : undefined;
};
