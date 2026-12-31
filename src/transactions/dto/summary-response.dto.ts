import { ApiProperty } from '@nestjs/swagger';
import { CategorySummaryDto } from '../../categories/dto/category-response.dto.js';

export class CategoryTotalDto {
  @ApiProperty({
    description: 'La categoría; `null` agrupa los gastos que no tienen una',
    type: CategorySummaryDto,
    nullable: true,
  })
  category!: CategorySummaryDto | null;

  @ApiProperty({
    description: 'Lo gastado en ella durante el mes, en dólares (USD)',
    example: '320.75',
  })
  total!: string;
}

export class SummaryResponseDto {
  @ApiProperty({
    description: 'El mes del resumen (`YYYY-MM`)',
    example: '2026-01',
  })
  month!: string;

  @ApiProperty({
    description:
      'Lo que sobró de todos los meses anteriores, en dólares (USD). Es negativo si faltó',
    example: '150.00',
  })
  previousBalance!: string;

  @ApiProperty({
    description: 'Suma de los ingresos del mes, en dólares (USD)',
    example: '1200.00',
  })
  income!: string;

  @ApiProperty({
    description: 'Suma de los gastos del mes, en dólares (USD)',
    example: '320.75',
  })
  expense!: string;

  @ApiProperty({
    description:
      'Lo que queda al terminar el mes, en dólares (USD): `previousBalance` más `income` menos `expense`. Es negativo (`"-50.00"`) si falta',
    example: '1029.25',
  })
  balance!: string;

  @ApiProperty({
    description:
      'Lo gastado en cada categoría, de mayor a menor. Solo trae las que tienen gastos en el mes, y juntas suman `expense`',
    type: [CategoryTotalDto],
  })
  expensesByCategory!: CategoryTotalDto[];
}
