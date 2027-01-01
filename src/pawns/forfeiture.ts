import { EntityManager, LessThan } from 'typeorm';
import { today } from '../common/today.js';
import { TransactionType } from '../transactions/transaction-type.js';
import { Transaction } from '../transactions/transaction.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { PawnStatus } from './pawn-status.js';
import { Pawn } from './pawn.entity.js';

/**
 * Gives up the user's pawns whose due date has passed, on that date. Call it
 * before reading pawns or incomes: that way it needs no scheduled job, and
 * what the user sees is never late.
 */
export async function forfeitLapsed(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  const lapsed = {
    userId,
    status: PawnStatus.Active,
    dueDate: LessThan(today()),
  };
  if (!(await manager.existsBy(Pawn, lapsed))) return;
  await manager.transaction(async (transaction) => {
    // The lock leaves out the ones that another request gave up meanwhile.
    const pawns = await transaction.find(Pawn, {
      where: lapsed,
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const pawn of pawns) await forfeit(transaction, pawn, pawn.dueDate);
  });
}

/**
 * The money stops counting on the day it was received, in the summary, and
 * counts on this one as an income: never twice. The pawn must be locked.
 */
export async function forfeit(
  manager: EntityManager,
  { id, userId, item, amount, affectsBalance }: Pawn,
  date: string,
): Promise<void> {
  await manager.update(
    Pawn,
    { id },
    {
      status: PawnStatus.Forfeited,
      closedOn: date,
      closedAt: () => 'now()',
    },
  );
  if (!affectsBalance) return;
  await manager.insert(Transaction, {
    id: uuidV7(),
    userId,
    pawnId: id,
    type: TransactionType.Income,
    amount,
    date,
    description: `Empeño no recuperado: ${item}`,
  });
}
