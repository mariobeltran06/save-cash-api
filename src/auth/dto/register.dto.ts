import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';
import { LoginDto } from './login.dto.js';

export class RegisterDto extends LoginDto {
  @ApiProperty({ example: 'Ana Pérez', maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  @Matches(/^\P{Cc}*$/u, { message: 'name must not have control characters' })
  name!: string;

  @ApiProperty({
    example: 'una frase larga y facil',
    minLength: 10,
    maxLength: 128,
  })
  @Length(10, 128)
  declare password: string;
}
