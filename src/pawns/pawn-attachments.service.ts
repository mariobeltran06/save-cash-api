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
import { PawnPayment } from './pawn-payment.entity.js';
import { PawnStatus } from './pawn-status.js';
import { pawnPaymentNotFound } from './pawns.service.js';

/** The receipt of each payment. Every method checks who the pawn belongs to. */
@Injectable()
export class PawnAttachmentsService {
  constructor(
    @InjectRepository(PawnPayment)
    private readonly payments: Repository<PawnPayment>,
    private readonly attachments: AttachmentsService,
  ) {}

  async attach(
    userId: string,
    pawnId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { pawnPaymentId: id },
      file,
      lockPayment(userId, pawnId, id),
    );
    return this.attachments.get({ pawnPaymentId: id });
  }

  async get(userId: string, pawnId: string, id: string): Promise<Attachment> {
    const exists = await this.payments.existsBy({
      id,
      pawnId,
      pawn: { userId },
    });
    if (!exists) throw pawnPaymentNotFound();
    return this.attachments.get({ pawnPaymentId: id });
  }

  async detach(userId: string, pawnId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { pawnPaymentId: id },
      lockPayment(userId, pawnId, id),
    );
  }
}

/**
 * Returns whether it's too old to change: like the payments, only once the pawn
 * is closed.
 */
const lockPayment =
  (userId: string, pawnId: string, id: string): LockOwner =>
  async (manager) => {
    const payment = await manager
      .createQueryBuilder(PawnPayment, 'payment')
      .innerJoinAndSelect('payment.pawn', 'pawn')
      .where('payment.id = :id', { id })
      .andWhere('pawn.id = :pawnId', { pawnId })
      .andWhere('pawn.userId = :userId', { userId })
      .setLock('pessimistic_write', undefined, ['payment'])
      .getOne();
    if (!payment) throw pawnPaymentNotFound();
    if (payment.pawn.status === PawnStatus.Active) return false;
    return !(await manager.existsBy(PawnPayment, {
      id,
      createdAt: isRecent(),
    }));
  };
