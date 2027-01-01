import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { TermDepositStatus } from '../deposit-enums.js';

export class ListTermDepositsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los que siguen en plazo (`active`), los que ya vencieron y no has retirado (`matured`) o los retirados (`withdrawn`). Sin él llegan todos',
    enum: TermDepositStatus,
    enumName: 'TermDepositStatus',
  })
  @IsOptional()
  @IsEnum(TermDepositStatus)
  status?: TermDepositStatus;

  @ApiPropertyOptional({
    description: 'Solo los de ese banco: su `id` en `GET /api/v1/banks`',
  })
  @IsOptional()
  @IsString()
  bankId?: string;
}
