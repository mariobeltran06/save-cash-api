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
import { isPaid } from './credit-ledger.js';
import { BankCreditPayment } from './bank-credit-payment.entity.js';
import { ofKind, paymentNotFound } from './credits.service.js';

/** The receipt of each payment. Every method checks who the credit belongs to. */
@Injectable()
export class CreditAttachmentsService {
  protected readonly isExtraFinancing: boolean = false;

  constructor(
    @InjectRepository(BankCreditPayment)
    private readonly payments: Repository<BankCreditPayment>,
    private readonly attachments: AttachmentsService,
  ) {}

  async attach(
    userId: string,
    creditId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { bankCreditPaymentId: id },
      file,
      this.lockPayment(userId, creditId, id),
    );
    return this.attachments.get({ bankCreditPaymentId: id });
  }

  async get(userId: string, creditId: string, id: string): Promise<Attachment> {
    const exists = await this.payments.existsBy({
      id,
      creditId,
      credit: { userId, ...ofKind(this.isExtraFinancing) },
    });
    if (!exists) throw paymentNotFound();
    return this.attachments.get({ bankCreditPaymentId: id });
  }

  async detach(userId: string, creditId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { bankCreditPaymentId: id },
      this.lockPayment(userId, creditId, id),
    );
  }

  /**
   * Returns whether it's too old to change: like the payments, only once the credit
   * is paid in full.
   */
  private lockPayment(userId: string, creditId: string, id: string): LockOwner {
    return async (manager) => {
      const payment = await manager
        .createQueryBuilder(BankCreditPayment, 'payment')
        .innerJoinAndSelect('payment.credit', 'credit')
        .where('payment.id = :id', { id })
        .andWhere('credit.id = :creditId', { creditId })
        .andWhere('credit.userId = :userId', { userId })
        .andWhere('(credit.creditCardId IS NOT NULL) = :isExtraFinancing', {
          isExtraFinancing: this.isExtraFinancing,
        })
        .setLock('pessimistic_write', undefined, ['payment'])
        .getOne();
      if (!payment) throw paymentNotFound();
      if (!isPaid(payment.credit)) return false;
      return !(await manager.existsBy(BankCreditPayment, {
        id,
        createdAt: isRecent(),
      }));
    };
  }
}
