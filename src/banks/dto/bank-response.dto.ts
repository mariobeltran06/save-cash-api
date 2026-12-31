import { ApiProperty, PickType } from '@nestjs/swagger';
import { Bank, BankType } from '../bank.entity.js';

export class BankResponseDto {
  @ApiProperty({
    description: 'Código del banco, que no cambia. Se envía en `bankId`',
    example: 'banco-agricola',
  })
  id!: string;

  @ApiProperty({
    description: 'Nombre para mostrar',
    example: 'Banco Agrícola',
  })
  name!: string;

  @ApiProperty({
    description:
      '`bank` (banco), `cooperative` (banco cooperativo), `savings_and_loan` (sociedad de ahorro y crédito) o `credit_union` (caja de crédito)',
    enum: BankType,
    enumName: 'BankType',
    example: BankType.Bank,
  })
  type!: BankType;

  static from({ id, name, type }: Bank): BankResponseDto {
    return { id, name, type };
  }
}

/** The bank inside of something else. */
export class BankSummaryDto extends PickType(BankResponseDto, ['id', 'name']) {}
