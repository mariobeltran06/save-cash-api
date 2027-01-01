import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  ValidateIf,
} from 'class-validator';
import {
  AMOUNT,
  AMOUNT_OR_ZERO,
  IsAmount,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { CreateSavingsAccountDto } from '../../savings/dto/create-savings-account.dto.js';
import { ListSavingsAccountsQueryDto } from '../../savings/dto/list-savings-accounts-query.dto.js';
import {
  AccountType,
  SavingsAccountStatus,
} from '../../savings/savings-enums.js';
import {
  BANK_ACCOUNT_TYPE,
  BANK_ACCOUNT_TYPES,
  type BankAccountType,
} from './bank-account-type.js';

export class CreateBankAccountDto extends OmitType(CreateSavingsAccountDto, [
  'name',
  'initialBalance',
  'interestRate',
  'interestPeriod',
  'description',
]) {
  @ApiProperty({
    description:
      '`checking` si es una cuenta corriente, `simplified` si es una cuenta simplificada',
    ...BANK_ACCOUNT_TYPE,
    example: AccountType.Checking,
  })
  @IsIn(BANK_ACCOUNT_TYPES)
  type!: BankAccountType;

  @ApiProperty({
    description:
      'Un nombre para reconocerla. Se quitan los espacios alrededor. No escribas aquí el número completo',
    example: 'Cuenta de la planilla',
    minLength: 1,
    maxLength: 50,
  })
  @IsLine(50)
  name!: string;

  @ApiPropertyOptional({
    description:
      'Lo que ya tenías en la cuenta al llegar a `date`, en dólares (USD), como texto. Suma al balance del mes de `date`, salvo con `countsInitialBalance: false`',
    default: '0',
    example: '350.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  // Not optional with null: no balance is "0".
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  initialBalance?: string;

  @ApiPropertyOptional({
    description:
      'Si `initialBalance` suma al balance del mes. Envía `false` si ese dinero viene de ingresos que ya registraste aquí, para que no cuente dos veces',
    default: true,
    example: true,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  countsInitialBalance?: boolean;

  @ApiPropertyOptional({
    description:
      'Solo en una cuenta corriente, y si tu banco te permite sobregiro: hasta cuánto puede bajar de cero el saldo, en dólares (USD), como texto. Sin él, o con `null`, la cuenta no puede quedar en menos de cero',
    type: String,
    nullable: true,
    example: '200.00',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  overdraftLimit?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Donde me depositan el sueldo',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}

export class UpdateBankAccountDto extends PartialType(CreateBankAccountDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({
    description:
      '`closed` si ya no usas la cuenta, que debe estar en cero; `active` para volver a usarla',
    enum: SavingsAccountStatus,
    enumName: 'SavingsAccountStatus',
    example: SavingsAccountStatus.Active,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(SavingsAccountStatus)
  status?: SavingsAccountStatus;
}

export class ListBankAccountsQueryDto extends ListSavingsAccountsQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las corrientes (`checking`) o solo las simplificadas (`simplified`). Sin él llegan todas',
    ...BANK_ACCOUNT_TYPE,
  })
  @IsOptional()
  @IsIn(BANK_ACCOUNT_TYPES)
  type?: BankAccountType;
}
