import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { LoanStatus } from '../../loans/loan-enums.js';

export class ListBankCreditsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los que aún se deben (`pending`) o solo los ya pagados (`paid`). Sin él llegan los dos',
    enum: LoanStatus,
    enumName: 'LoanStatus',
  })
  @IsOptional()
  @IsEnum(LoanStatus)
  status?: LoanStatus;

  @ApiPropertyOptional({
    description: 'Solo los de ese banco: su `id` en `GET /api/v1/banks`',
  })
  @IsOptional()
  @IsString()
  bankId?: string;
}
