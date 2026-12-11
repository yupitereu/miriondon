import { ApiProperty } from '@nestjs/swagger';

export class LedgerMemberProfileDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: String, nullable: true }) avatarColor!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarSrc!: string | null;
  @ApiProperty() isNonMember!: boolean;
}

export class LedgerMemberProfilesResponseDto {
  @ApiProperty({ type: [LedgerMemberProfileDto] }) profiles!: LedgerMemberProfileDto[];
}
