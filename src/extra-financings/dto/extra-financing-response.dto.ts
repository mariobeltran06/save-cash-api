import { ApiProperty } from '@nestjs/swagger';
import { BankCredit } from '../../bank-credits/bank-credit.entity.js';
import { CreditResponseDto } from '../../bank-credits/dto/bank-credit-response.dto.js';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { CreditCardSummaryDto } from '../../credit-cards/dto/credit-card-response.dto.js';

export class ExtraFinancingResponseDto extends CreditResponseDto {
  @ApiProperty({
    description: 'La tarjeta que lo dio',
    type: CreditCardSummaryDto,
  })
  creditCard!: CreditCardSummaryDto;

  @ApiProperty({
    description: 'El banco de la tarjeta',
    type: BankSummaryDto,
  })
  bank!: BankSummaryDto;

  /** With the interest charged until `day`. */
  static from(credit: BankCredit, day: string): ExtraFinancingResponseDto {
    const { creditCard: card } = credit;
    if (!card) throw new Error('The card of the extra financing is missing');
    return {
      ...this.fieldsOf(credit, day),
      creditCard: {
        id: card.id,
        name: card.name,
        lastFourDigits: card.lastFourDigits,
      },
      bank: { id: card.bank.id, name: card.bank.name },
    };
  }
}
