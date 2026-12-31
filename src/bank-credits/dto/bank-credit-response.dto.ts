import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { fromCents } from '../../common/money.js';
import { LoanStatus } from '../../loans/loan-enums.js';
import { BankCredit } from '../bank-credit.entity.js';
import { ExtraPaymentEffect, TermUnit } from '../credit-enums.js';
import { balanceOn, planOf, remainingTable } from '../credit-ledger.js';

/** What bank credits and extra financings have in common. */
export abstract class CreditResponseDto {
  @ApiProperty({
    description: 'Identificador único del crédito',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description:
      'El monto de la deuda al inicio, en dólares (USD), como texto con 2 decimales',
    example: '5000.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'La tasa de interés anual, en porcentaje',
    example: '12.00',
  })
  interestRate!: string;

  @ApiProperty({
    description: 'La tasa de interés moratorio anual; `"0.00"` si no tiene',
    example: '5.00',
  })
  lateInterestRate!: string;

  @ApiProperty({
    description: 'El plazo, en meses o años según `termUnit`',
    type: 'integer',
    example: 36,
  })
  term!: number;

  @ApiProperty({
    description: 'Si `term` son meses (`months`) o años (`years`)',
    enum: TermUnit,
    enumName: 'TermUnit',
    example: TermUnit.Months,
  })
  termUnit!: TermUnit;

  @ApiProperty({
    description:
      'La cuota mensual completa, con el seguro: la que se envió o, si no se envió, la calculada. Con `lower_installment` baja después de cada pago a capital',
    example: '169.05',
  })
  installmentAmount!: string;

  @ApiProperty({
    description: 'Cuánto de cada cuota es seguro',
    example: '3.00',
  })
  insuranceAmount!: string;

  @ApiProperty({
    description:
      'El interés cobrado hasta hoy, pagado o no, en dólares (USD). El banco puede redondear distinto',
    example: '79.57',
  })
  interestAmount!: string;

  @ApiProperty({
    description: 'Todo lo que ya se pagó, con seguro y mora',
    example: '219.05',
  })
  paidAmount!: string;

  @ApiProperty({
    description: 'La parte de `paidAmount` que fue seguro',
    example: '3.00',
  })
  insurancePaid!: string;

  @ApiProperty({
    description: 'La parte de `paidAmount` que fue interés moratorio',
    example: '0.00',
  })
  lateInterestPaid!: string;

  @ApiProperty({
    description:
      'Lo que falta pagar hoy para cancelar el crédito: `remainingPrincipal` más `remainingInterest` y `remainingLateInterest`',
    example: '4863.52',
  })
  remainingAmount!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es capital',
    example: '4834.91',
  })
  remainingPrincipal!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es interés sin pagar',
    example: '28.61',
  })
  remainingInterest!: string;

  @ApiProperty({
    description:
      'La parte de `remainingAmount` que es interés moratorio, por el atraso hasta hoy',
    example: '0.00',
  })
  remainingLateInterest!: string;

  @ApiProperty({
    description: '`pending` si aún falta pagar, `paid` si ya no falta nada',
    enum: LoanStatus,
    enumName: 'LoanStatus',
    example: LoanStatus.Pending,
  })
  status!: LoanStatus;

  @ApiProperty({
    description: 'Día en que se entregó el dinero (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Día de la primera cuota (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-10',
  })
  firstPaymentDate!: string;

  @ApiProperty({
    description:
      'Día de la última cuota (`YYYY-MM-DD`). Con `shorter_term`, se adelanta con los pagos a capital. `null` si ya no se debe nada',
    type: String,
    format: 'date',
    nullable: true,
    example: '2028-12-10',
  })
  lastPaymentDate!: string | null;

  @ApiProperty({
    description:
      'Día de la primera cuota que aún no cubre lo pagado (`YYYY-MM-DD`). Si ya pasó, hay atraso. `null` si ya no se debe nada',
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-03-10',
  })
  nextPaymentDate!: string | null;

  @ApiProperty({
    description:
      'Lo que toca pagar: la próxima cuota o, si hay atraso, todas las vencidas hasta hoy con su interés moratorio. `null` si ya no se debe nada',
    type: String,
    nullable: true,
    example: '169.05',
  })
  nextPaymentAmount!: string | null;

  @ApiProperty({
    description: 'Cuántas cuotas vencidas hay hoy',
    type: 'integer',
    example: 0,
  })
  overdueInstallments!: number;

  @ApiProperty({
    description:
      'Los días del mes en que el banco acepta pagos solo a capital, además del día de la cuota',
    type: 'array',
    items: { type: 'integer' },
    example: [15, 30],
  })
  principalPaymentDays!: number[];

  @ApiProperty({
    description:
      'Qué pasa con un pago extra a capital: `shorter_term` acorta el plazo, `lower_installment` baja la cuota',
    enum: ExtraPaymentEffect,
    enumName: 'ExtraPaymentEffect',
    example: ExtraPaymentEffect.ShorterTerm,
  })
  extraPaymentEffect!: ExtraPaymentEffect;

  @ApiProperty({
    description:
      'Si el crédito cuenta en el balance del mes. Aunque sea `true`, deja de contar cuando su `status` es `paid`',
    example: true,
  })
  affectsBalance!: boolean;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Remodelación de la casa',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description:
      'Cuándo cambió por última vez, también por un pago, en UTC (ISO 8601)',
    example: '2026-02-10T14:30:00.000Z',
  })
  updatedAt!: Date;

  /** With the interest charged until `day`. */
  protected static fieldsOf(
    credit: BankCredit,
    day: string,
  ): Pick<CreditResponseDto, keyof CreditResponseDto> {
    const plan = planOf(credit, credit.prepayments);
    const owed = balanceOn(credit, credit, day, plan.table);
    const table = remainingTable(credit, credit, day, plan.table);
    const [next] = table;
    const due = table.filter(({ date }) => date <= day);
    const dueAmount = due.reduce((sum, { payment }) => sum + payment, 0n);
    return {
      id: credit.id,
      amount: credit.amount,
      interestRate: credit.interestRate,
      lateInterestRate: credit.lateInterestRate,
      term: credit.term,
      termUnit: credit.termUnit,
      installmentAmount: fromCents(plan.installment),
      insuranceAmount: credit.insuranceAmount,
      interestAmount: fromCents(owed.interest),
      paidAmount: credit.paidAmount,
      insurancePaid: credit.insurancePaid,
      lateInterestPaid: credit.lateInterestPaid,
      remainingAmount: fromCents(owed.remaining),
      remainingPrincipal: credit.remainingPrincipal,
      remainingInterest: fromCents(owed.unpaidInterest),
      remainingLateInterest: fromCents(owed.lateInterest),
      status: next ? LoanStatus.Pending : LoanStatus.Paid,
      date: credit.date,
      firstPaymentDate: credit.firstPaymentDate,
      lastPaymentDate: table.at(-1)?.date ?? null,
      nextPaymentDate: next?.date ?? null,
      nextPaymentAmount: next
        ? fromCents(due.length > 0 ? dueAmount : next.payment)
        : null,
      overdueInstallments: due.filter(({ date }) => date < day).length,
      principalPaymentDays: credit.principalPaymentDays,
      extraPaymentEffect: credit.extraPaymentEffect,
      affectsBalance: credit.affectsBalance,
      description: credit.description,
      createdAt: credit.createdAt,
      updatedAt: credit.updatedAt,
    };
  }
}

export class BankCreditResponseDto extends CreditResponseDto {
  @ApiProperty({
    description: 'El banco que dio el crédito',
    type: BankSummaryDto,
  })
  bank!: BankSummaryDto;

  /** With the interest charged until `day`. */
  static from(credit: BankCredit, day: string): BankCreditResponseDto {
    if (!credit.bank) throw new Error('The bank of the credit is missing');
    return {
      ...this.fieldsOf(credit, day),
      bank: { id: credit.bank.id, name: credit.bank.name },
    };
  }
}
