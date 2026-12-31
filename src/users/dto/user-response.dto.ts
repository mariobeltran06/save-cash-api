import { ApiProperty } from '@nestjs/swagger';
import { User } from '../user.entity.js';

export class UserResponseDto {
  @ApiProperty({
    description: 'Identificador único del usuario',
    format: 'uuid',
    example: '71415d74-8a90-4ac3-997a-56dc8d1488cf',
  })
  id!: string;

  @ApiProperty({ description: 'Nombre para mostrar', example: 'Ana Pérez' })
  name!: string;

  @ApiProperty({
    description: 'Correo con el que inicia sesión, siempre en minúsculas',
    format: 'email',
    example: 'ana@example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'Fecha de creación de la cuenta, en UTC (ISO 8601)',
    example: '2026-01-15T14:30:00.000Z',
  })
  createdAt!: Date;

  static from({ id, name, email, createdAt }: User): UserResponseDto {
    return { id, name, email, createdAt };
  }
}
