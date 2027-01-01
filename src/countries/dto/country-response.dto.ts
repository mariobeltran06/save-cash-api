import { ApiProperty } from '@nestjs/swagger';
import { Country } from '../country.entity.js';

export class CountryResponseDto {
  @ApiProperty({
    description:
      'Código ISO 3166-1 de 2 letras, en mayúsculas. Se envía en `remittanceCountry`',
    example: 'US',
  })
  code!: string;

  @ApiProperty({
    description: 'Nombre en español, para mostrar',
    example: 'Estados Unidos',
  })
  name!: string;

  static from({ code, name }: Country): CountryResponseDto {
    return { code, name };
  }
}
