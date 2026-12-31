import { ApiProperty } from '@nestjs/swagger';
import { ATTACHMENT_TYPES } from '../attachment-name.js';
import { Attachment } from '../attachment.entity.js';

export class AttachmentResponseDto {
  @ApiProperty({
    description: 'Nombre del archivo',
    example: 'recibo-enero.pdf',
  })
  name!: string;

  @ApiProperty({
    description: 'Tipo real del archivo, según su contenido',
    enum: Object.keys(ATTACHMENT_TYPES),
    example: 'application/pdf',
  })
  contentType!: string;

  @ApiProperty({
    description: 'Tamaño en bytes',
    type: 'integer',
    example: 182044,
  })
  size!: number;

  @ApiProperty({
    description: 'Cuándo se adjuntó, en UTC (ISO 8601)',
    example: '2026-01-31T14:30:00.000Z',
  })
  createdAt!: Date;

  static from({
    name,
    contentType,
    size,
    createdAt,
  }: Attachment): AttachmentResponseDto {
    return { name, contentType, size, createdAt };
  }
}
