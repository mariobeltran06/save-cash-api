import { Injectable } from '@nestjs/common';
import { StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import {
  AttachmentsService,
  LockOwner,
} from '../attachments/attachments.service.js';
import { isRecent } from '../common/record-lock.js';
import { isPaid } from './loan-ledger.js';
import { LoanMovement } from './loan-movement.entity.js';
import { movementNotFound } from './loans.service.js';

/** The receipt of each payment. Every method checks who the loan belongs to. */
@Injectable()
export class LoanAttachmentsService {
  constructor(
    @InjectRepository(LoanMovement)
    private readonly movements: Repository<LoanMovement>,
    private readonly attachments: AttachmentsService,
  ) {}

  async attach(
    userId: string,
    loanId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { loanMovementId: id },
      file,
      lockMovement(userId, loanId, id),
    );
    return this.attachments.get({ loanMovementId: id });
  }

  async get(userId: string, loanId: string, id: string): Promise<Attachment> {
    const exists = await this.movements.existsBy({
      id,
      loanId,
      loan: { userId },
    });
    if (!exists) throw movementNotFound();
    return this.attachments.get({ loanMovementId: id });
  }

  async detach(userId: string, loanId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { loanMovementId: id },
      lockMovement(userId, loanId, id),
    );
  }
}

/**
 * Returns whether it's too old to change: like the payments, only once the loan
 * is paid in full.
 */
const lockMovement =
  (userId: string, loanId: string, id: string): LockOwner =>
  async (manager) => {
    const movement = await manager
      .createQueryBuilder(LoanMovement, 'movement')
      .innerJoinAndSelect('movement.loan', 'loan')
      .where('movement.id = :id', { id })
      .andWhere('loan.id = :loanId', { loanId })
      .andWhere('loan.userId = :userId', { userId })
      .setLock('pessimistic_write', undefined, ['movement'])
      .getOne();
    if (!movement) throw movementNotFound();
    if (!isPaid(movement.loan)) return false;
    return !(await manager.existsBy(LoanMovement, {
      id,
      createdAt: isRecent(),
    }));
  };
