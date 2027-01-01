import { ApiProperty } from '@nestjs/swagger';
import {
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { InvestmentMovementType } from '../investment-enums.js';
import type { LedgerStep } from '../investment-ledger.js';
import type { InvestmentMovement } from '../investment-movement.entity.js';

export class WithdrawalResultDto {
  @ApiProperty({
    description:
      'Todo lo que tenías en la inversión justo antes de retirar, en dólares (USD)',
    example: '1800.00',
  })
  totalValue!: string;

  @ApiProperty({
    description:
      'De lo que pusiste, lo que seguía invertido antes de este retiro, en dólares (USD)',
    example: '1500.00',
  })
  invested!: string;

  @ApiProperty({
    description:
      'La ganancia de toda la inversión en ese momento, en dólares (USD): `totalValue` menos `invested`. Es negativa (`"-50.00"`) si hubo pérdida',
    example: '300.00',
  })
  gain!: string;

  @ApiProperty({
    description:
      '`gain` como porcentaje de `invested` (`"20.00"` es 20 %). Es negativo si hubo pérdida, y `null` si ya no quedaba nada de lo invertido',
    type: String,
    nullable: true,
    example: '20.00',
  })
  gainPercentage!: string | null;

  @ApiProperty({
    description:
      'De lo que retiraste, la parte que es tu propio dinero, en dólares (USD)',
    example: '500.00',
  })
  withdrawnPrincipal!: string;

  @ApiProperty({
    description:
      'De lo que retiraste, la parte que es ganancia, en dólares (USD); negativa si hubo pérdida',
    example: '100.00',
  })
  withdrawnGain!: string;

  @ApiProperty({
    description:
      'Lo que quedó en la inversión después del retiro, en dólares (USD), con ganancias',
    example: '1200.00',
  })
  remainingValue!: string;
}

export class InvestmentMovementResponseDto {
  @ApiProperty({
    description: 'Identificador único del movimiento',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      '`contribution` si pusiste dinero, `withdrawal` si lo retiraste',
    enum: InvestmentMovementType,
    enumName: 'InvestmentMovementType',
    example: InvestmentMovementType.Withdrawal,
  })
  type!: InvestmentMovementType;

  @ApiProperty({
    description:
      '`true` si es lo que invertiste al empezar. Se corrige en `PATCH /api/v1/investments/{id}` y no se elimina por separado',
    example: false,
  })
  isOpening!: boolean;

  @ApiProperty({
    description:
      'Monto en dólares (USD), como texto con 2 decimales. Solo es `"0.00"` en una pérdida total',
    example: '600.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Día del movimiento (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-06-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Para el viaje',
  })
  description!: string | null;

  @ApiProperty({
    description:
      'De lo que has puesto, lo que quedó invertido después de este movimiento, en dólares (USD), sin ganancias',
    example: '1000.00',
  })
  investedAfter!: string;

  @ApiProperty({
    description:
      'La ganancia o la pérdida al retirar; `null` si pusiste dinero',
    type: WithdrawalResultDto,
    nullable: true,
  })
  result!: WithdrawalResultDto | null;

  @ApiProperty({
    description:
      'La cuenta de ahorro de la que salió el dinero, o a la que llegó en un retiro; `null` si no fue en una',
    type: PayingAccountDto,
    nullable: true,
  })
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount(
    'La cuenta corriente o simplificada de la que salió el dinero, o a la que llegó en un retiro; `null` si no fue en una',
  )
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-06-10T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(
    movement: InvestmentMovement,
    { investedAfter, result }: LedgerStep,
  ): InvestmentMovementResponseDto {
    return {
      id: movement.id,
      type: movement.type,
      isOpening: movement.isOpening,
      amount: movement.amount,
      date: movement.date,
      description: movement.description,
      investedAfter,
      result,
      ...PayingAccountDto.from(movement.savingsMovement),
      createdAt: movement.createdAt,
    };
  }
}
