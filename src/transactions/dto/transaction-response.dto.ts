import { ApiProperty } from '@nestjs/swagger';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { CategorySummaryDto } from '../../categories/dto/category-response.dto.js';
import { CreditCardSummaryDto } from '../../credit-cards/dto/credit-card-response.dto.js';
import { PaymentMethod } from '../payment-method.js';
import {
  RemittanceChannelResponse,
  RemittanceCountryResponse,
  RemittanceSenderResponse,
} from '../remittance.js';
import { TransactionType } from '../transaction-type.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { Transaction } from '../transaction.entity.js';

export class TransactionResponseDto {
  @ApiProperty({
    description: 'Identificador único del movimiento',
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

  @ApiProperty({
    description:
      'Monto en dólares (USD), como texto, siempre positivo y con 2 decimales. Si `paymentMethod` es `points` o `miles`, es solo informativo, y `null` si no se indicó',
    type: String,
    nullable: true,
    example: '25.50',
  })
  amount!: string | null;

  @ApiProperty({
    description: 'Día del movimiento (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-15',
  })
  date!: string;

  @ApiProperty({
    description: 'Su categoría; `null` si no tiene',
    type: CategorySummaryDto,
    nullable: true,
  })
  category!: CategorySummaryDto | null;

  @ApiProperty({
    description:
      'Cómo se pagó el gasto, o qué se recibió en el ingreso: `cash` (efectivo, débito o transferencia), `credit_card` (tarjeta de crédito), `cashback`, `points` (puntos) o `miles` (millas)',
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
    example: PaymentMethod.Cash,
  })
  paymentMethod!: PaymentMethod;

  @ApiProperty({
    description:
      'Cuántos puntos o millas se gastaron o se recibieron; `null` si `paymentMethod` no es `points` ni `miles`',
    type: String,
    nullable: true,
    example: null,
  })
  points!: string | null;

  @ApiProperty({
    description:
      'La tarjeta de crédito con la que se pagó, a la que se reembolsó o que acumula las recompensas; `null` si fue en efectivo o la tarjeta se eliminó',
    type: CreditCardSummaryDto,
    nullable: true,
  })
  creditCard!: CreditCardSummaryDto | null;

  @ApiProperty({
    description:
      'El empeño del que viene este ingreso, si no recuperaste el artículo; `null` en los demás. De ese ingreso solo se pueden cambiar la categoría y la descripción',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  pawnId!: string | null;

  @ApiProperty({
    description:
      'El gasto o ingreso fijo que lo registró; `null` si lo registraste tú o si ese fijo se eliminó',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  recurringTransactionId!: string | null;

  @ApiProperty({
    description:
      'Por qué un gasto o ingreso fijo no se movió en su cuenta, como `INSUFFICIENT_FUNDS` o `INSUFFICIENT_SAVINGS` (no alcanzaba), o `BANK_ACCOUNT_NOT_FOUND` o `SAVINGS_ACCOUNT_NOT_FOUND` (está cerrada). El movimiento sí cuenta, pero sin cuenta. Se quita al corregir de dónde salió el dinero: con otra cuenta, con una tarjeta, o con `"bankAccountId": null` si fue en efectivo. `null` si no hay nada que revisar',
    type: String,
    nullable: true,
    example: null,
  })
  accountIssue!: string | null;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Supermercado',
  })
  description!: string | null;

  @RemittanceSenderResponse()
  remittanceSender!: string | null;

  @RemittanceCountryResponse()
  remittanceCountry!: string | null;

  @RemittanceChannelResponse()
  remittanceChannel!: string | null;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount(
    'La cuenta corriente o simplificada de la que salió el gasto o a la que llegó el ingreso; `null` si no hay una',
  )
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/transactions/{id}/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-15T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-15T14:30:00.000Z',
  })
  updatedAt!: Date;

  static from({
    id,
    type,
    amount,
    date,
    category,
    paymentMethod,
    points,
    creditCard,
    pawnId,
    recurringTransactionId,
    accountIssue,
    description,
    remittanceSender,
    remittanceCountry,
    remittanceChannel,
    savingsMovement,
    attachment,
    createdAt,
    updatedAt,
  }: Transaction): TransactionResponseDto {
    return {
      id,
      type,
      amount,
      date,
      category: category && { id: category.id, name: category.name },
      paymentMethod,
      points,
      creditCard: creditCard && {
        id: creditCard.id,
        name: creditCard.name,
        lastFourDigits: creditCard.lastFourDigits,
      },
      pawnId,
      recurringTransactionId,
      accountIssue,
      description,
      remittanceSender,
      remittanceCountry,
      remittanceChannel,
      ...PayingAccountDto.from(savingsMovement),
      attachment: attachment && AttachmentResponseDto.from(attachment),
      createdAt,
      updatedAt,
    };
  }
}
