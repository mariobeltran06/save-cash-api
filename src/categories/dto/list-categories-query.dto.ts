import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { TransactionType } from '../../transactions/transaction-type.js';

export class ListCategoriesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las de gastos (`expense`) o solo las de ingresos (`income`). Sin él llegan las dos',
    enum: TransactionType,
    enumName: 'TransactionType',
  })
  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;
}
