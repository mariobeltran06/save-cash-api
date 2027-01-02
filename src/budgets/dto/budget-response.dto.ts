import { ApiProperty } from '@nestjs/swagger';
import { CategorySummaryDto } from '../../categories/dto/category-response.dto.js';
import { type BudgetProgress, BudgetStatus } from '../budget-progress.js';

export class BudgetResponseDto implements BudgetProgress {
  @ApiProperty({
    description: 'La categoría de gastos que tiene el límite',
    type: CategorySummaryDto,
  })
  category!: CategorySummaryDto;

  @ApiProperty({
    description: 'El límite de ese mes, en dólares (USD)',
    example: '200.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Lo gastado en la categoría durante el mes, en dólares (USD)',
    example: '170.50',
  })
  spent!: string;

  @ApiProperty({
    description:
      'Cuánto te queda por gastar, en dólares (USD). Es negativo (`"-50.00"`) si te pasaste',
    example: '29.50',
  })
  remaining!: string;

  @ApiProperty({
    description:
      'Qué porcentaje del límite llevas gastado, sin decimales y sin redondear hacia arriba. Pasa de 100 si te excediste',
    type: 'integer',
    example: 85,
  })
  usedPercentage!: number;

  @ApiProperty({
    description:
      '`on_track` si llevas menos del 80 %, `near_limit` desde el 80 % hasta gastar justo el límite, y `exceeded` si te pasaste',
    enum: BudgetStatus,
    enumName: 'BudgetStatus',
    example: BudgetStatus.NearLimit,
  })
  status!: BudgetStatus;
}

export class BudgetsResponseDto {
  @ApiProperty({
    description: 'El mes que se muestra (`YYYY-MM`)',
    example: '2026-01',
  })
  month!: string;

  @ApiProperty({
    description: 'Suma de todos los límites del mes, en dólares (USD)',
    example: '500.00',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Lo gastado en el mes en las categorías con límite, en dólares (USD)',
    example: '320.75',
  })
  spent!: string;

  @ApiProperty({
    description:
      '`amount` menos `spent`, en dólares (USD). Es negativo si en total te pasaste',
    example: '179.25',
  })
  remaining!: string;

  @ApiProperty({
    description:
      'Lo gastado en el mes fuera de los presupuestos, en dólares (USD): en categorías sin límite y en gastos sin categoría. Junto con `spent` es el `expense` de `GET /api/v1/transactions/summary`',
    example: '45.00',
  })
  unbudgeted!: string;

  @ApiProperty({
    description:
      'Los presupuestos, del que lleva el mayor porcentaje gastado al menor',
    type: [BudgetResponseDto],
  })
  budgets!: BudgetResponseDto[];
}
