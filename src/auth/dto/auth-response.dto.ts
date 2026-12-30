import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

export class TokensResponseDto {
  @ApiProperty({ description: 'JWT para el encabezado Authorization: Bearer' })
  accessToken!: string;

  @ApiProperty({
    description: 'Segundos hasta que vence el accessToken',
    example: 900,
  })
  expiresIn!: number;

  @ApiProperty({
    description: 'De un solo uso: se cambia por un par nuevo en /auth/refresh',
  })
  refreshToken!: string;
}

export class AuthResponseDto extends TokensResponseDto {
  @ApiProperty()
  user!: UserResponseDto;
}
