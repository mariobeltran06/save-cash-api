import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { LoanMovementType } from '../loan-enums.js';

export class ListLoanMovementsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo el dinero prestado después (`addition`) o solo los pagos (`payment`). Sin él llegan los dos',
    enum: LoanMovementType,
    enumName: 'LoanMovementType',
  })
  @IsOptional()
  @IsEnum(LoanMovementType)
  type?: LoanMovementType;
}
