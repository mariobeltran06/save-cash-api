import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Page } from '../common/pagination/page.js';
import { BankCreditPayment } from './bank-credit-payment.entity.js';
import { BankCredit } from './bank-credit.entity.js';
import { CreditKind } from './credit-enums.js';
import { CreditsService } from './credits.service.js';
import { CreateBankCreditDto } from './dto/create-bank-credit.dto.js';
import { ListBankCreditsQueryDto } from './dto/list-bank-credits-query.dto.js';

export const creditNotFound = (): NotFoundException =>
  new NotFoundException('Bank credit not found');

/** The credits that a bank gave directly, without a credit card. */
@Injectable()
export class BankCreditsService extends CreditsService {
  protected readonly kind = CreditKind.Bank;
  protected readonly relations = { bank: true };
  protected readonly notFound = creditNotFound;

  constructor(
    @InjectRepository(BankCredit) credits: Repository<BankCredit>,
    @InjectRepository(BankCreditPayment)
    payments: Repository<BankCreditPayment>,
  ) {
    super(credits, payments);
  }

  create(userId: string, body: CreateBankCreditDto): Promise<BankCredit> {
    return this.insert(userId, body);
  }

  list(
    userId: string,
    { status, bankId, ...page }: ListBankCreditsQueryDto,
  ): Promise<Page<BankCredit>> {
    const query = this.credits
      .createQueryBuilder('credit')
      // Only the bank credits have a bank of their own.
      .innerJoinAndSelect('credit.bank', 'bank')
      .where('credit.userId = :userId', { userId });
    if (bankId) query.andWhere('credit.bankId = :bankId', { bankId });
    return this.paginate(query, status, page);
  }
}
