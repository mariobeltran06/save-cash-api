import { ApiProperty } from '@nestjs/swagger';
import { CategorySummaryDto } from '../../categories/dto/category-response.dto.js';
import { CreditCardSummaryDto } from '../../credit-cards/dto/credit-card-response.dto.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import {
  RemittanceChannelResponse,
  RemittanceCountryResponse,
  RemittanceSenderResponse,
} from '../../transactions/remittance.js';
import { TransactionType } from '../../transactions/transaction-type.js';
import { RecurringFrequency, RecurringStatus } from '../recurring-enums.js';
import { RecurringTransaction } from '../recurring-transaction.entity.js';

export class RecurringTransactionResponseDto {
  @ApiProperty({
    description: 'Identificador único del gasto o ingreso fijo',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: '`expense` si es un gasto, `income` si es un ingreso',
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.Expense,
  })
  type!: TransactionType;

  @ApiProperty({ description: 'Cómo se llama', example: 'Alquiler' })
  name!: string;

  @ApiProperty({
    description:
      'Monto de cada vez en dólares (USD), como texto, siempre positivo y con 2 decimales',
    example: '350.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Su categoría; `null` si no tiene',
    type: CategorySummaryDto,
    nullable: true,
  })
  category!: CategorySummaryDto | null;

  @ApiProperty({
    description:
      'La tarjeta de crédito en la que se cobra; `null` si no es con tarjeta',
    type: CreditCardSummaryDto,
    nullable: true,
  })
  creditCard!: CreditCardSummaryDto | null;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount(
    'La cuenta corriente o simplificada de la que sale el gasto o a la que llega el ingreso; `null` si no hay una',
  )
  bankAccount!: PayingAccountDto | null;

  @RemittanceSenderResponse()
  remittanceSender!: string | null;

  @RemittanceCountryResponse()
  remittanceCountry!: string | null;

  @RemittanceChannelResponse()
  remittanceChannel!: string | null;

  @ApiProperty({
    description:
      'Cada cuánto se repite: `daily`, `weekly`, `biweekly` (quincenal), `monthly` o `yearly`',
    enum: RecurringFrequency,
    enumName: 'RecurringFrequency',
    example: RecurringFrequency.Monthly,
  })
  frequency!: RecurringFrequency;

  @ApiProperty({
    description: 'Primera fecha (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-05',
  })
  startDate!: string;

  @ApiProperty({
    description: 'Última fecha posible, incluida; `null` si no termina',
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  endDate!: string | null;

  @ApiProperty({
    description:
      '`active` si tiene una próxima fecha, `paused` si lo pausaste o `finished` si ya no le quedan fechas',
    enum: RecurringStatus,
    enumName: 'RecurringStatus',
    example: RecurringStatus.Active,
  })
  status!: RecurringStatus;

  @ApiProperty({
    description:
      'La próxima fecha en que se va a registrar; `null` si está pausado o ya terminó',
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-02-05',
  })
  nextDate!: string | null;

  @ApiProperty({
    description: 'Cuándo se creó, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo lo modificaste por última vez, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  updatedAt!: Date;

  static from(plan: RecurringTransaction): RecurringTransactionResponseDto {
    const { category, creditCard, account } = plan;
    return {
      id: plan.id,
      type: plan.type,
      name: plan.name,
      amount: plan.amount,
      category: category && { id: category.id, name: category.name },
      creditCard: creditCard && {
        id: creditCard.id,
        name: creditCard.name,
        lastFourDigits: creditCard.lastFourDigits,
      },
      ...PayingAccountDto.from(account && { account }),
      remittanceSender: plan.remittanceSender,
      remittanceCountry: plan.remittanceCountry,
      remittanceChannel: plan.remittanceChannel,
      frequency: plan.frequency,
      startDate: plan.startDate,
      endDate: plan.endDate,
      status: statusOf(plan),
      nextDate: plan.nextDate,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }
}

function statusOf({
  isPaused,
  nextDate,
}: RecurringTransaction): RecurringStatus {
  if (isPaused) return RecurringStatus.Paused;
  return nextDate === null ? RecurringStatus.Finished : RecurringStatus.Active;
}
