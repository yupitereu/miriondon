import { ApiProperty } from '@nestjs/swagger';

export class DemoSessionResponseDto {
  @ApiProperty({ description: '체험용 일회성 세션 토큰' })
  sessionId!: string;

  @ApiProperty({ description: '체험용 데이터 키 캐시 비밀값' })
  keySecret!: string;

  @ApiProperty({ format: 'uuid', description: '생성된 샘플 가계부 ID' })
  ledgerId!: string;

  @ApiProperty({ description: '체험 세션 만료 시각 (ISO 8601)' })
  expiresAt!: string;
}

export class DemoOkResponseDto {
  @ApiProperty({ example: true })
  ok!: boolean;
}
