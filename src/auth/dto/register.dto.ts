import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';
import { LoginDto } from './login.dto.js';

export class RegisterDto extends LoginDto {
  @ApiProperty({
    description:
      'Nombre para mostrar. Se quitan los espacios alrededor y no admite caracteres de control',
    example: 'Ana Pérez',
    minLength: 1,
    maxLength: 100,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  @Matches(/^\P{Cc}*$/u, { message: 'name must not have control characters' })
  name!: string;

  @ApiProperty({
    description: 'Contraseña nueva. Una frase larga es buena opción',
    format: 'password',
    example: 'una frase larga y facil',
    minLength: 10,
    maxLength: 128,
  })
  @Length(10, 128)
  declare password: string;
}
