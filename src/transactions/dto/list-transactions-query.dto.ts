import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { TransactionType } from '../transaction-type.js';

export class ListTransactionsQueryDto extends PageQueryDto {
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
    description: 'Solo los de esa categoría: su `id`',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    description: 'Primer día que se incluye (`YYYY-MM-DD`)',
    format: 'date',
  })
  @IsOptional()
  @IsCalendarDate()
  from?: string;

  @ApiPropertyOptional({
    description: 'Último día que se incluye (`YYYY-MM-DD`)',
    format: 'date',
  })
  @IsOptional()
  @IsCalendarDate()
  to?: string;
}
