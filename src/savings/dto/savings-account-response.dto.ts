import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { fromCents, toCents } from '../../common/money.js';
import { InterestPeriod } from '../../loans/loan-enums.js';
import { estimateMonthlyInterest } from '../savings-interest.js';
import { SavingsAccount } from '../savings-account.entity.js';
import { SavingsAccountStatus } from '../savings-enums.js';
import type { SavingsSums } from '../savings.service.js';

export class SavingsAccountResponseDto {
  @ApiProperty({
    description: 'Identificador único de la cuenta',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'El banco donde está la cuenta',
    type: BankSummaryDto,
  })
  bank!: BankSummaryDto;

  @ApiProperty({
    description: 'El nombre que le puso el usuario',
    example: 'Ahorro para emergencias',
  })
  name!: string;

  @ApiProperty({
    description: 'Los últimos 4 dígitos; `null` si no se indicaron',
    type: String,
    nullable: true,
    example: '4321',
  })
  lastFourDigits!: string | null;

  @ApiProperty({
    description:
      'Lo que tienes hoy en la cuenta, en dólares (USD), como texto con 2 decimales. Los movimientos con fecha futura cuentan al llegar su día',
    example: '603.50',
  })
  balance!: string;

  @ApiProperty({
    description:
      'Los intereses que te ha pagado el banco hasta hoy, en dólares (USD). Ya están en `balance`',
    example: '3.50',
  })
  interestEarned!: string;

  @ApiProperty({
    description: 'Lo que ya tenías al llegar a `date`, en dólares (USD)',
    example: '500.00',
  })
  initialBalance!: string;

  @ApiProperty({
    description:
      'La tasa de interés que gana, como texto; `null` si no se indicó. Es mensual o anual según `interestPeriod`',
    type: String,
    nullable: true,
    example: '3.00',
  })
  interestRate!: string | null;

  @ApiProperty({
    description:
      '`monthly` si la tasa es mensual, `yearly` si es anual; `null` si no hay',
    enum: InterestPeriod,
    enumName: 'InterestPeriod',
    nullable: true,
    example: InterestPeriod.Yearly,
  })
  interestPeriod!: InterestPeriod | null;

  @ApiProperty({
    description:
      'Lo que ganaría en un mes con lo que tienes hoy y esa tasa, en dólares (USD); `null` si no hay tasa. Es una estimación y no está en `balance`',
    type: String,
    nullable: true,
    example: '1.51',
  })
  estimatedMonthlyInterest!: string | null;

  @ApiProperty({
    description: 'Tu meta para esta cuenta, en dólares (USD); `null` si no hay',
    type: String,
    nullable: true,
    example: '1000.00',
  })
  goalAmount!: string | null;

  @ApiProperty({
    description:
      'Lo que falta para la meta, en dólares (USD): `"0.00"` si ya llegaste, `null` si no hay meta',
    type: String,
    nullable: true,
    example: '396.50',
  })
  goalRemaining!: string | null;

  @ApiProperty({
    description: 'Desde qué día se lleva la cuenta (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-05',
  })
  date!: string;

  @ApiProperty({
    description: '`active` si la usas, `closed` si ya no',
    enum: SavingsAccountStatus,
    enumName: 'SavingsAccountStatus',
    example: SavingsAccountStatus.Active,
  })
  status!: SavingsAccountStatus;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Para tres meses de gastos',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  updatedAt!: Date;

  static from(
    account: SavingsAccount,
    { balance, interestEarned }: SavingsSums,
  ): SavingsAccountResponseDto {
    const missing =
      account.goalAmount === null
        ? null
        : toCents(account.goalAmount) - toCents(balance);
    return {
      id: account.id,
      bank: { id: account.bank.id, name: account.bank.name },
      name: account.name,
      lastFourDigits: account.lastFourDigits,
      balance,
      interestEarned,
      initialBalance: account.initialBalance,
      interestRate: account.interestRate,
      interestPeriod: account.interestPeriod,
      estimatedMonthlyInterest: estimateMonthlyInterest(account, balance),
      goalAmount: account.goalAmount,
      goalRemaining:
        missing === null ? null : fromCents(missing > 0n ? missing : 0n),
      date: account.date,
      status: account.status,
      description: account.description,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }
}
