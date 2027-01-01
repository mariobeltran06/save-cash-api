import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { SavingsAccountStatus } from '../savings-enums.js';

export class ListSavingsAccountsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las que usas (`active`) o solo las cerradas (`closed`). Sin él llegan todas',
    enum: SavingsAccountStatus,
    enumName: 'SavingsAccountStatus',
  })
  @IsOptional()
  @IsEnum(SavingsAccountStatus)
  status?: SavingsAccountStatus;

  @ApiPropertyOptional({
    description: 'Solo las de ese banco: su `id` en `GET /api/v1/banks`',
  })
  @IsOptional()
  @IsString()
  bankId?: string;
}
