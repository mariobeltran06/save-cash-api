import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';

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

/** One of the accounts, from today to the last month. */
export class ProjectedAccountDto {
  @ApiProperty({
    description: 'El `id` de la cuenta',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({ description: 'Su nombre', example: 'Ahorro para emergencias' })
  name!: string;

  @ApiProperty({ description: 'Su banco', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description: 'Lo que tiene hoy, en dólares (USD)',
    example: '1000.00',
  })
  currentBalance!: string;

  @ApiProperty({
    description:
      'Cuánto ahorras en ella al mes, en dólares (USD). Es negativo si sacas más de lo que apartas',
    example: '100.00',
  })
  monthlySaving!: string;

  @ApiProperty({
    description:
      'Lo que habrías apartado en ella hasta el final del último mes, menos lo que sacarías, en dólares (USD)',
    example: '1200.00',
  })
  saved!: string;

  @ApiProperty({
    description:
      'Los intereses que ganaría hasta el final del último mes, en dólares (USD)',
    example: '47.03',
  })
  interest!: string;

  @ApiProperty({
    description: 'Lo que tendría al terminar el último mes, en dólares (USD)',
    example: '2247.03',
  })
  finalBalance!: string;
}

/** One of the term deposits, from today to the last month. */
export class ProjectedDepositDto {
  @ApiProperty({
    description: 'El `id` del depósito a plazo',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({ description: 'Su banco', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description: 'Cuándo vence (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-07-04',
  })
  dueDate!: string;

  @ApiProperty({
    description:
      'Lo que tiene hoy, en dólares (USD). Si ya venció, incluye su interés',
    example: '1000.00',
  })
  currentAmount!: string;

  @ApiProperty({
    description:
      'El interés que sumaría hasta el final del último mes, en dólares (USD). Es `"0.00"` si vence después, si ya venció o si te lo pagan cada mes',
    example: '24.66',
  })
  interest!: string;

  @ApiProperty({
    description: 'Lo que tendría al terminar el último mes, en dólares (USD)',
    example: '1024.66',
  })
  finalAmount!: string;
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
    description:
      'El detalle de cada cuenta de ahorro activa, de la más antigua a la más nueva. Llegan todas en cada página',
    type: [ProjectedAccountDto],
  })
  accounts!: ProjectedAccountDto[];

  @ApiProperty({
    description:
      'El detalle de cada depósito a plazo sin retirar, del más antiguo al más nuevo. Llegan todos en cada página',
    type: [ProjectedDepositDto],
  })
  deposits!: ProjectedDepositDto[];

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [ProjectedSavingsDto],
  })
  months!: ProjectedSavingsDto[];
}
