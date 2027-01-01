import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { PawnPayment } from '../pawn-payment.entity.js';

export class PawnPaymentResponseDto {
  @ApiProperty({
    description: 'Identificador único del pago',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description: 'Monto en dólares (USD), como texto con 2 decimales',
    example: '20.00',
  })
  amount!: string;

  @ApiProperty({
    description: '`true` si es el pago con el que se recuperó el artículo',
    example: false,
  })
  isRedemption!: boolean;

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
    example: 'Interés de enero',
  })
  description!: string | null;

  @PayingAccount()
  savingsAccount!: PayingAccountDto | null;

  @PayingBankAccount()
  bankAccount!: PayingAccountDto | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/pawns/{id}/payments/{paymentId}/attachment`',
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
    {
      id,
      amount,
      isRedemption,
      date,
      description,
      savingsMovement,
      createdAt,
    }: PawnPayment,
    attachment?: Attachment,
  ): PawnPaymentResponseDto {
    return {
      id,
      amount,
      isRedemption,
      date,
      description,
      ...PayingAccountDto.from(savingsMovement),
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
