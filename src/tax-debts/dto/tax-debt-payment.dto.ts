import { OmitType, PickType } from '@nestjs/swagger';
import { Attachment } from '../../attachments/attachment.entity.js';
import { BankCreditPayment } from '../../bank-credits/bank-credit-payment.entity.js';
import { CreateCreditPaymentDto } from '../../bank-credits/dto/create-credit-payment.dto.js';
import { CreditPaymentResponseDto } from '../../bank-credits/dto/credit-payment-response.dto.js';

/** All that is owed on a day. */
export class TaxDebtPayoffDto extends PickType(CreateCreditPaymentDto, [
  'date',
  'savingsAccountId',
  'bankAccountId',
  'description',
]) {}

export class CreateTaxDebtPaymentDto extends PickType(CreateCreditPaymentDto, [
  'amount',
  'date',
  'savingsAccountId',
  'bankAccountId',
  'description',
]) {}

/** Without the parts that only a bank charges. */
export class TaxDebtPaymentResponseDto extends OmitType(
  CreditPaymentResponseDto,
  ['principalAmount', 'insuranceAmount', 'lateInterestAmount'],
) {
  static from(
    payment: BankCreditPayment,
    attachment?: Attachment,
  ): TaxDebtPaymentResponseDto {
    const all = CreditPaymentResponseDto.from(payment, attachment);
    return {
      id: all.id,
      amount: all.amount,
      date: all.date,
      description: all.description,
      savingsAccount: all.savingsAccount,
      bankAccount: all.bankAccount,
      attachment: all.attachment,
      createdAt: all.createdAt,
    };
  }
}
