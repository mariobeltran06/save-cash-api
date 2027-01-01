import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { PaymentMethod } from '../payment-method.js';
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
    description:
      'Solo los de una forma de pago: `cash`, `credit_card`, `cashback`, `points` o `miles`. Sin él llegan todos',
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
  })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({
    description: 'Solo los de esa tarjeta de crédito: su `id`',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  creditCardId?: string;

  @ApiPropertyOptional({
    description: 'Solo los que registró ese gasto o ingreso fijo: su `id`',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  recurringTransactionId?: string;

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
