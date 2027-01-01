import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { TransactionType } from '../../transactions/transaction-type.js';
import { RecurringStatus } from '../recurring-enums.js';

export class ListRecurringTransactionsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo gastos (`expense`) o solo ingresos (`income`). Sin él llegan los dos',
    enum: TransactionType,
    enumName: 'TransactionType',
  })
  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @ApiPropertyOptional({
    description:
      'Solo los que siguen (`active`), los pausados (`paused`) o los que ya terminaron (`finished`). Sin él llegan todos',
    enum: RecurringStatus,
    enumName: 'RecurringStatus',
  })
  @IsOptional()
  @IsEnum(RecurringStatus)
  status?: RecurringStatus;
}
