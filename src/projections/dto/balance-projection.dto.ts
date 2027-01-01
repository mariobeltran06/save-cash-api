import { ApiProperty } from '@nestjs/swagger';

/** The same sums as the summary of a month, with what is expected. */
export class ProjectedMonthDto {
  @ApiProperty({ description: 'El mes (`YYYY-MM`)', example: '2026-02' })
  month!: string;

  @ApiProperty({
    description:
      'Lo que tendrías al empezar el mes, en dólares (USD): el `balance` del mes anterior',
    example: '500.00',
  })
  previousBalance!: string;

  @ApiProperty({
    description:
      'Ingresos del mes, en dólares (USD): los ya registrados, los fijos que faltan y `estimatedIncome`',
    example: '800.00',
  })
  income!: string;

  @ApiProperty({
    description:
      'Gastos del mes, en dólares (USD): los ya registrados, los fijos que faltan y `estimatedExpense`',
    example: '600.00',
  })
  expense!: string;

  @ApiProperty({
    description:
      'La parte de `income` que sale de tu promedio: lo que falta para llegar a `averageIncome`',
    example: '0.00',
  })
  estimatedIncome!: string;

  @ApiProperty({
    description:
      'La parte de `expense` que sale de tu promedio: lo que falta para llegar a `averageExpense`',
    example: '250.00',
  })
  estimatedExpense!: string;

  @ApiProperty({
    description:
      'Lo que entraría por préstamos, en dólares (USD): las cuotas de lo que prestaste, más lo ya registrado en el mes',
    example: '0.00',
  })
  loansIn!: string;

  @ApiProperty({
    description:
      'Lo que pagarías de tus deudas, en dólares (USD): cuotas de préstamos, créditos, extrafinanciamientos y Hacienda, empeños por recuperar y lo que ya debías en tus tarjetas al registrarlas, más lo ya registrado en el mes',
    example: '150.00',
  })
  loansOut!: string;

  @ApiProperty({
    description:
      'Saldos iniciales de cuentas ya registradas que empiezan en el mes, en dólares (USD)',
    example: '0.00',
  })
  initialBalances!: string;

  @ApiProperty({
    description:
      'Lo que ya registraste como apartado en el mes, en dólares (USD). No se suponen aportes nuevos',
    example: '0.00',
  })
  savingsDeposits!: string;

  @ApiProperty({
    description:
      'Lo que saldría de tus ahorros, en dólares (USD): lo ya registrado y los gastos fijos que se pagan con una cuenta de ahorro, mientras le alcance',
    example: '0.00',
  })
  savingsWithdrawals!: string;

  @ApiProperty({
    description:
      'Lo que tendrías disponible al terminar el mes, fuera de los ahorros, en dólares (USD). Es negativo si te faltaría dinero',
    example: '550.00',
  })
  balance!: string;
}

export class BalanceProjectionDto {
  @ApiProperty({
    description:
      'Tu balance de este mes con lo registrado hasta ahora, en dólares (USD): el mismo de `GET /transactions/summary`',
    example: '500.00',
  })
  currentBalance!: string;

  @ApiProperty({
    description:
      'Lo que tendrías al terminar el último mes, en dólares (USD), aunque no esté en esta página',
    example: '1100.00',
  })
  finalBalance!: string;

  @ApiProperty({
    description:
      'Cuántos meses completos se usaron para el promedio, de 0 a 3. Con 0 no hay historial y solo cuentan los fijos, las deudas y lo ya registrado',
    type: 'integer',
    example: 3,
  })
  averageMonths!: number;

  @ApiProperty({
    description:
      'Tu ingreso promedio al mes sin contar los fijos, en dólares (USD)',
    example: '0.00',
  })
  averageIncome!: string;

  @ApiProperty({
    description:
      'Tu gasto promedio al mes sin contar los fijos ni lo pagado con ahorros, en dólares (USD)',
    example: '250.00',
  })
  averageExpense!: string;

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [ProjectedMonthDto],
  })
  months!: ProjectedMonthDto[];
}
