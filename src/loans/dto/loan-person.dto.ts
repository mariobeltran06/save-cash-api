import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { IsLine } from '../../common/validation/is-line.decorator.js';

/** Someone without an account. */
export class LoanPersonDto {
  @ApiProperty({
    description: 'Su nombre. Se quitan los espacios alrededor',
    example: 'Rosa',
    minLength: 1,
    maxLength: 100,
  })
  @IsLine(100)
  firstName!: string;

  @ApiProperty({
    description: 'Su apellido. Se quitan los espacios alrededor',
    example: 'Pérez',
    minLength: 1,
    maxLength: 100,
  })
  @IsLine(100)
  lastName!: string;

  @ApiPropertyOptional({
    description: 'Su parentesco contigo, como texto libre. `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Tía',
    minLength: 1,
    maxLength: 50,
  })
  @IsOptional()
  @IsLine(50)
  relationship?: string | null;
}
