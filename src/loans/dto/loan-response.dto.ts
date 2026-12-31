import { ApiProperty } from '@nestjs/swagger';
import { fromCents, toCents } from '../../common/money.js';
import {
  InterestPeriod,
  LoanDirection,
  LoanFrequency,
  LoanStatus,
} from '../loan-enums.js';
import { balanceOn } from '../loan-ledger.js';
import { installmentDate } from '../loan-schedule.js';
import { Loan } from '../loan.entity.js';

export class LoanPersonResponseDto {
  @ApiProperty({ description: 'Su nombre', example: 'Rosa' })
  firstName!: string;

  @ApiProperty({ description: 'Su apellido', example: 'Pérez' })
  lastName!: string;

  @ApiProperty({
    description: 'Su parentesco; `null` si no se indicó',
    type: String,
    nullable: true,
    example: 'Tía',
  })
  relationship!: string | null;
}

export class LoanResponseDto {
  @ApiProperty({
    description: 'Identificador único del préstamo',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description:
      '`borrowed` si te prestaron a ti (lo debes), `lent` si tú prestaste (te lo deben)',
    enum: LoanDirection,
    enumName: 'LoanDirection',
    example: LoanDirection.Borrowed,
  })
  direction!: LoanDirection;

  @ApiProperty({
    description:
      'La otra persona, si se registró por nombre; `null` si fue por correo',
    type: LoanPersonResponseDto,
    nullable: true,
  })
  person!: LoanPersonResponseDto | null;

  @ApiProperty({
    description:
      'El correo de la otra persona, si tiene cuenta; `null` si se registró por nombre',
    type: String,
    format: 'email',
    nullable: true,
    example: null,
  })
  email!: string | null;

  @ApiProperty({
    description:
      'Lo que se prestó al inicio, en dólares (USD), como texto con 2 decimales',
    example: '500.00',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Lo que se prestó después: la suma de los movimientos `addition`',
    example: '100.00',
  })
  addedAmount!: string;

  @ApiProperty({
    description: 'Porcentaje de interés; `"0.00"` si no tiene',
    example: '10.00',
  })
  interestRate!: string;

  @ApiProperty({
    description:
      'Si `interestRate` es mensual (`monthly`) o anual (`yearly`); `null` si no se indicó',
    enum: InterestPeriod,
    enumName: 'InterestPeriod',
    nullable: true,
    example: InterestPeriod.Monthly,
  })
  interestPeriod!: InterestPeriod | null;

  @ApiProperty({
    description: 'El interés cobrado hasta hoy, en dólares (USD)',
    example: '60.00',
  })
  interestAmount!: string;

  @ApiProperty({
    description:
      'La deuda completa hasta hoy: `amount` más `addedAmount` más `interestAmount`',
    example: '660.00',
  })
  totalAmount!: string;

  @ApiProperty({
    description: 'Lo que ya se pagó: la suma de los movimientos `payment`',
    example: '50.00',
  })
  paidAmount!: string;

  @ApiProperty({
    description: 'Lo que falta pagar hoy: `totalAmount` menos `paidAmount`',
    example: '610.00',
  })
  remainingAmount!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es capital',
    example: '600.00',
  })
  remainingPrincipal!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es interés sin pagar',
    example: '10.00',
  })
  remainingInterest!: string;

  @ApiProperty({
    description: '`pending` si aún falta pagar, `paid` si ya no falta nada',
    enum: LoanStatus,
    enumName: 'LoanStatus',
    example: LoanStatus.Pending,
  })
  status!: LoanStatus;

  @ApiProperty({
    description: 'Cuánto se paga en cada cuota, en dólares (USD)',
    example: '50.00',
  })
  installmentAmount!: string;

  @ApiProperty({
    description:
      'Cada cuánto se paga: `daily` (diario), `weekly` (semanal), `biweekly` (quincenal) o `monthly` (mensual)',
    enum: LoanFrequency,
    enumName: 'LoanFrequency',
    example: LoanFrequency.Monthly,
  })
  frequency!: LoanFrequency;

  @ApiProperty({
    description: 'Día en que se entregó el dinero (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Día de la primera cuota (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-31',
  })
  firstPaymentDate!: string;

  @ApiProperty({
    description:
      'Día de la primera cuota que aún no cubre lo pagado (`YYYY-MM-DD`). Los pagos solo a capital no cuentan. Si ya pasó, hay atraso. `null` si ya no se debe nada',
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-02-28',
  })
  nextPaymentDate!: string | null;

  @ApiProperty({
    description:
      'Si el préstamo cuenta en el balance del mes. Aunque sea `true`, deja de contar cuando su `status` es `paid`',
    example: true,
  })
  affectsBalance!: boolean;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Reparación del carro',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description:
      'Cuándo cambió por última vez, también por un movimiento, en UTC (ISO 8601)',
    example: '2026-01-31T14:30:00.000Z',
  })
  updatedAt!: Date;

  /** With the interest charged until `day`. */
  static from(loan: Loan, day: string): LoanResponseDto {
    const { interest, total, remaining } = balanceOn(loan, day);
    const isPaid = remaining === 0n;
    const installmentsPaid =
      (toCents(loan.paidAmount) - toCents(loan.prepaidPrincipal)) /
      toCents(loan.installmentAmount);
    return {
      id: loan.id,
      direction: loan.direction,
      person:
        loan.firstName !== null && loan.lastName !== null
          ? {
              firstName: loan.firstName,
              lastName: loan.lastName,
              relationship: loan.relationship,
            }
          : null,
      email: loan.email,
      amount: loan.amount,
      addedAmount: loan.addedAmount,
      interestRate: loan.interestRate,
      interestPeriod: loan.interestPeriod,
      interestAmount: fromCents(interest),
      totalAmount: fromCents(total),
      paidAmount: loan.paidAmount,
      remainingAmount: fromCents(remaining),
      remainingPrincipal: loan.remainingPrincipal,
      remainingInterest: fromCents(
        remaining - toCents(loan.remainingPrincipal),
      ),
      status: isPaid ? LoanStatus.Paid : LoanStatus.Pending,
      installmentAmount: loan.installmentAmount,
      frequency: loan.frequency,
      date: loan.date,
      firstPaymentDate: loan.firstPaymentDate,
      nextPaymentDate: isPaid
        ? null
        : installmentDate(
            loan.firstPaymentDate,
            loan.frequency,
            Number(installmentsPaid),
          ),
      affectsBalance: loan.affectsBalance,
      description: loan.description,
      createdAt: loan.createdAt,
      updatedAt: loan.updatedAt,
    };
  }
}
