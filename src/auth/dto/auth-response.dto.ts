import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

export class TokensResponseDto {
  @ApiProperty({
    description:
      'JWT que va en cada petición: `Authorization: Bearer <accessToken>`',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…',
  })
  accessToken!: string;

  @ApiProperty({
    type: 'integer',
    description: 'Segundos hasta que vence el accessToken',
    example: 900,
  })
  expiresIn!: number;

  @ApiProperty({
    description:
      'De un solo uso: se cambia por un par nuevo en `/auth/refresh`. Guárdalo en un lugar seguro',
    example: '4yF6AtKCldd7bv…',
  })
  refreshToken!: string;
}

export class AuthResponseDto extends TokensResponseDto {
  @ApiProperty({ description: 'La cuenta que inició sesión' })
  user!: UserResponseDto;
}
