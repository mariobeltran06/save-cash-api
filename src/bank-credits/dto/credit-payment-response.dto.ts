import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { BankCreditPayment } from '../bank-credit-payment.entity.js';

export class CreditPaymentResponseDto {
  @ApiProperty({
    description: 'Identificador único del pago',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      'Todo lo que se pagó, en dólares (USD), como texto con 2 decimales',
    example: '219.05',
  })
  amount!: string;

  @ApiProperty({
    description: 'Cuánto del pago se mandó solo a capital',
    example: '50.00',
  })
  principalAmount!: string;

  @ApiProperty({
    description: 'Cuánto del pago fue seguro',
    example: '3.00',
  })
  insuranceAmount!: string;

  @ApiProperty({
    description:
      'El interés moratorio que se indicó al registrar el pago; `null` si se usó el calculado',
    type: String,
    nullable: true,
    example: null,
  })
  lateInterestAmount!: string | null;

  @ApiProperty({
    description: 'Día del pago (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-10',
  })
  date!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Primera cuota',
  })
  description!: string | null;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount()
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga con `GET` en la ruta de este pago, más `/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-02-10T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(
    payment: BankCreditPayment,
    attachment?: Attachment,
  ): CreditPaymentResponseDto {
    return {
      id: payment.id,
      amount: payment.amount,
      principalAmount: payment.principalAmount,
      insuranceAmount: payment.insuranceAmount,
      lateInterestAmount: payment.lateInterestAmount,
      date: payment.date,
      description: payment.description,
      ...PayingAccountDto.from(payment.savingsMovement),
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt: payment.createdAt,
    };
  }
}
