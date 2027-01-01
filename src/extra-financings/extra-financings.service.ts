import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { CreditKind } from '../bank-credits/credit-enums.js';
import { badRequest, CreditsService } from '../bank-credits/credits.service.js';
import { Page } from '../common/pagination/page.js';
import { isCalendarDate } from '../common/validation/is-calendar-date.decorator.js';
import { cycleOn } from '../credit-cards/card-cycle.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { CreateExtraFinancingDto } from './dto/create-extra-financing.dto.js';
import { ListExtraFinancingsQueryDto } from './dto/list-extra-financings-query.dto.js';

export const financingNotFound = (): NotFoundException =>
  new NotFoundException('Extra financing not found');

/**
 * The money that the bank of a credit card lent besides its limit. It's never
 * part of what is owed on the card, so a payment goes to one or the other.
 */
@Injectable()
export class ExtraFinancingsService extends CreditsService {
  protected readonly kind = CreditKind.ExtraFinancing;
  protected readonly relations = { creditCard: { bank: true } };
  protected readonly notFound = financingNotFound;

  constructor(
    @InjectRepository(BankCredit) credits: Repository<BankCredit>,
    @InjectRepository(BankCreditPayment)
    payments: Repository<BankCreditPayment>,
  ) {
    super(credits, payments);
  }

  async create(
    userId: string,
    { firstPaymentDate, ...body }: CreateExtraFinancingDto,
  ): Promise<BankCredit> {
    return this.insert(userId, {
      ...body,
      firstPaymentDate:
        firstPaymentDate ?? (await this.firstPaymentDate(userId, body)),
    });
  }

  list(
    userId: string,
    { status, creditCardId, ...page }: ListExtraFinancingsQueryDto,
  ): Promise<Page<BankCredit>> {
    const query = this.credits
      .createQueryBuilder('credit')
      .innerJoinAndSelect('credit.creditCard', 'card')
      .innerJoinAndSelect('card.bank', 'bank')
      .where('credit.userId = :userId', { userId });
    if (creditCardId) {
      query.andWhere('credit.creditCardId = :creditCardId', { creditCardId });
    }
    return this.paginate(query, status, page);
  }

  /** The due date of the statement that was open when the money arrived. */
  private async firstPaymentDate(
    userId: string,
    {
      creditCardId,
      date,
    }: Pick<CreateExtraFinancingDto, 'creditCardId' | 'date'>,
  ): Promise<string> {
    const card = await this.credits.manager.findOneBy(CreditCard, {
      id: creditCardId,
      userId,
    });
    if (!card) {
      throw badRequest('Credit card not found', 'CREDIT_CARD_NOT_FOUND');
    }
    const { nextDueDate } = cycleOn(card, date);
    // There are no dates after year 9999.
    return isCalendarDate(nextDueDate) ? nextDueDate : date;
  }
}
