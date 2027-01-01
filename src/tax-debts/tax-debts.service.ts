import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { CreditKind, TermUnit } from '../bank-credits/credit-enums.js';
import { badRequest, CreditsService } from '../bank-credits/credits.service.js';
import { Page } from '../common/pagination/page.js';
import { CreateTaxDebtDto } from './dto/create-tax-debt.dto.js';
import { ListTaxDebtsQueryDto } from './dto/list-tax-debts-query.dto.js';
import { UpdateTaxDebtDto } from './dto/update-tax-debt.dto.js';

export const taxDebtNotFound = (): NotFoundException =>
  new NotFoundException('Tax debt not found');

/** What the user owes to the tax office, paid at once or in installments. */
@Injectable()
export class TaxDebtsService extends CreditsService {
  protected readonly kind = CreditKind.TaxDebt;
  protected readonly relations = {};
  protected readonly notFound = taxDebtNotFound;

  constructor(
    @InjectRepository(BankCredit) credits: Repository<BankCredit>,
    @InjectRepository(BankCreditPayment)
    payments: Repository<BankCreditPayment>,
  ) {
    super(credits, payments);
  }

  async create(
    userId: string,
    { installments = 1, ...body }: CreateTaxDebtDto,
  ): Promise<BankCredit> {
    return this.insert(userId, {
      ...body,
      ...interestOf(body),
      term: installments,
      termUnit: TermUnit.Months,
    });
  }

  override update(
    userId: string,
    id: string,
    { installments, ...body }: UpdateTaxDebtDto,
  ): Promise<BankCredit> {
    return this.amend(userId, id, { installments, ...body }, (debt) => ({
      ...body,
      ...interestOf(body, debt),
      term: installments,
    }));
  }

  list(
    userId: string,
    { status, ...page }: ListTaxDebtsQueryDto,
  ): Promise<Page<BankCredit>> {
    const query = this.credits
      .createQueryBuilder('credit')
      .where('credit.userId = :userId', { userId })
      .andWhere('credit.hasTaxAmnesty IS NOT NULL');
    return this.paginate(query, status, page);
  }
}

/** An amnesty takes the interest away; without one, the rate is required. */
function interestOf(
  body: Pick<UpdateTaxDebtDto, 'hasTaxAmnesty' | 'interestRate'>,
  old?: BankCredit,
): { hasTaxAmnesty: boolean; interestRate: string } {
  const hasTaxAmnesty = body.hasTaxAmnesty ?? old?.hasTaxAmnesty ?? false;
  if (hasTaxAmnesty) {
    if (Number(body.interestRate ?? 0) > 0) {
      throw badRequest(
        'A debt with a tax amnesty has no interest',
        'INTEREST_WITH_AMNESTY',
      );
    }
    return { hasTaxAmnesty, interestRate: '0' };
  }
  const usual = old?.hasTaxAmnesty === false ? old.interestRate : null;
  const interestRate =
    body.interestRate === undefined ? usual : body.interestRate;
  if (interestRate === null) {
    throw badRequest(
      'Interest rate is required without a tax amnesty',
      'INTEREST_RATE_REQUIRED',
    );
  }
  return { hasTaxAmnesty, interestRate };
}
