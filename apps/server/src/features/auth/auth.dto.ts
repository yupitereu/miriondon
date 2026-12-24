import { ApiProperty } from '@nestjs/swagger';

export class AuthMeResponseDto {
  @ApiProperty({ format: 'uuid', example: '550e8400-e29b-41d4-a716-446655440000' })
  id!: string;

  @ApiProperty({ type: String, nullable: true, example: '영수' })
  displayName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'user@example.com' })
  email!: string | null;

  @ApiProperty({ example: true })
  termsAccepted!: boolean;

  @ApiProperty({ example: false, required: false })
  isDemo?: boolean;
}

export class AuthConsentRequestDto {
  @ApiProperty({ example: true })
  termsAgreed!: boolean;

  @ApiProperty({ example: true })
  privacyAgreed!: boolean;
}

export class AuthConsentResponseDto {
  @ApiProperty({ example: true })
  ok!: boolean;

  @ApiProperty({ example: true })
  termsAccepted!: boolean;

  @ApiProperty({ example: false, required: false })
  isDemo?: boolean;
}

export class AuthErrorResponseDto {
  @ApiProperty({ example: '요청을 처리할 수 없습니다.' })
  message!: string;
}
