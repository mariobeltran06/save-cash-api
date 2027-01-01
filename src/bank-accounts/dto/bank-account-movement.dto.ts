import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { CreateSavingsMovementDto } from '../../savings/dto/create-savings-movement.dto.js';
import { SavingsMovementResponseDto } from '../../savings/dto/savings-movement-response.dto.js';
import {
  SavingsMovementType,
  SavingsPaidFor,
} from '../../savings/savings-enums.js';
import { SavingsMovement } from '../../savings/savings-movement.entity.js';

/** The interest of these accounts is an income, because it's available. */
const TYPES: SavingsMovementType[] = [
  SavingsMovementType.Deposit,
  SavingsMovementType.Withdrawal,
];
const TYPE = {
  enum: TYPES,
  enumName: 'BankAccountMovementType',
} satisfies ApiPropertyOptions;

export class CreateBankAccountMovementDto extends OmitType(
  CreateSavingsMovementDto,
  ['type', 'description'],
) {
  @ApiProperty({
    description:
      '`deposit` (metiste dinero que ya tenías) o `withdrawal` (sacaste dinero)',
    ...TYPE,
    example: SavingsMovementType.Withdrawal,
  })
  @IsIn(TYPES)
  type!: SavingsMovementType;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea',
    type: String,
    nullable: true,
    example: 'Retiro en cajero',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}

export class ListBankAccountMovementsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los depósitos (`deposit`) o los retiros (`withdrawal`). Sin él llegan todos',
    ...TYPE,
  })
  @IsOptional()
  @IsIn(TYPES)
  type?: SavingsMovementType;
}

export class BankAccountMovementResponseDto extends OmitType(
  SavingsMovementResponseDto,
  ['type', 'description', 'paidFor', 'attachment'],
) {
  @ApiProperty({
    description: '`deposit` (depósito) o `withdrawal` (retiro)',
    ...TYPE,
    example: SavingsMovementType.Withdrawal,
  })
  type!: SavingsMovementType;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Retiro en cajero',
  })
  description!: string | null;

  @ApiProperty({
    description:
      'De qué es el movimiento, si se registró solo: un ingreso (`income`) que llegó a la cuenta, o lo que se pagó desde ella: un gasto (`expense`), un préstamo (`loan`), un crédito bancario o extrafinanciamiento (`bank_credit`), una tarjeta (`credit_card`), un empeño (`pawn`) o un depósito a plazo (`term_deposit`). En un `deposit`, `term_deposit` es el depósito a plazo que se retiró hacia la cuenta. `investment` es una inversión: el dinero que pusiste en ella o, en un `deposit`, el que retiraste hacia la cuenta. Solo cambia o se elimina con su ingreso, gasto, pago, depósito a plazo o inversión. `null` en los que registraste tú',
    enum: SavingsPaidFor,
    enumName: 'SavingsPaidFor',
    nullable: true,
    example: null,
  })
  paidFor!: SavingsPaidFor | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/bank-accounts/{id}/movements/{movementId}/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  static from(
    movement: SavingsMovement,
    attachment?: Attachment,
  ): BankAccountMovementResponseDto {
    return SavingsMovementResponseDto.from(movement, attachment);
  }
}
