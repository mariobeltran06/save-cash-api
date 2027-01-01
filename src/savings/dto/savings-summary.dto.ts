import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';

export class BankSavingsDto {
  @ApiProperty({ description: 'El banco', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description:
      'Lo que tienes hoy entre todas tus cuentas de ese banco, en dólares (USD)',
    example: '603.50',
  })
  balance!: string;
}

export class SavingsSummaryDto {
  @ApiProperty({
    description: 'Lo que tienes ahorrado hoy en total, en dólares (USD)',
    example: '853.50',
  })
  total!: string;

  @ApiProperty({
    description:
      'Lo que tienes en cada banco, de mayor a menor. Los de todas las páginas juntos suman `total`',
    type: [BankSavingsDto],
  })
  banks!: BankSavingsDto[];
}
