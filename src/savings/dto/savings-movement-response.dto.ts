import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { SavingsMovementType } from '../savings-enums.js';
import { SavingsMovement } from '../savings-movement.entity.js';

export class SavingsMovementResponseDto {
  @ApiProperty({
    description: 'Identificador único del movimiento',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      '`deposit` (depósito), `withdrawal` (retiro) o `interest` (intereses ganados)',
    enum: SavingsMovementType,
    enumName: 'SavingsMovementType',
    example: SavingsMovementType.Deposit,
  })
  type!: SavingsMovementType;

  @ApiProperty({
    description:
      'Monto en dólares (USD), siempre positivo, como texto con 2 decimales',
    example: '100.00',
  })
  amount!: string;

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
    example: 'Ahorro de enero',
  })
  description!: string | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/savings-accounts/{id}/movements/{movementId}/attachment`',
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
    { id, type, amount, date, description, createdAt }: SavingsMovement,
    attachment?: Attachment,
  ): SavingsMovementResponseDto {
    return {
      id,
      type,
      amount,
      date,
      description,
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
