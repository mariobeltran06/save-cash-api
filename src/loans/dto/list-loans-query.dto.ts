import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { LoanDirection, LoanStatus } from '../loan-enums.js';

export class ListLoansQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los que te hicieron (`borrowed`) o solo los que diste (`lent`). Sin él llegan los dos',
    enum: LoanDirection,
    enumName: 'LoanDirection',
  })
  @IsOptional()
  @IsEnum(LoanDirection)
  direction?: LoanDirection;

  @ApiPropertyOptional({
    description:
      'Solo los que aún se deben (`pending`) o solo los ya pagados (`paid`). Sin él llegan los dos',
    enum: LoanStatus,
    enumName: 'LoanStatus',
  })
  @IsOptional()
  @IsEnum(LoanStatus)
  status?: LoanStatus;
}
