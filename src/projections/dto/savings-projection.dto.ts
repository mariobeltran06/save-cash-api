import { ApiProperty } from '@nestjs/swagger';

export class ProjectedSavingsDto {
  @ApiProperty({ description: 'El mes (`YYYY-MM`)', example: '2026-03' })
  month!: string;

  @ApiProperty({
    description:
      'Lo que tendrías en tus cuentas de ahorro al terminar el mes, en dólares (USD)',
    example: '1102.50',
  })
  savingsAccounts!: string;

  @ApiProperty({
    description:
      'Lo que tendrías en depósitos a plazo al terminar el mes, en dólares (USD). Su interés se suma en la fecha de vencimiento',
    example: '1000.00',
  })
  termDeposits!: string;

  @ApiProperty({
    description:
      'Lo que habrías apartado desde hoy hasta el final del mes, menos lo que sacarías, en dólares (USD). Es negativo si sacas más de lo que apartas',
    example: '100.00',
  })
  saved!: string;

  @ApiProperty({
    description:
      'Los intereses que ganarías desde hoy hasta el final del mes, en dólares (USD)',
    example: '2.50',
  })
  interest!: string;

  @ApiProperty({
    description:
      'Todo lo ahorrado al terminar el mes, en dólares (USD): `savingsAccounts` más `termDeposits`. También es `currentTotal` más `saved` e `interest`',
    example: '2102.50',
  })
  total!: string;
}

export class SavingsProjectionDto {
  @ApiProperty({
    description:
      'Lo que tienes ahorrado hoy, en dólares (USD), en cuentas de ahorro y depósitos a plazo. Un depósito vencido que no has retirado cuenta con su interés',
    example: '2000.00',
  })
  currentTotal!: string;

  @ApiProperty({
    description:
      'Lo que tendrías al terminar el último mes, en dólares (USD), aunque no esté en esta página',
    example: '3262.75',
  })
  finalTotal!: string;

  @ApiProperty({
    description:
      'Cuánto ahorras al mes entre todas tus cuentas, en dólares (USD): el promedio de depósitos menos retiros de los últimos 3 meses. Es negativo si sacas más de lo que apartas',
    example: '100.00',
  })
  monthlySaving!: string;

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [ProjectedSavingsDto],
  })
  months!: ProjectedSavingsDto[];
}
