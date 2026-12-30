import { ApiProperty } from '@nestjs/swagger';
import { User } from '../user.entity.js';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ana Pérez' })
  name!: string;

  @ApiProperty({ example: 'ana@example.com' })
  email!: string;

  @ApiProperty()
  createdAt!: Date;

  static from({ id, name, email, createdAt }: User): UserResponseDto {
    return { id, name, email, createdAt };
  }
}
