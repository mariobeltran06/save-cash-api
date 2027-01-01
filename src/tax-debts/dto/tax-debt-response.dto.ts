import { ApiProperty } from '@nestjs/swagger';
import { BankCredit } from '../../bank-credits/bank-credit.entity.js';
import { CreditResponseDto } from '../../bank-credits/dto/bank-credit-response.dto.js';
import { rateOn } from '../../bank-credits/credit-ledger.js';
import { fromCents } from '../../common/money.js';
import { TaxRatesDto } from './tax-rates.dto.js';
import { LoanStatus } from '../../loans/loan-enums.js';

export class TaxDebtResponseDto {
  @ApiProperty({
    description: 'Identificador único de la deuda',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description:
      'Lo que se debía al inicio, en dólares (USD), como texto con 2 decimales',
    example: '900.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Si está en una amnistía fiscal, y por eso sin intereses',
    example: false,
  })
  hasTaxAmnesty!: boolean;

  @ApiProperty({
    description:
      'La tasa anual de los primeros `overdueAfterDays` días de atraso, en porcentaje, desde el inicio de la deuda; `null` si hay amnistía fiscal',
    type: String,
    nullable: true,
    example: '7.90',
  })
  interestRate!: string | null;

  @ApiProperty({
    description:
      'La tasa anual después de `overdueAfterDays` días de atraso, desde el inicio de la deuda; `null` si hay amnistía fiscal',
    type: String,
    nullable: true,
    example: '11.90',
  })
  overdueInterestRate!: string | null;

  @ApiProperty({
    description:
      'Cuántos días de atraso se cobra la primera tasa antes de pasar a la segunda',
    type: 'integer',
    example: 60,
  })
  overdueAfterDays!: number;

  @ApiProperty({
    description:
      'Las tasas que se registraron después, por fecha. Con amnistía fiscal se conservan, pero no se aplican',
    type: [TaxRatesDto],
  })
  rateChanges!: TaxRatesDto[];

  @ApiProperty({
    description:
      'La tasa anual que se aplica hoy, según los días de atraso y las tasas registradas; `null` si hay amnistía fiscal',
    type: String,
    nullable: true,
    example: '7.90',
  })
  currentInterestRate!: string | null;

  @ApiProperty({
    description: 'En cuántas cuotas mensuales se paga; `1` si es de un solo',
    type: 'integer',
    example: 9,
  })
  installments!: number;

  @ApiProperty({
    description:
      'Cuánto es cada cuota: la que se envió o, si no se envió, la calculada',
    example: '104.35',
  })
  installmentAmount!: string;

  @ApiProperty({
    description: 'El interés cobrado hasta hoy, pagado o no, en dólares (USD)',
    example: '6.04',
  })
  interestAmount!: string;

  @ApiProperty({
    description: 'Todo lo que ya se pagó, con el interés',
    example: '104.35',
  })
  paidAmount!: string;

  @ApiProperty({
    description:
      'Lo que falta pagar hoy para cancelar la deuda: `remainingPrincipal` más `remainingInterest`',
    example: '801.69',
  })
  remainingAmount!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es la deuda sin intereses',
    example: '801.69',
  })
  remainingPrincipal!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que es interés sin pagar',
    example: '0.00',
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
    description:
      'Día en que venció el impuesto, desde el que corre el interés (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Día de la primera cuota o del pago único (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-10',
  })
  firstPaymentDate!: string;

  @ApiProperty({
    description:
      'Día de la última cuota (`YYYY-MM-DD`). `null` si ya no se debe nada',
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-10-10',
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
      'Lo que toca pagar: la próxima cuota o, si hay atraso, todas las vencidas hasta hoy. `null` si ya no se debe nada',
    type: String,
    nullable: true,
    example: '104.35',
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
      'Si sus pagos restan del balance del mes. Siguen contando cuando la deuda queda como `paid`',
    example: true,
  })
  affectsBalance!: boolean;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Renta 2024',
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
  static from(debt: BankCredit, day: string): TaxDebtResponseDto {
    const credit = CreditResponseDto.fieldsOf(debt, day);
    const hasTaxAmnesty = debt.hasTaxAmnesty === true;
    return {
      id: credit.id,
      amount: credit.amount,
      hasTaxAmnesty,
      interestRate: hasTaxAmnesty ? null : credit.interestRate,
      overdueInterestRate: debt.overdueInterestRate,
      overdueAfterDays: debt.overdueAfterDays,
      rateChanges: debt.rateChanges,
      currentInterestRate: hasTaxAmnesty ? null : fromCents(rateOn(debt, day)),
      installments: credit.term,
      installmentAmount: credit.installmentAmount,
      interestAmount: credit.interestAmount,
      paidAmount: credit.paidAmount,
      remainingAmount: credit.remainingAmount,
      remainingPrincipal: credit.remainingPrincipal,
      remainingInterest: credit.remainingInterest,
      status: credit.status,
      date: credit.date,
      firstPaymentDate: credit.firstPaymentDate,
      lastPaymentDate: credit.lastPaymentDate,
      nextPaymentDate: credit.nextPaymentDate,
      nextPaymentAmount: credit.nextPaymentAmount,
      overdueInstallments: credit.overdueInstallments,
      affectsBalance: credit.affectsBalance,
      description: credit.description,
      createdAt: credit.createdAt,
      updatedAt: credit.updatedAt,
    };
  }
}
