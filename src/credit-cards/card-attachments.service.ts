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
import { CreditCardPayment } from './credit-card-payment.entity.js';
import { cardPaymentNotFound } from './credit-cards.service.js';

/** The receipt of each payment. Every method checks who the card belongs to. */
@Injectable()
export class CardAttachmentsService {
  constructor(
    @InjectRepository(CreditCardPayment)
    private readonly payments: Repository<CreditCardPayment>,
    private readonly attachments: AttachmentsService,
  ) {}

  async attach(
    userId: string,
    cardId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { creditCardPaymentId: id },
      file,
      lockPayment(userId, cardId, id),
    );
    return this.attachments.get({ creditCardPaymentId: id });
  }

  async get(userId: string, cardId: string, id: string): Promise<Attachment> {
    const exists = await this.payments.existsBy({
      id,
      cardId,
      card: { userId },
    });
    if (!exists) throw cardPaymentNotFound();
    return this.attachments.get({ creditCardPaymentId: id });
  }

  async detach(userId: string, cardId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { creditCardPaymentId: id },
      lockPayment(userId, cardId, id),
    );
  }
}

/** Returns whether it was recorded too long ago to change. */
const lockPayment =
  (userId: string, cardId: string, id: string): LockOwner =>
  async (manager) => {
    const payment = await manager
      .createQueryBuilder(CreditCardPayment, 'payment')
      .innerJoin('payment.card', 'card')
      .where('payment.id = :id', { id })
      .andWhere('card.id = :cardId', { cardId })
      .andWhere('card.userId = :userId', { userId })
      .setLock('pessimistic_write', undefined, ['payment'])
      .getOne();
    if (!payment) throw cardPaymentNotFound();
    return !(await manager.existsBy(CreditCardPayment, {
      id,
      createdAt: isRecent(),
    }));
  };
