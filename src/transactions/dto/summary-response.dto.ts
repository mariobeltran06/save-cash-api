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
    description:
      'Suma de los gastos del mes, en dólares (USD), también los pagados con tarjeta de crédito',
    example: '320.75',
  })
  expense!: string;

  @ApiProperty({
    description:
      'Dinero que entró por préstamos y créditos bancarios en el mes, en dólares (USD): lo que te prestaron y lo que te pagaron de lo que prestaste. También lo recibido por artículos que siguen empeñados, y el saldo a favor de una tarjeta de crédito, pagado en meses anteriores, que se usó en gastos de este mes: ya se había restado',
    example: '500.00',
  })
  loansIn!: string;

  @ApiProperty({
    description:
      'Dinero que salió por préstamos y créditos bancarios en el mes, en dólares (USD): lo que prestaste y lo que pagaste de lo que debes, también por empeños y deudas con Hacienda. De los pagos a tarjetas de crédito solo cuenta lo que no cubre gastos registrados con ellas, porque esos ya están en `expense`',
    example: '50.00',
  })
  loansOut!: string;

  @ApiProperty({
    description:
      'Lo que ya tenías en las cuentas corrientes y simplificadas que empezaste a llevar en el mes, en dólares (USD): su `initialBalance`. No es un ingreso, pero suma al balance porque está disponible. No entran las que tienen `countsInitialBalance: false`',
    example: '0.00',
  })
  initialBalances!: string;

  @ApiProperty({
    description:
      'Lo que apartaste en tus cuentas de ahorro, depósitos a plazo e inversiones en el mes, en dólares (USD). No es un gasto, pero resta del balance porque ya no está disponible',
    example: '100.00',
  })
  savingsDeposits!: string;

  @ApiProperty({
    description:
      'Lo que sacaste de tus cuentas de ahorro, depósitos a plazo e inversiones en el mes, en dólares (USD). No es un ingreso, pero suma al balance porque vuelve a estar disponible. Incluye lo que pagaste directamente desde ellas, que resta en `expense` o en `loansOut`',
    example: '20.00',
  })
  savingsWithdrawals!: string;

  @ApiProperty({
    description:
      'Lo que queda al terminar el mes, en dólares (USD): `previousBalance` más `income`, `loansIn`, `initialBalances` y `savingsWithdrawals`, menos `expense`, `loansOut` y `savingsDeposits`. Incluye lo que tienes en cuentas corrientes y simplificadas, pero no lo ahorrado ni lo invertido. Es negativo (`"-50.00"`) si falta',
    example: '1399.25',
  })
  balance!: string;

  @ApiProperty({
    description:
      'Lo gastado en cada categoría, de mayor a menor. Solo trae las que tienen gastos en el mes, y las de todas las páginas juntas suman `expense`',
    type: [CategoryTotalDto],
  })
  expensesByCategory!: CategoryTotalDto[];
}
