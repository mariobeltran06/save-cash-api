import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    description:
      'Correo de la cuenta. Se ignoran las mayúsculas y los espacios alrededor',
    format: 'email',
    example: 'ana@example.com',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  // No length rule: passwords set under older rules must keep working.
  @ApiProperty({
    description: 'Contraseña de la cuenta, tal como se registró',
    format: 'password',
    minLength: 1,
    example: 'una frase larga y facil',
  })
  @IsString()
  @IsNotEmpty()
  password!: string;
}
