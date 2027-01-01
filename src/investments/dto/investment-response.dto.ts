import { ApiProperty } from '@nestjs/swagger';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { InvestmentStatus } from '../investment-enums.js';
import { replay } from '../investment-ledger.js';
import type { InvestmentMovement } from '../investment-movement.entity.js';
import type { Investment } from '../investment.entity.js';

export class InvestmentResponseDto {
  @ApiProperty({
    description: 'Identificador único de la inversión',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'Cómo se llama',
    example: 'Fondo de inversión',
  })
  name!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Para el retiro, a largo plazo',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Día en que empezó (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description:
      '`active` si sigue abierta, `closed` si ya retiraste todo o lo perdiste',
    enum: InvestmentStatus,
    enumName: 'InvestmentStatus',
    example: InvestmentStatus.Active,
  })
  status!: InvestmentStatus;

  @ApiProperty({
    description:
      'Día en que retiraste todo (`YYYY-MM-DD`); `null` si sigue abierta',
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  closedDate!: string | null;

  @ApiProperty({
    description: 'Lo que invertiste al empezar, en dólares (USD)',
    example: '1000.00',
  })
  initialAmount!: string;

  @ApiProperty({
    description:
      'Todo lo que has puesto, en dólares (USD): `initialAmount` más lo que agregaste',
    example: '1500.00',
  })
  contributed!: string;

  @ApiProperty({
    description:
      'De lo que has puesto, lo que sigue invertido, en dólares (USD), sin ganancias. Cada retiro se lleva su parte proporcional',
    example: '1000.00',
  })
  invested!: string;

  @ApiProperty({
    description: 'Todo lo que has retirado, en dólares (USD), con ganancias',
    example: '600.00',
  })
  withdrawn!: string;

  @ApiProperty({
    description:
      'Lo que has ganado en los retiros que ya hiciste, en dólares (USD). Es negativo (`"-50.00"`) si perdiste, y `null` si no has retirado nada: hasta entonces no se sabe cuánto vale',
    type: String,
    nullable: true,
    example: '100.00',
  })
  realizedGain!: string | null;

  @ApiProperty({
    description:
      '`realizedGain` como porcentaje de la parte de lo invertido que salió en esos retiros (`"20.00"` es 20 %); `null` si no has retirado nada',
    type: String,
    nullable: true,
    example: '20.00',
  })
  realizedGainPercentage!: string | null;

  @ApiProperty({
    description:
      '`true` si ya la tenías antes de llevar tus cuentas aquí, y por eso `initialAmount` no restó del balance',
    example: false,
  })
  isPreexisting!: boolean;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount()
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  updatedAt!: Date;

  /** `movements` are all of its own, in the order of the ledger. */
  static from(
    investment: Investment,
    movements: InvestmentMovement[],
  ): InvestmentResponseDto {
    const { closedOn, ...totals } = replay(movements);
    const opening = movements.find(({ isOpening }) => isOpening);
    return {
      id: investment.id,
      name: investment.name,
      description: investment.description,
      date: investment.date,
      status:
        closedOn === null ? InvestmentStatus.Active : InvestmentStatus.Closed,
      closedDate: closedOn,
      initialAmount: opening?.amount ?? '0.00',
      contributed: totals.contributed,
      invested: totals.invested,
      withdrawn: totals.withdrawn,
      realizedGain: totals.realizedGain,
      realizedGainPercentage: totals.realizedGainPercentage,
      isPreexisting: investment.isPreexisting,
      ...PayingAccountDto.from(opening?.savingsMovement),
      createdAt: investment.createdAt,
      updatedAt: investment.updatedAt,
    };
  }
}
