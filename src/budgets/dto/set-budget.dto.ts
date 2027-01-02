import { ApiProperty } from '@nestjs/swagger';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';

export class SetBudgetDto {
  @ApiProperty({
    description:
      'Cuánto quieres gastar como máximo cada mes en la categoría, en dólares (USD), como texto y mayor que cero',
    example: '200.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;
}
