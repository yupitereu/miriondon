/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface AuthErrorResponseDto {
  message: string;
}

export interface AuthMeResponseDto {
  id: string;
  displayName: string | null;
  email: string | null;
}

/** GET /auth/kakao/callback — query params */
export interface AuthKakaoCallbackQuery {
  code: string;
  state: string;
}
