import { ApiProperty } from '@nestjs/swagger';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { CategorySummaryDto } from '../../categories/dto/category-response.dto.js';
import { TransactionType } from '../transaction-type.js';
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
    description: 'Monto como texto, siempre positivo y con 2 decimales',
    example: '25.50',
  })
  amount!: string;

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
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Supermercado',
  })
  description!: string | null;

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
    description,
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
      description,
      attachment: attachment && AttachmentResponseDto.from(attachment),
      createdAt,
      updatedAt,
    };
  }
}
