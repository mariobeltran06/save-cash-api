import { ApiProperty, PickType } from '@nestjs/swagger';
import { TransactionType } from '../../transactions/transaction-type.js';
import { Category } from '../category.entity.js';

export class CategoryResponseDto {
  @ApiProperty({
    description: 'Identificador único de la categoría',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description: '`expense` si agrupa gastos, `income` si agrupa ingresos',
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.Expense,
  })
  type!: TransactionType;

  @ApiProperty({
    description: 'Nombre de la categoría',
    example: 'Alimentación',
  })
  name!: string;

  @ApiProperty({
    description: 'Cuándo se creó, en UTC (ISO 8601)',
    example: '2026-01-15T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-15T14:30:00.000Z',
  })
  updatedAt!: Date;

  static from({
    id,
    type,
    name,
    createdAt,
    updatedAt,
  }: Category): CategoryResponseDto {
    return { id, type, name, createdAt, updatedAt };
  }
}

/** The category inside a transaction, which already has the type. */
export class CategorySummaryDto extends PickType(CategoryResponseDto, [
  'id',
  'name',
]) {}
