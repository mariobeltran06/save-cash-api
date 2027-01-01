import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { CardPaymentMethod, CardPaymentType } from '../card-enums.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { CreditCardPayment } from '../credit-card-payment.entity.js';

export class CardPaymentResponseDto {
  @ApiProperty({
    description: 'Identificador único del pago',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      '`minimum` (pago mínimo), `statement` (de contado), `total` (toda la deuda) u `other` (otro monto)',
    enum: CardPaymentType,
    enumName: 'CardPaymentType',
    example: CardPaymentType.Statement,
  })
  type!: CardPaymentType;

  @ApiProperty({
    description:
      '`cash` (efectivo, débito o transferencia) o `cashback` de la misma tarjeta',
    enum: CardPaymentMethod,
    enumName: 'CardPaymentMethod',
    example: CardPaymentMethod.Cash,
  })
  paymentMethod!: CardPaymentMethod;

  @ApiProperty({
    description: 'Lo que se pagó, en dólares (USD), como texto con 2 decimales',
    example: '150.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Día del pago (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-20',
  })
  date!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Pago de contado',
  })
  description!: string | null;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount()
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/credit-cards/{id}/payments/{paymentId}/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-02-20T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(
    {
      id,
      type,
      paymentMethod,
      amount,
      date,
      description,
      savingsMovement,
      createdAt,
    }: CreditCardPayment,
    attachment?: Attachment,
  ): CardPaymentResponseDto {
    return {
      id,
      type,
      paymentMethod,
      amount,
      date,
      description,
      ...PayingAccountDto.from(savingsMovement),
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
