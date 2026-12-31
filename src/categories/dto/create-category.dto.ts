import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, Length, Matches } from 'class-validator';
import { TransactionType } from '../../transactions/transaction-type.js';

export class CreateCategoryDto {
  @ApiProperty({
    description:
      '`expense` si agrupa gastos, `income` si agrupa ingresos. No se puede cambiar después',
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.Expense,
  })
  @IsEnum(TransactionType)
  type!: TransactionType;

  @ApiProperty({
    description:
      'Nombre de la categoría. Se quitan los espacios alrededor y no admite saltos de línea. No se puede repetir en el mismo tipo, aunque cambien las mayúsculas',
    example: 'Mascotas',
    minLength: 1,
    maxLength: 50,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 50)
  @Matches(/^\P{Cc}*$/u, {
    message: 'name must not have control characters',
  })
  name!: string;
}
