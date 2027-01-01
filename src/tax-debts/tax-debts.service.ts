import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { CreditKind, TermUnit } from '../bank-credits/credit-enums.js';
import { badRequest, CreditsService } from '../bank-credits/credits.service.js';
import { withCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { CreateTaxDebtDto } from './dto/create-tax-debt.dto.js';
import { CreateTaxRatesDto } from './dto/tax-rates.dto.js';
import { ListTaxDebtsQueryDto } from './dto/list-tax-debts-query.dto.js';
import { UpdateTaxDebtDto } from './dto/update-tax-debt.dto.js';

export const taxDebtNotFound = (): NotFoundException =>
  new NotFoundException('Tax debt not found');

const ratesNotFound = (): NotFoundException =>
  new NotFoundException('Rates not found');

const withoutRates = ({ rateChanges }: BankCredit, from: string) =>
  rateChanges.filter((change) => change.from !== from);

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

  /** Records the rates from a day on, in place of the ones of that day. */
  setRates(
    userId: string,
    id: string,
    { from, interestRate, overdueInterestRate }: CreateTaxRatesDto,
  ): Promise<BankCredit> {
    return this.amend(userId, id, { from }, (debt) => {
      if (debt.hasTaxAmnesty) throw interestWithAmnesty();
      if (from <= debt.date) {
        throw badRequest(
          'New rates must start after the date of the debt',
          'INVALID_RATE_DATE',
        );
      }
      // A JSON column keeps the text as it comes, unlike a numeric one.
      const rates = {
        from,
        interestRate: withCents(interestRate),
        overdueInterestRate: withCents(overdueInterestRate),
      };
      return {
        rateChanges: [...withoutRates(debt, from), rates].sort((a, b) =>
          a.from < b.from ? -1 : 1,
        ),
      };
    });
  }

  deleteRates(userId: string, id: string, from: string): Promise<BankCredit> {
    return this.amend(userId, id, { from }, (debt) => {
      const rateChanges = withoutRates(debt, from);
      if (rateChanges.length === debt.rateChanges.length) throw ratesNotFound();
      return { rateChanges };
    });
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

const interestWithAmnesty = () =>
  badRequest(
    'A debt with a tax amnesty has no interest',
    'INTEREST_WITH_AMNESTY',
  );

/** An amnesty takes the interest away; without one, both rates are required. */
function interestOf(
  body: Pick<
    UpdateTaxDebtDto,
    'hasTaxAmnesty' | 'interestRate' | 'overdueInterestRate'
  >,
  old?: BankCredit,
): {
  hasTaxAmnesty: boolean;
  interestRate: string;
  overdueInterestRate: string | null;
} {
  const hasTaxAmnesty = body.hasTaxAmnesty ?? old?.hasTaxAmnesty ?? false;
  if (hasTaxAmnesty) {
    const sent = [body.interestRate, body.overdueInterestRate];
    if (sent.some((rate) => Number(rate ?? 0) > 0)) throw interestWithAmnesty();
    return { hasTaxAmnesty, interestRate: '0', overdueInterestRate: null };
  }
  const usual = old?.hasTaxAmnesty === false ? old : null;
  const {
    interestRate = usual?.interestRate ?? null,
    overdueInterestRate = usual?.overdueInterestRate ?? null,
  } = body;
  if (interestRate === null || overdueInterestRate === null) {
    throw badRequest(
      'Both interest rates are required without a tax amnesty',
      'INTEREST_RATE_REQUIRED',
    );
  }
  return { hasTaxAmnesty, interestRate, overdueInterestRate };
}
