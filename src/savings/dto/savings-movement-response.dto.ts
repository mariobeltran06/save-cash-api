import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { AttachmentResponseDto } from '../../attachments/dto/attachment-response.dto.js';
import { SavingsMovementType, SavingsPaidFor } from '../savings-enums.js';
import { SavingsMovement } from '../savings-movement.entity.js';

export function paidForOf(movement: SavingsMovement): SavingsPaidFor | null {
  if (movement.transactionId !== null) {
    return movement.type === SavingsMovementType.Deposit
      ? SavingsPaidFor.Income
      : SavingsPaidFor.Expense;
  }
  if (movement.loanMovementId !== null) return SavingsPaidFor.Loan;
  if (movement.bankCreditPaymentId !== null) return SavingsPaidFor.BankCredit;
  if (movement.creditCardPaymentId !== null) return SavingsPaidFor.CreditCard;
  if (movement.pawnPaymentId !== null) return SavingsPaidFor.Pawn;
  if (movement.investmentMovementId !== null) return SavingsPaidFor.Investment;
  return movement.termDepositId === null &&
    movement.termDepositPayoutId === null
    ? null
    : SavingsPaidFor.TermDeposit;
}

export class InvestmentSummaryDto {
  @ApiProperty({
    description: 'Identificador único de la inversión',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'Cómo se llama',
    example: 'Fondo de inversión',
  })
  name!: string;
}

export class SavingsMovementResponseDto {
  @ApiProperty({
    description: 'Identificador único del movimiento',
    format: 'uuid',
    example: '019c5b2e-7d10-7a36-8f4b-2c9e1d5a7b60',
  })
  id!: string;

  @ApiProperty({
    description:
      '`deposit` (depósito), `withdrawal` (retiro) o `interest` (intereses ganados)',
    enum: SavingsMovementType,
    enumName: 'SavingsMovementType',
    example: SavingsMovementType.Deposit,
  })
  type!: SavingsMovementType;

  @ApiProperty({
    description:
      'Monto en dólares (USD), siempre positivo, como texto con 2 decimales',
    example: '100.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Día del movimiento (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-31',
  })
  date!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Ahorro de enero',
  })
  description!: string | null;

  @ApiProperty({
    description:
      'Qué se pagó con este retiro: un gasto (`expense`), un préstamo (`loan`), un crédito bancario, extrafinanciamiento o deuda con Hacienda (`bank_credit`), una tarjeta (`credit_card`) o un empeño (`pawn`), o el depósito a plazo que se abrió con él (`term_deposit`). Ese retiro solo cambia o se elimina con su gasto, su pago o su depósito. En un `deposit`, `term_deposit` es el depósito a plazo que se retiró hacia la cuenta. `investment` es una inversión: el dinero que pusiste en ella o, en un `deposit`, el que retiraste hacia la cuenta. `null` en los demás movimientos',
    enum: SavingsPaidFor,
    enumName: 'SavingsPaidFor',
    nullable: true,
    example: null,
  })
  paidFor!: SavingsPaidFor | null;

  @ApiProperty({
    description:
      'La inversión a la que fue el dinero o, en un `deposit`, de la que vino; `null` si no es de una',
    type: InvestmentSummaryDto,
    nullable: true,
  })
  investment!: InvestmentSummaryDto | null;

  @ApiProperty({
    description:
      'Su comprobante; `null` si no tiene. El archivo se descarga en `GET /api/v1/savings-accounts/{id}/movements/{movementId}/attachment`',
    type: AttachmentResponseDto,
    nullable: true,
  })
  attachment!: AttachmentResponseDto | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-31T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(
    movement: SavingsMovement,
    attachment?: Attachment,
  ): SavingsMovementResponseDto {
    const { id, type, amount, date, description, createdAt } = movement;
    const investment = movement.investmentMovement?.investment;
    return {
      id,
      type,
      amount,
      date,
      description,
      paidFor: paidForOf(movement),
      investment: investment
        ? { id: investment.id, name: investment.name }
        : null,
      attachment: attachment ? AttachmentResponseDto.from(attachment) : null,
      createdAt,
    };
  }
}
