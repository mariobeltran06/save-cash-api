import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { LoanMovementType } from '../loan-enums.js';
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
      '`addition` si te prestaron más dinero, `payment` si pagaste una parte',
    enum: LoanMovementType,
    enumName: 'LoanMovementType',
    example: LoanMovementType.Payment,
  })
  type!: LoanMovementType;

  @ApiProperty({
    description: 'Monto en dólares (USD), como texto con 2 decimales',
    example: '50.00',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Cuánto pagaste por encima de la cuota acordada en ese momento; `"0.00"` si no pagaste de más',
    example: '0.00',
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
      extraAmount,
      date,
      description,
      createdAt,
    }: LoanMovement,
    attachment?: Attachment,
  ): LoanMovementResponseDto {
    return {
      id,
      type,
      amount,
      extraAmount,
      date,
      description,
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
