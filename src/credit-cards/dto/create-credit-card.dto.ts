import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AMOUNT,
  AMOUNT_OR_ZERO,
  IsAmount,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import {
  IsPercentage,
  PERCENTAGE,
} from '../../common/validation/is-percentage.decorator.js';
import { CardStatus, InsuranceFrequency } from '../card-enums.js';

const LAST_FOUR = /^\d{4}$/;

export class CreateCreditCardDto {
  @ApiProperty({
    description: 'El `id` del banco que la emite, de `GET /api/v1/banks`',
    example: 'banco-agricola',
  })
  @IsString()
  bankId!: string;

  @ApiProperty({
    description:
      'Un nombre para reconocerla. Se quitan los espacios alrededor. No escribas aquí el número completo ni el CVV',
    example: 'Visa Oro',
    minLength: 1,
    maxLength: 50,
  })
  @IsLine(50)
  name!: string;

  @ApiPropertyOptional({
    description:
      'Solo los últimos 4 dígitos, como texto. El número completo, el vencimiento y el CVV no se envían ni se guardan nunca',
    type: String,
    nullable: true,
    example: '4321',
    pattern: LAST_FOUR.source,
  })
  @IsOptional()
  @Matches(LAST_FOUR, {
    message: '$property must be a string with 4 digits, such as "4321"',
  })
  lastFourDigits?: string | null;

  @ApiProperty({
    description:
      'El límite de crédito, en dólares (USD), como texto y mayor que cero',
    example: '1500.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  creditLimit!: string;

  @ApiProperty({
    description:
      'La tasa de interés nominal **anual** del contrato, como texto (`"36"` es 36 %)',
    example: '36.00',
    pattern: PERCENTAGE.source,
  })
  @IsPercentage()
  interestRate!: string;

  @ApiPropertyOptional({
    description:
      'La tasa de interés moratorio **anual**, como texto. `null` si no la sabes o no tiene',
    type: String,
    nullable: true,
    example: '5.00',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  lateInterestRate?: string | null;

  @ApiPropertyOptional({
    description:
      'Lo que cobra el banco por sobregiro, como porcentaje de lo que te pasaste del límite. Envía este o `overdraftAmount`, no los dos',
    type: String,
    nullable: true,
    example: '5.00',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  overdraftRate?: string | null;

  @ApiPropertyOptional({
    description:
      'Lo que cobra el banco por sobregiro, como monto fijo en dólares (USD). Envía este o `overdraftRate`, no los dos',
    type: String,
    nullable: true,
    example: null,
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  overdraftAmount?: string | null;

  @ApiPropertyOptional({
    description:
      'Cada cuánto se cobra el seguro: `monthly` (mensual), `yearly` (anual) o `none` si no tiene',
    enum: InsuranceFrequency,
    enumName: 'InsuranceFrequency',
    default: InsuranceFrequency.None,
    example: InsuranceFrequency.Monthly,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(InsuranceFrequency)
  insuranceFrequency?: InsuranceFrequency;

  @ApiPropertyOptional({
    description:
      'Cuánto es cada cobro del seguro, como texto. Es obligatorio si `insuranceFrequency` no es `none`',
    type: String,
    nullable: true,
    example: '3.50',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  insuranceAmount?: string | null;

  @ApiPropertyOptional({
    description:
      'Qué porcentaje del estado de cuenta es el pago mínimo, como texto. Con él se calcula `remainingMinimum`',
    type: String,
    nullable: true,
    example: '5.00',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  minimumPaymentRate?: string | null;

  @ApiProperty({
    description:
      'El día del mes de la fecha de corte. Lo comprado ese día todavía entra en ese estado de cuenta. En un mes sin ese día vale el último',
    type: 'integer',
    minimum: 1,
    maximum: 31,
    example: 5,
  })
  @IsInt()
  @Min(1)
  @Max(31)
  closingDay!: number;

  @ApiProperty({
    description:
      'El día del mes de la fecha límite de pago. Es el primero que llega después del corte: puede caer en el mes siguiente',
    type: 'integer',
    minimum: 1,
    maximum: 31,
    example: 25,
  })
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay!: number;

  @ApiPropertyOptional({
    description:
      'Lo que ya debías en la tarjeta al llegar a `date`, como texto. No registres aparte las compras que ya incluye',
    default: '0',
    example: '200.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  initialBalance?: string;

  @ApiProperty({
    description:
      'Desde qué día llevas la cuenta de la tarjeta (`YYYY-MM-DD`). `initialBalance` entra en el primer corte de ese día en adelante; si ya te llegó en un estado de cuenta, envía la fecha de ese corte',
    format: 'date',
    example: '2026-01-05',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      '`active` si la usas, `closed` si ya no. Solo sirve para filtrar: una tarjeta cerrada conserva su historial y se puede seguir pagando',
    enum: CardStatus,
    enumName: 'CardStatus',
    default: CardStatus.Active,
    example: CardStatus.Active,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(CardStatus)
  status?: CardStatus;
}
