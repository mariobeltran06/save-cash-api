import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Not, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { toCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { Transaction } from '../transactions/transaction.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { cycleOn } from './card-cycle.js';
import { CardPaymentType, InsuranceFrequency } from './card-enums.js';
import { type CardSums, statementOf } from './card-statement.js';
import { CreditCardPayment } from './credit-card-payment.entity.js';
import {
  CARD_BANK_KEY,
  CARD_INSURANCE_CHECK,
  CARD_OVERDRAFT_CHECK,
  CreditCard,
} from './credit-card.entity.js';
import { CreditCardReward } from './credit-card-reward.entity.js';
import {
  CreateCardRewardDto,
  ListCardRewardsQueryDto,
} from './dto/card-reward.dto.js';
import { CreateCardPaymentDto } from './dto/create-card-payment.dto.js';
import { CreateCreditCardDto } from './dto/create-credit-card.dto.js';
import { ListCreditCardsQueryDto } from './dto/list-credit-cards-query.dto.js';
import { UpdateCreditCardDto } from './dto/update-credit-card.dto.js';

export const cardNotFound = (): NotFoundException =>
  new NotFoundException('Credit card not found');

export const cardPaymentNotFound = (): NotFoundException =>
  new NotFoundException('Payment not found');

export const rewardNotFound = (): NotFoundException =>
  new NotFoundException('Reward not found');

const badRequest = (message: string, errorCode: string): BadRequestException =>
  new BadRequestException(message, { errorCode });

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class CreditCardsService {
  constructor(
    @InjectRepository(CreditCard)
    private readonly cards: Repository<CreditCard>,
    @InjectRepository(CreditCardPayment)
    private readonly payments: Repository<CreditCardPayment>,
    @InjectRepository(CreditCardReward)
    private readonly rewards: Repository<CreditCardReward>,
  ) {}

  async create(userId: string, body: CreateCreditCardDto): Promise<CreditCard> {
    const id = uuidV7();
    await this.cards
      .insert({ ...columnsOf(body), id, userId })
      .catch(rejectBrokenRule);
    return this.get(userId, id);
  }

  list(
    userId: string,
    { status, bankId, ...page }: ListCreditCardsQueryDto,
  ): Promise<Page<CreditCard>> {
    const query = this.cards
      .createQueryBuilder('card')
      .innerJoinAndSelect('card.bank', 'bank')
      .where('card.userId = :userId', { userId });
    if (bankId) query.andWhere('card.bankId = :bankId', { bankId });
    if (status) query.andWhere('card.status = :status', { status });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<CreditCard> {
    const card = await this.cards.findOne({
      where: { id, userId },
      relations: { bank: true },
    });
    if (!card) throw cardNotFound();
    return card;
  }

  sumsOf(cards: CreditCard[], day: string): Promise<Map<string, CardSums>> {
    return sumCards(this.cards.manager, cards, day);
  }

  async update(
    userId: string,
    id: string,
    body: UpdateCreditCardDto,
  ): Promise<CreditCard> {
    if (Object.values(body).some((value) => value !== undefined)) {
      await this.cards.manager.transaction(async (manager) => {
        await lockCard(manager, userId, id);
        await manager
          .update(CreditCard, { id }, columnsOf(body))
          .catch(rejectBrokenRule);
      });
    }
    return this.get(userId, id);
  }

  /**
   * By the foreign keys, its payments go with it and what was bought stays as
   * expenses with no card.
   */
  async delete(userId: string, id: string): Promise<void> {
    await this.cards.manager.transaction(async (manager) => {
      await lockCard(manager, userId, id);
      await keepOldRecords(manager, id);
      await manager.delete(CreditCard, { id });
    });
  }

  async addPayment(
    userId: string,
    cardId: string,
    { type, amount, date, description }: CreateCardPaymentDto,
  ): Promise<CreditCardPayment> {
    const id = uuidV7();
    await this.cards.manager.transaction(async (manager) => {
      const card = await lockCard(manager, userId, cardId);
      await manager.insert(CreditCardPayment, {
        id,
        cardId,
        type,
        amount: amount ?? (await amountOf(manager, card, type, date)),
        date,
        description: description ?? null,
      });
    });
    const payment = await this.payments.findOneBy({ id });
    if (!payment) throw cardPaymentNotFound();
    return payment;
  }

  async listPayments(
    userId: string,
    cardId: string,
    page: PageQueryDto,
  ): Promise<Page<CreditCardPayment>> {
    await this.get(userId, cardId);
    const query = this.payments
      .createQueryBuilder('payment')
      .where('payment.cardId = :cardId', { cardId });
    return paginate(query, page, 'date');
  }

  async deletePayment(
    userId: string,
    cardId: string,
    id: string,
  ): Promise<void> {
    await this.get(userId, cardId);
    const { affected } = await this.payments.delete({
      id,
      cardId,
      createdAt: isRecent(),
    });
    if (affected) return;
    if (await this.payments.existsBy({ id, cardId })) throw recordLocked();
    throw cardPaymentNotFound();
  }

  async addReward(
    userId: string,
    cardId: string,
    { type, action, amount, date, description }: CreateCardRewardDto,
  ): Promise<CreditCardReward> {
    const id = uuidV7();
    await this.cards.manager.transaction(async (manager) => {
      const card = await lockCard(manager, userId, cardId);
      await manager.insert(CreditCardReward, {
        id,
        cardId,
        type,
        action,
        amount,
        date,
        description: description ?? null,
      });
      await checkRewards(manager, card);
    });
    const reward = await this.rewards.findOneBy({ id });
    if (!reward) throw rewardNotFound();
    return reward;
  }

  async listRewards(
    userId: string,
    cardId: string,
    { type, ...page }: ListCardRewardsQueryDto,
  ): Promise<Page<CreditCardReward>> {
    await this.get(userId, cardId);
    const query = this.rewards
      .createQueryBuilder('reward')
      .where('reward.cardId = :cardId', { cardId });
    if (type) query.andWhere('reward.type = :type', { type });
    return paginate(query, page, 'date');
  }

  async deleteReward(
    userId: string,
    cardId: string,
    id: string,
  ): Promise<void> {
    await this.cards.manager.transaction(async (manager) => {
      const card = await lockCard(manager, userId, cardId);
      const { affected } = await manager.delete(CreditCardReward, {
        id,
        cardId,
        createdAt: isRecent(),
      });
      if (!affected) {
        throw (await manager.existsBy(CreditCardReward, { id, cardId }))
          ? recordLocked()
          : rewardNotFound();
      }
      await checkRewards(manager, card);
    });
  }
}

/** Nobody can use more than they earned. */
async function checkRewards(
  manager: EntityManager,
  card: CreditCard,
): Promise<void> {
  const sums = (await sumCards(manager, [card], today())).get(card.id);
  if (!sums) throw cardNotFound();
  if (
    [sums.cashback, sums.points, sums.miles].some((left) => toCents(left) < 0n)
  ) {
    throw badRequest(
      'More rewards were redeemed than earned',
      'REWARDS_EXCEEDED',
    );
  }
}

/** What is owed on each card on a day, by the card's id. */
async function sumCards(
  manager: EntityManager,
  cards: CreditCard[],
  day: string,
): Promise<Map<string, CardSums>> {
  const rows = await manager.query<(CardSums & { id: string })[]>(
    `SELECT "card"."id",
              "initial_balance" + "charged"."total" - "paid"."total" AS "balance",
              CASE WHEN "card"."date" <= "closing" THEN "initial_balance" ELSE 0 END
                + "charged"."closed" - "paid"."closed" AS "statementBalance",
              "paid"."total" - "paid"."closed" AS "paidSince",
            "rewards".*
       FROM UNNEST($1::uuid[], $2::date[]) AS "cut" ("id", "closing")
       JOIN "credit_cards" "card" ON "card"."id" = "cut"."id"
       CROSS JOIN LATERAL (
         SELECT COALESCE(SUM("signed"), 0.00) AS "total",
                COALESCE(SUM("signed") FILTER (WHERE "date" <= "closing"), 0.00) AS "closed"
         FROM (
           -- An income of a card is a refund: it lowers what is owed.
           SELECT "date",
                  CASE "type" WHEN 'expense' THEN "amount" ELSE -"amount" END AS "signed"
           FROM "transactions"
           WHERE "user_id" = "card"."user_id" AND "credit_card_id" = "card"."id"
             AND "date" <= $3::date
         ) "charges"
       ) "charged"
       CROSS JOIN LATERAL (
         SELECT COALESCE(SUM("amount"), 0.00) AS "total",
                COALESCE(SUM("amount") FILTER (WHERE "date" <= "closing"), 0.00) AS "closed"
         FROM "credit_card_payments"
         WHERE "card_id" = "card"."id" AND "date" <= $3::date
       ) "paid"
     CROSS JOIN LATERAL (
       SELECT COALESCE(SUM("signed") FILTER (WHERE "type" = 'cashback'), 0.00) AS "cashback",
              COALESCE(SUM("signed") FILTER (WHERE "type" = 'points'), 0.00) AS "points",
              COALESCE(SUM("signed") FILTER (WHERE "type" = 'miles'), 0.00) AS "miles"
       FROM (
         SELECT "type",
                CASE "action" WHEN 'earned' THEN "amount" ELSE -"amount" END AS "signed"
         FROM "credit_card_rewards"
         WHERE "card_id" = "card"."id"
       ) "earned"
     ) "rewards"`,
    [
      cards.map(({ id }) => id),
      cards.map((card) => cycleOn(card, day).lastClosingDate),
      day,
    ],
  );
  return new Map(rows.map(({ id, ...sums }) => [id, sums]));
}

/** What `type` means on the day of a payment. */
async function amountOf(
  manager: EntityManager,
  card: CreditCard,
  type: CardPaymentType,
  day: string,
): Promise<string> {
  const sums = (await sumCards(manager, [card], day)).get(card.id);
  if (!sums) throw cardNotFound();
  const statement = statementOf(card, sums, cycleOn(card, day), day);
  const amount = {
    [CardPaymentType.Minimum]: statement.remainingMinimum,
    [CardPaymentType.Statement]: statement.remainingAmount,
    [CardPaymentType.Total]: sums.balance,
    [CardPaymentType.Other]: null,
  }[type];
  if (amount === null) {
    throw badRequest(
      'Amount is required for this payment',
      'PAYMENT_AMOUNT_REQUIRED',
    );
  }
  if (toCents(amount) <= 0n) {
    throw badRequest('Nothing is owed on that date', 'NOTHING_TO_PAY');
  }
  return amount;
}

/** TypeORM leaves out the undefined ones. */
const columnsOf = (body: UpdateCreditCardDto) => ({
  bankId: body.bankId,
  name: body.name,
  lastFourDigits: body.lastFourDigits,
  creditLimit: body.creditLimit,
  interestRate: body.interestRate,
  lateInterestRate: body.lateInterestRate,
  // One of them takes the place of the other.
  overdraftRate:
    body.overdraftRate ?? (body.overdraftAmount ? null : body.overdraftRate),
  overdraftAmount:
    body.overdraftAmount ?? (body.overdraftRate ? null : body.overdraftAmount),
  insuranceFrequency: body.insuranceFrequency,
  insuranceAmount:
    body.insuranceAmount === undefined &&
    body.insuranceFrequency === InsuranceFrequency.None
      ? null
      : body.insuranceAmount,
  minimumPaymentRate: body.minimumPaymentRate,
  closingDay: body.closingDay,
  paymentDay: body.paymentDay,
  initialBalance: body.initialBalance,
  date: body.date,
  status: body.status,
});

/** Until the end, nothing can be bought with the card or paid to it. */
async function lockCard(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<CreditCard> {
  const card = await manager.findOne(CreditCard, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!card) throw cardNotFound();
  return card;
}

/** A card can't go if it has any locked record. */
async function keepOldRecords(
  manager: EntityManager,
  id: string,
): Promise<void> {
  const createdAt = Not(isRecent());
  if (
    (await manager.existsBy(CreditCardPayment, { cardId: id, createdAt })) ||
    (await manager.existsBy(CreditCardReward, { cardId: id, createdAt })) ||
    (await manager.existsBy(Transaction, { creditCardId: id, createdAt }))
  ) {
    throw recordLocked();
  }
}

function rejectBrokenRule(error: unknown): never {
  if (violates(error, CARD_BANK_KEY)) {
    throw badRequest('Bank not found', 'BANK_NOT_FOUND');
  }
  if (violates(error, CARD_INSURANCE_CHECK)) {
    throw badRequest(
      'Insurance needs both a frequency and an amount',
      'INVALID_CARD_INSURANCE',
    );
  }
  if (violates(error, CARD_OVERDRAFT_CHECK)) {
    throw badRequest(
      'Overdraft is either a rate or an amount',
      'INVALID_OVERDRAFT',
    );
  }
  throw error;
}
