import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { LoanMovementType } from '../loan-enums.js';
import {
  PayingAccount,
  PayingAccountDto,
  PayingBankAccount,
} from '../../savings/dto/paid-from-savings.dto.js';
import { LoanMovement } from '../loan-movement.entity.js';

export class LoanMovementResponseDto {
  @ApiProperty({
    description: 'Identificador único del movimiento',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      '`addition` si se prestó más dinero, `payment` si se pagó una parte',
    enum: LoanMovementType,
    enumName: 'LoanMovementType',
    example: LoanMovementType.Payment,
  })
  type!: LoanMovementType;

  @ApiProperty({
    description: 'Monto en dólares (USD), como texto con 2 decimales',
    example: '70.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Cuánto del pago fue solo a capital',
    example: '20.00',
  })
  principalAmount!: string;

  @ApiProperty({
    description:
      'Cuánto se pagó por encima de la cuota acordada en ese momento; `"0.00"` si no se pagó de más',
    example: '20.00',
  })
  extraAmount!: string;

  @ApiProperty({
    description: 'Día del movimiento (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-31',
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
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/loans/{id}/movements/{movementId}/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-31T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(
    {
      id,
      type,
      amount,
      principalAmount,
      extraAmount,
      date,
      description,
      savingsMovement,
      createdAt,
    }: LoanMovement,
    attachment?: Attachment,
  ): LoanMovementResponseDto {
    return {
      id,
      type,
      amount,
      principalAmount,
      extraAmount,
      date,
      description,
      ...PayingAccountDto.from(savingsMovement),
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
