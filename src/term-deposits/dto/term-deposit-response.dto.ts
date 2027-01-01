import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { InterestPeriod } from '../../loans/loan-enums.js';
import { estimateMonthlyInterest } from '../../savings/savings-interest.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import {
  DepositTermUnit,
  InterestPayment,
  TermDepositStatus,
} from '../deposit-enums.js';
import {
  daysBetween,
  estimateInterest,
  maturityAmount,
  statusOn,
} from '../deposit-terms.js';
import type { TermDeposit } from '../term-deposit.entity.js';

export class TermDepositResponseDto {
  @ApiProperty({
    description: 'Identificador único del depósito',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'El banco donde está el depósito',
    type: BankSummaryDto,
  })
  bank!: BankSummaryDto;

  @ApiProperty({
    description:
      'Lo que depositaste, en dólares (USD), como texto con 2 decimales',
    example: '1000.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'La tasa de interés anual, como texto',
    example: '5.00',
  })
  interestRate!: string;

  @ApiProperty({
    description:
      '`at_maturity` si el banco paga los intereses al vencimiento, `monthly` si los paga cada mes',
    enum: InterestPayment,
    enumName: 'InterestPayment',
    example: InterestPayment.AtMaturity,
  })
  interestPayment!: InterestPayment;

  @ApiProperty({
    description: 'El plazo, en la unidad de `termUnit`',
    type: 'integer',
    example: 180,
  })
  term!: number;

  @ApiProperty({
    description: 'Si el plazo son días, meses o años',
    enum: DepositTermUnit,
    enumName: 'DepositTermUnit',
    example: DepositTermUnit.Days,
  })
  termUnit!: DepositTermUnit;

  @ApiProperty({
    description: 'Día en que se abrió (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Día en que vence (`YYYY-MM-DD`): `date` más el plazo',
    format: 'date',
    example: '2026-07-09',
  })
  dueDate!: string;

  @ApiProperty({
    description:
      'Cuántos días faltan para que venza, `0` si ya venció; `null` si ya lo retiraste',
    type: 'integer',
    nullable: true,
    example: 90,
  })
  daysLeft!: number | null;

  @ApiProperty({
    description:
      '`active` si sigue en plazo, `matured` si ya venció y no lo has retirado, `withdrawn` si ya lo retiraste',
    enum: TermDepositStatus,
    enumName: 'TermDepositStatus',
    example: TermDepositStatus.Active,
  })
  status!: TermDepositStatus;

  @ApiProperty({
    description:
      'Lo que ganaría en todo el plazo, en dólares (USD). Es una estimación, sin impuestos ni comisiones',
    example: '24.66',
  })
  estimatedInterest!: string;

  @ApiProperty({
    description:
      'Lo que pagaría el banco cada mes, en dólares (USD), si los intereses son mensuales; `null` si los paga al vencimiento. Es una estimación',
    type: String,
    nullable: true,
    example: null,
  })
  estimatedMonthlyInterest!: string | null;

  @ApiProperty({
    description:
      'Lo que recibirías al vencimiento, en dólares (USD): lo depositado más `estimatedInterest`, o solo lo depositado si los intereses se pagan cada mes',
    example: '1024.66',
  })
  maturityAmount!: string;

  @ApiProperty({
    description:
      'Día en que lo retiraste (`YYYY-MM-DD`); `null` si sigue en el banco',
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  withdrawnDate!: string | null;

  @ApiProperty({
    description:
      'Lo que te entregó el banco al retirarlo, en dólares (USD); `null` si sigue en el banco',
    type: String,
    nullable: true,
    example: null,
  })
  withdrawnAmount!: string | null;

  @ApiProperty({
    description:
      '`true` si ya lo tenías antes de llevar tus cuentas aquí, y por eso abrirlo no restó del balance',
    example: false,
  })
  isPreexisting!: boolean;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount()
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'La cuenta de ahorro a la que llegó el dinero al retirarlo; `null` si no llegó a una',
    type: PayingAccountDto,
    nullable: true,
  })
  payoutAccount!: PayingAccountDto | null;

  @PayingBankAccount(
    'La cuenta corriente o simplificada a la que llegó el dinero al retirarlo; `null` si no llegó a una',
  )
  payoutBankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'El `id` del depósito que este renovó; `null` si no viene de una renovación',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  renewedFromId!: string | null;

  @ApiProperty({
    description:
      'El `id` del depósito con el que se renovó este; `null` si no se ha renovado',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  renewedToId!: string | null;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Para la prima de la casa',
  })
  description!: string | null;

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

  static from(deposit: TermDeposit, today: string): TermDepositResponseDto {
    const status = statusOn(deposit, today);
    const payout = PayingAccountDto.from(deposit.payoutMovement);
    return {
      id: deposit.id,
      bank: { id: deposit.bank.id, name: deposit.bank.name },
      amount: deposit.amount,
      interestRate: deposit.interestRate,
      interestPayment: deposit.interestPayment,
      term: deposit.term,
      termUnit: deposit.termUnit,
      date: deposit.date,
      dueDate: deposit.dueDate,
      daysLeft:
        status === TermDepositStatus.Withdrawn
          ? null
          : Math.max(0, daysBetween(today, deposit.dueDate)),
      status,
      estimatedInterest: estimateInterest(deposit),
      estimatedMonthlyInterest:
        deposit.interestPayment === InterestPayment.Monthly
          ? estimateMonthlyInterest(
              {
                interestRate: deposit.interestRate,
                interestPeriod: InterestPeriod.Yearly,
              },
              deposit.amount,
            )
          : null,
      maturityAmount: maturityAmount(deposit),
      withdrawnDate: deposit.withdrawnOn,
      withdrawnAmount: deposit.withdrawnAmount,
      isPreexisting: deposit.isPreexisting,
      ...PayingAccountDto.from(deposit.savingsMovement),
      payoutAccount: payout.savingsAccount,
      payoutBankAccount: payout.bankAccount,
      renewedFromId: deposit.renewedFromId,
      renewedToId: deposit.renewal?.id ?? null,
      description: deposit.description,
      createdAt: deposit.createdAt,
      updatedAt: deposit.updatedAt,
    };
  }
}
