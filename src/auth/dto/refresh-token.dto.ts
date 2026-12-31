import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description: 'El último `refreshToken` que recibió este dispositivo',
    minLength: 1,
    example: '4yF6AtKCldd7bv…',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
