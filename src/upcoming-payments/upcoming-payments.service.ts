import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { fromCents, toCents } from '../common/money.js';
import { paginateList } from '../common/pagination/paginate-list.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { sumCards } from '../credit-cards/credit-cards.service.js';
import { forfeitLapsed } from '../pawns/forfeiture.js';
import {
  findCredits,
  findLoans,
  findPawns,
} from '../projections/debts-projection.service.js';
import { sum } from '../projections/wealth.js';
import { datesBetween } from '../recurring-transactions/recurring-dates.js';
import { RecurringTransaction } from '../recurring-transactions/recurring-transaction.entity.js';
import { TransactionType } from '../transactions/transaction-type.js';
import { cardDues } from './card-dues.js';
import { UpcomingPaymentsQueryDto } from './dto/upcoming-payments-query.dto.js';
import {
  UpcomingPaymentDto,
  UpcomingPaymentsDto,
  UpcomingPaymentType,
} from './dto/upcoming-payments.dto.js';

const DAY = 86_400_000;

/** One payment, with its amount in cents. */
interface Payment extends Omit<
  UpcomingPaymentDto,
  'amount' | 'daysLeft' | 'isOverdue'
> {
  amount: bigint;
}

/** What only some payments have. */
const USUAL = { minimumAmount: null, isEstimated: false, creditCardId: null };

/** It only reads: a payment leaves the list once its module records it. */
@Injectable()
export class UpcomingPaymentsService {
  constructor(private readonly manager: EntityManager) {}

  /** From one snapshot, so that nothing is missing or counts twice. */
  async list(
    userId: string,
    { days, ...page }: UpcomingPaymentsQueryDto,
  ): Promise<PageWithTotals<UpcomingPaymentsDto>> {
    const day = today();
    const until = new Date(Date.parse(day) + days * DAY)
      .toISOString()
      .slice(0, 10);
    await forfeitLapsed(this.manager, userId);
    const payments = await this.manager.transaction(
      'REPEATABLE READ',
      (manager) => findPayments(manager, userId, day, until),
    );
    const { items, meta } = paginateList(
      payments,
      page,
      `upcoming-payments ${String(days)}`,
      ({ date, name, type, id }) => ({
        value: date.replaceAll('-', ''),
        // A card and its extra financing have the same name.
        id: `${name} ${type} ${id}`,
      }),
      'ASC',
    );
    const overdue = payments.filter(({ date }) => date < day);
    const data = {
      until,
      total: fromCents(sum(payments, ({ amount }) => amount)),
      overdueTotal: fromCents(sum(overdue, ({ amount }) => amount)),
      count: payments.length,
      payments: items.map(({ amount, ...payment }) => ({
        ...payment,
        daysLeft: (Date.parse(payment.date) - Date.parse(day)) / DAY,
        isOverdue: payment.date < day,
        amount: fromCents(amount),
      })),
    };
    return new PageWithTotals(data, meta);
  }
}

/** Until the day `until`, included, and all that is overdue. */
async function findPayments(
  manager: EntityManager,
  userId: string,
  day: string,
  until: string,
): Promise<Payment[]> {
  const debts = [
    ...(await findLoans(manager, userId, day, until)),
    ...(await findCredits(manager, userId, day, until)),
    ...(await findPawns(manager, userId, until)),
  ];
  return [
    ...debts.flatMap(({ id, type, name, description, payments }) =>
      payments.map(({ dueDate, amount }) => ({
        ...USUAL,
        id,
        type,
        name,
        description,
        date: dueDate,
        amount,
      })),
    ),
    ...(await findCardPayments(manager, userId, day, until)),
    ...(await findRecurring(manager, userId, until)),
  ];
}

async function findCardPayments(
  manager: EntityManager,
  userId: string,
  day: string,
  until: string,
): Promise<Payment[]> {
  const cards = await manager.findBy(CreditCard, { userId });
  const sums = await sumCards(manager, cards, day);
  const owed = new Map(
    [...sums].filter(([, { balance }]) => toCents(balance) > 0n),
  );
  return cards.flatMap((card) => {
    const ofCard = owed.get(card.id);
    if (!ofCard) return [];
    return cardDues(card, ofCard, day)
      .filter(({ date }) => date <= until)
      .map((due) => ({
        ...USUAL,
        ...due,
        id: card.id,
        type: UpcomingPaymentType.CreditCard,
        name: card.name,
        description: null,
      }));
  });
}

/** From tomorrow on, because the ones of today are already recorded. */
async function findRecurring(
  manager: EntityManager,
  userId: string,
  until: string,
): Promise<Payment[]> {
  const plans = await manager.findBy(RecurringTransaction, {
    userId,
    type: TransactionType.Expense,
  });
  return plans.flatMap((plan) =>
    datesBetween(plan, plan.nextDate, until).map((date) => ({
      ...USUAL,
      id: plan.id,
      type: UpcomingPaymentType.RecurringExpense,
      name: plan.name,
      description: null,
      date,
      amount: toCents(plan.amount),
      creditCardId: plan.creditCardId,
    })),
  );
}
