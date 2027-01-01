import { ApiProperty } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { fromCents, toCents } from '../../common/money.js';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { PageWithTotals } from '../../common/pagination/page.js';
import {
  byAmount,
  paginateList,
} from '../../common/pagination/paginate-list.js';
import { estimateInterest } from '../deposit-terms.js';
import type { TermDeposit } from '../term-deposit.entity.js';

export class BankTermDepositsDto {
  @ApiProperty({ description: 'El banco', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description:
      'Lo que tienes hoy en depósitos a plazo en ese banco, en dólares (USD), sin intereses',
    example: '1000.00',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Lo que ganarían esos depósitos en todo su plazo, en dólares (USD). Es una estimación',
    example: '24.66',
  })
  estimatedInterest!: string;
}

export class TermDepositsSummaryDto {
  @ApiProperty({
    description:
      'Lo que tienes hoy en depósitos a plazo, en dólares (USD), sin intereses',
    example: '1500.00',
  })
  total!: string;

  @ApiProperty({
    description:
      'Lo que ganarían todos en su plazo completo, en dólares (USD). Es una estimación',
    example: '49.66',
  })
  estimatedInterest!: string;

  @ApiProperty({
    description:
      'Lo que tienes en cada banco, de mayor a menor. Los de todas las páginas juntos suman `total`',
    type: [BankTermDepositsDto],
  })
  banks!: BankTermDepositsDto[];

  static from(
    deposits: TermDeposit[],
    page: PageQueryDto,
  ): PageWithTotals<TermDepositsSummaryDto> {
    const byBank = new Map<string, Sums & { bank: BankSummaryDto }>();
    const all = { amount: 0n, interest: 0n };
    for (const deposit of deposits) {
      const { id, name } = deposit.bank;
      const inBank = byBank.get(id) ?? {
        bank: { id, name },
        amount: 0n,
        interest: 0n,
      };
      byBank.set(id, inBank);
      for (const sums of [all, inBank]) {
        sums.amount += toCents(deposit.amount);
        sums.interest += toCents(estimateInterest(deposit));
      }
    }
    const banks = [...byBank.values()].map(({ bank, amount, interest }) => ({
      bank,
      amount: fromCents(amount),
      estimatedInterest: fromCents(interest),
    }));
    const { items, meta } = paginateList(
      banks,
      page,
      'banks',
      ({ bank, amount }) => byAmount(amount, bank),
    );
    const data = {
      total: fromCents(all.amount),
      estimatedInterest: fromCents(all.interest),
      banks: items,
    };
    return new PageWithTotals(data, meta);
  }
}

/** In cents. */
interface Sums {
  amount: bigint;
  interest: bigint;
}
