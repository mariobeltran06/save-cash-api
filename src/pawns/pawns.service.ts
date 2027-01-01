import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { fromCents } from '../common/money.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { payFromSavings, payingAccountOf } from '../savings/savings-ledger.js';
import { Transaction } from '../transactions/transaction.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import {
  ForfeitPawnDto,
  RedeemPawnDto,
  ReopenPawnDto,
} from './dto/close-pawn.dto.js';
import { CreatePawnPaymentDto } from './dto/create-pawn-payment.dto.js';
import { CreatePawnDto } from './dto/create-pawn.dto.js';
import { ListPawnsQueryDto } from './dto/list-pawns-query.dto.js';
import { UpdatePawnDto } from './dto/update-pawn.dto.js';
import { forfeit, forfeitLapsed } from './forfeiture.js';
import { debtOn } from './pawn-ledger.js';
import { PawnPayment } from './pawn-payment.entity.js';
import { PawnStatus } from './pawn-status.js';
import { Pawn, PAWN_DUE_DATE_CHECK } from './pawn.entity.js';

export interface PawnWithPayments {
  pawn: Pawn;
  /** All of them, by date. */
  payments: PawnPayment[];
}

export const pawnNotFound = (): NotFoundException =>
  new NotFoundException('Pawn not found');

export const pawnPaymentNotFound = (): NotFoundException =>
  new NotFoundException('Payment not found');

const pawnClosed = () =>
  new ConflictException('The pawn is closed', {
    errorCode: 'PAWN_CLOSED',
  });

const invalidClosingDate = () =>
  new BadRequestException('Date is out of the dates of the pawn', {
    errorCode: 'INVALID_CLOSING_DATE',
  });

/**
 * Every query carries the owner, so nobody reaches someone else's rows. A pawn
 * and its payments change only while its row is locked.
 */
@Injectable()
export class PawnsService {
  constructor(
    @InjectRepository(Pawn)
    private readonly pawns: Repository<Pawn>,
    @InjectRepository(PawnPayment)
    private readonly payments: Repository<PawnPayment>,
  ) {}

  async create(userId: string, body: CreatePawnDto): Promise<PawnWithPayments> {
    const id = uuidV7();
    await this.pawns
      .insert({
        id,
        userId,
        item: body.item,
        pawnShop: body.pawnShop ?? null,
        amount: body.amount,
        interestRate: body.interestRate ?? '0',
        date: body.date,
        dueDate: body.dueDate,
        affectsBalance: body.affectsBalance,
        description: body.description ?? null,
      })
      .catch(rejectWrongDueDate);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  async list(
    userId: string,
    { status, ...page }: ListPawnsQueryDto,
  ): Promise<Page<PawnWithPayments>> {
    await forfeitLapsed(this.pawns.manager, userId);
    const query = this.pawns
      .createQueryBuilder('pawn')
      .where('pawn.userId = :userId', { userId });
    if (status) query.andWhere('pawn.status = :status', { status });
    const found = await paginate(query, page, 'date');
    const payments = await findPayments(
      this.pawns.manager,
      found.items.map(({ id }) => id),
    );
    return found.map((pawn) => ({
      pawn,
      payments: payments.filter(({ pawnId }) => pawnId === pawn.id),
    }));
  }

  async get(userId: string, id: string): Promise<PawnWithPayments> {
    await forfeitLapsed(this.pawns.manager, userId);
    const pawn = await this.pawns.findOneBy({ id, userId });
    if (!pawn) throw pawnNotFound();
    return { pawn, payments: await findPayments(this.pawns.manager, [id]) };
  }

  async update(
    userId: string,
    id: string,
    body: UpdatePawnDto,
  ): Promise<PawnWithPayments> {
    // TypeORM leaves out the undefined ones.
    const terms = {
      amount: body.amount,
      interestRate: body.interestRate === null ? '0' : body.interestRate,
      date: body.date,
      dueDate: body.dueDate,
      affectsBalance: body.affectsBalance,
    };
    const texts = {
      item: body.item,
      pawnShop: body.pawnShop,
      description: body.description,
    };
    const changesTerms = hasChanges(terms);
    if (changesTerms || hasChanges(texts)) {
      await this.change(userId, id, async (manager, { status }) => {
        if (changesTerms && status !== PawnStatus.Active) throw pawnClosed();
        await manager
          .update(Pawn, { id }, { ...terms, ...texts })
          .catch(rejectWrongDueDate);
        if (changesTerms) await checkPayments(manager, id);
      });
    }
    return this.get(userId, id);
  }

  /** Its payments and its income go with it, by the foreign keys. */
  async delete(userId: string, id: string): Promise<void> {
    await this.change(userId, id, async (manager) => {
      await manager.delete(Pawn, { id });
    });
  }

  /** Also in a forfeited one, for who pays on time but records it later. */
  async addPayment(
    userId: string,
    pawnId: string,
    { amount, date, description, ...choice }: CreatePawnPaymentDto,
  ): Promise<PawnPayment> {
    const id = uuidV7();
    await this.change(userId, pawnId, async (manager, { status }) => {
      if (status === PawnStatus.Redeemed) throw pawnClosed();
      await manager.insert(PawnPayment, {
        id,
        pawnId,
        amount,
        date,
        description: description ?? null,
      });
      await checkPayments(manager, pawnId);
      const account = payingAccountOf(choice);
      if (account) {
        const payment = { amount, date, description };
        const paid = { pawnPaymentId: id };
        await payFromSavings(manager, userId, account, paid, payment);
      }
    });
    return this.payments.findOneOrFail({
      where: { id },
      relations: { savingsMovement: { account: true } },
    });
  }

  async listPayments(
    userId: string,
    pawnId: string,
    page: PageQueryDto,
  ): Promise<Page<PawnPayment>> {
    if (!(await this.pawns.existsBy({ id: pawnId, userId }))) {
      throw pawnNotFound();
    }
    const query = this.payments
      .createQueryBuilder('payment')
      .leftJoinAndSelect('payment.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .where('payment.pawnId = :pawnId', { pawnId });
    return paginate(query, page, 'date');
  }

  async deletePayment(
    userId: string,
    pawnId: string,
    id: string,
  ): Promise<void> {
    await this.change(userId, pawnId, async (manager, { status }) => {
      if (status === PawnStatus.Redeemed) throw pawnClosed();
      const { affected } = await manager.delete(PawnPayment, { id, pawnId });
      if (!affected) throw pawnPaymentNotFound();
    });
  }

  /**
   * The user paid what was left and got the item back. Also for a forfeited
   * one, because it may be recorded after the due date.
   */
  async redeem(
    userId: string,
    id: string,
    { date, amount, description, ...choice }: RedeemPawnDto,
  ): Promise<PawnWithPayments> {
    await this.change(userId, id, async (manager, pawn) => {
      if (pawn.status === PawnStatus.Redeemed) throw pawnClosed();
      await undoClosing(manager, id);
      const payments = await findPayments(manager, [id]);
      if (date < lastDay(pawn, payments)) throw invalidClosingDate();
      const debt = debtOn(pawn, payments, date);
      // They were checked before, so only the types allow a null here.
      if (!debt) throw paymentCoversPawn();
      const paymentId = uuidV7();
      const payment = {
        amount: amount ?? fromCents(debt.remaining),
        date,
        description: description ?? null,
      };
      await manager.insert(PawnPayment, {
        ...payment,
        id: paymentId,
        pawnId: id,
        isRedemption: true,
      });
      const account = payingAccountOf(choice);
      if (account) {
        const paid = { pawnPaymentId: paymentId };
        await payFromSavings(manager, userId, account, paid, payment);
      }
      await manager.update(
        Pawn,
        { id },
        {
          status: PawnStatus.Redeemed,
          closedOn: date,
          closedAt: () => 'now()',
        },
      );
    });
    return this.get(userId, id);
  }

  /** The user won't get the item back. It can't be later than the due date. */
  async forfeit(
    userId: string,
    id: string,
    { date }: ForfeitPawnDto,
  ): Promise<PawnWithPayments> {
    await this.change(userId, id, async (manager, pawn) => {
      if (pawn.status === PawnStatus.Forfeited) throw pawnClosed();
      await undoClosing(manager, id);
      const payments = await findPayments(manager, [id]);
      if (date < lastDay(pawn, payments) || date > pawn.dueDate) {
        throw invalidClosingDate();
      }
      await forfeit(manager, pawn, date);
    });
    return this.get(userId, id);
  }

  /** Undoes a closing. A due date in the past would close it again. */
  async reopen(
    userId: string,
    id: string,
    { dueDate }: ReopenPawnDto,
  ): Promise<PawnWithPayments> {
    await this.change(userId, id, async (manager, pawn) => {
      if (pawn.status === PawnStatus.Active) {
        throw new ConflictException('The pawn is not closed', {
          errorCode: 'PAWN_NOT_CLOSED',
        });
      }
      if ((dueDate ?? pawn.dueDate) < today()) {
        throw new BadRequestException('Send a due date that has not passed', {
          errorCode: 'DUE_DATE_PASSED',
        });
      }
      await undoClosing(manager, id);
      await manager
        .update(
          Pawn,
          { id },
          {
            status: PawnStatus.Active,
            closedOn: null,
            closedAt: null,
            dueDate,
          },
        )
        .catch(rejectWrongDueDate);
      await checkPayments(manager, id);
    });
    return this.get(userId, id);
  }

  /** Makes a change with the pawn locked, if it isn't too old. */
  private async change(
    userId: string,
    id: string,
    makeChange: (manager: EntityManager, pawn: Pawn) => Promise<void>,
  ): Promise<void> {
    await forfeitLapsed(this.pawns.manager, userId);
    await this.pawns.manager.transaction(async (manager) => {
      await makeChange(manager, await lockRecent(manager, userId, id));
    });
  }
}

const hasChanges = (changes: object): boolean =>
  Object.values(changes).some((value) => value !== undefined);

/** Throws if it doesn't exist or was closed too long ago to change. */
async function lockRecent(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<Pawn> {
  const pawn = await manager.findOne(Pawn, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!pawn) throw pawnNotFound();
  if (
    pawn.status !== PawnStatus.Active &&
    !(await manager.existsBy(Pawn, { id, closedAt: isRecent() }))
  ) {
    throw recordLocked();
  }
  return pawn;
}

const findPayments = (
  manager: EntityManager,
  pawnIds: string[],
): Promise<PawnPayment[]> =>
  manager.find(PawnPayment, {
    where: { pawnId: In(pawnIds) },
    order: { date: 'ASC', id: 'ASC' },
  });

const lastDay = ({ date }: Pawn, payments: PawnPayment[]): string =>
  payments.at(-1)?.date ?? date;

/** Removes the payment or the income of a closing. */
async function undoClosing(manager: EntityManager, id: string): Promise<void> {
  await manager.delete(PawnPayment, { pawnId: id, isRedemption: true });
  await manager.delete(Transaction, { pawnId: id });
}

/** After a change: they are in its dates, and something is still owed. */
async function checkPayments(
  manager: EntityManager,
  id: string,
): Promise<void> {
  const pawn = await manager.findOneByOrFail(Pawn, { id });
  const payments = await findPayments(manager, [id]);
  const last = lastDay(pawn, payments);
  if (
    (payments[0] && payments[0].date < pawn.date) ||
    last > (pawn.closedOn ?? pawn.dueDate)
  ) {
    throw new BadRequestException(
      'A payment is before the pawn or after its due date',
      { errorCode: 'INVALID_PAWN_PAYMENT_DATE' },
    );
  }
  if (!debtOn(pawn, payments, last)) throw paymentCoversPawn();
}

const paymentCoversPawn = () =>
  new BadRequestException('Payments cover all that is owed: redeem the pawn', {
    errorCode: 'PAYMENT_COVERS_PAWN',
  });

function rejectWrongDueDate(error: unknown): never {
  if (violates(error, PAWN_DUE_DATE_CHECK)) {
    throw new BadRequestException('Due date is before the pawn date', {
      errorCode: 'INVALID_DUE_DATE',
    });
  }
  throw error;
}
