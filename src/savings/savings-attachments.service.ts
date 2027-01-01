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
import { SavingsMovement } from './savings-movement.entity.js';
import { AccountType } from './savings-enums.js';
import { savingsMovementNotFound } from './savings-errors.js';
import { ofKind } from './savings-ledger.js';

/** The receipt of each movement. Every method checks who the account belongs to. */
@Injectable()
export class SavingsAttachmentsService {
  /** The accounts of `/bank-accounts`, and not the savings. */
  protected readonly isBank: boolean = false;

  constructor(
    @InjectRepository(SavingsMovement)
    private readonly movements: Repository<SavingsMovement>,
    private readonly attachments: AttachmentsService,
  ) {}

  async attach(
    userId: string,
    accountId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { savingsMovementId: id },
      file,
      this.lockMovement(userId, accountId, id),
    );
    return this.attachments.get({ savingsMovementId: id });
  }

  async get(
    userId: string,
    accountId: string,
    id: string,
  ): Promise<Attachment> {
    const exists = await this.movements.existsBy({
      id,
      accountId,
      account: { userId, ...ofKind(this.isBank) },
    });
    if (!exists) throw savingsMovementNotFound();
    return this.attachments.get({ savingsMovementId: id });
  }

  async detach(userId: string, accountId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { savingsMovementId: id },
      this.lockMovement(userId, accountId, id),
    );
  }

  /** Returns whether it was recorded too long ago to change. */
  private lockMovement(
    userId: string,
    accountId: string,
    id: string,
  ): LockOwner {
    return async (manager) => {
      const movement = await manager
        .createQueryBuilder(SavingsMovement, 'movement')
        .innerJoin('movement.account', 'account')
        .where('movement.id = :id', { id })
        .andWhere('account.id = :accountId', { accountId })
        .andWhere('account.userId = :userId', { userId })
        .andWhere('(account.type <> :savings) = :isBank', {
          savings: AccountType.Savings,
          isBank: this.isBank,
        })
        .setLock('pessimistic_write', undefined, ['movement'])
        .getOne();
      if (!movement) throw savingsMovementNotFound();
      return !(await manager.existsBy(SavingsMovement, {
        id,
        createdAt: isRecent(),
      }));
    };
  }
}
