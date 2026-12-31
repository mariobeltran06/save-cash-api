import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { LoanStatus } from '../loan-enums.js';

export class ListLoansQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los que aún debes (`pending`) o solo los ya pagados (`paid`). Sin él llegan los dos',
    enum: LoanStatus,
    enumName: 'LoanStatus',
  })
  @IsOptional()
  @IsEnum(LoanStatus)
  status?: LoanStatus;
}
