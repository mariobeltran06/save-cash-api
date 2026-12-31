import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  Matches,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { InterestPeriod, LoanDirection, LoanFrequency } from '../loan-enums.js';
import { LoanPersonDto } from './loan-person.dto.js';

/** From 0 to 100, with up to 2 decimals. */
const PERCENTAGE = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export class CreateLoanDto {
  @ApiProperty({
    description:
      '`borrowed` si te prestaron a ti (lo debes), `lent` si tú prestaste (te lo deben)',
    enum: LoanDirection,
    enumName: 'LoanDirection',
    example: LoanDirection.Borrowed,
  })
  @IsEnum(LoanDirection)
  direction!: LoanDirection;

  @ApiPropertyOptional({
    description:
      'La otra persona, si no tiene cuenta. Envía `person` o `email`, no los dos',
    type: LoanPersonDto,
  })
  @IsOptional()
  // A list would pass the next check.
  @IsObject()
  @ValidateNested()
  @Type(() => LoanPersonDto)
  person?: LoanPersonDto;

  @ApiPropertyOptional({
    description:
      'El correo exacto de la otra persona, si tiene cuenta. No se le avisa ni ve el préstamo. Se envía en lugar de `person`',
    format: 'email',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({
    description:
      'Lo que se prestó al inicio, en dólares (USD) y sin intereses. Va como texto: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales',
    example: '500.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'Porcentaje de interés, como texto (`"10"` es 10 %). Es mensual o anual según `interestPeriod`. Sin él, o con `null`, no hay interés',
    type: String,
    nullable: true,
    example: '10',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @Matches(PERCENTAGE, {
    message:
      'interestRate must be a string with a percentage from 0 to 100 with up to 2 decimals, such as "10.50"',
  })
  interestRate?: string | null;

  @ApiPropertyOptional({
    description:
      'Si `interestRate` es mensual (`monthly`) o anual (`yearly`). Es obligatorio cuando hay interés',
    enum: InterestPeriod,
    enumName: 'InterestPeriod',
    nullable: true,
    example: InterestPeriod.Monthly,
  })
  @IsOptional()
  @IsEnum(InterestPeriod)
  interestPeriod?: InterestPeriod | null;

  @ApiProperty({
    description:
      'Cuánto acordaron pagar en cada cuota, en dólares (USD), como texto',
    example: '50.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  installmentAmount!: string;

  @ApiProperty({
    description:
      'Cada cuánto se paga: `daily` (diario), `weekly` (semanal), `biweekly` (quincenal) o `monthly` (mensual)',
    enum: LoanFrequency,
    enumName: 'LoanFrequency',
    example: LoanFrequency.Monthly,
  })
  @IsEnum(LoanFrequency)
  frequency!: LoanFrequency;

  @ApiProperty({
    description:
      'Día en que se entregó el dinero, en el calendario del usuario (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiProperty({
    description:
      'Día de la primera cuota (`YYYY-MM-DD`), igual o posterior a `date`. Las siguientes se calculan con `frequency`',
    format: 'date',
    example: '2026-01-31',
  })
  @IsCalendarDate()
  firstPaymentDate!: string;

  @ApiPropertyOptional({
    description:
      'Si el préstamo cuenta en el balance del mes mientras no esté cancelado. Envía `false` si es de hace tiempo y ese dinero ya no lo tienes',
    default: true,
    example: true,
  })
  // Not optional with null: it's true or false.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  affectsBalance?: boolean;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Reparación del carro',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
