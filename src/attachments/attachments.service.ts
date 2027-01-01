import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StorageDisk, StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import { recordLocked } from '../common/record-lock.js';
import { attachmentName } from './attachment-name.js';
import { Attachment } from './attachment.entity.js';

/**
 * Locks the owner's row, or throws if it doesn't exist. Returns whether it's too
 * old to change.
 */
export type LockOwner = (manager: EntityManager) => Promise<boolean>;

export type AttachmentOwner =
  | { transactionId: string }
  | { loanMovementId: string }
  | { bankCreditPaymentId: string }
  | { creditCardPaymentId: string }
  | { pawnPaymentId: string }
  | { savingsMovementId: string };

const NO_OWNER = {
  transactionId: null,
  loanMovementId: null,
  bankCreditPaymentId: null,
  creditCardPaymentId: null,
  pawnPaymentId: null,
  savingsMovementId: null,
};
const PURGE_LIMIT = 100;

export const attachmentNotFound = (): NotFoundException =>
  new NotFoundException('Attachment not found');

/** It knows nothing about users: check who the owner belongs to before. */
@Injectable()
export class AttachmentsService {
  private readonly log = new Logger(AttachmentsService.name);

  constructor(
    @InjectRepository(Attachment)
    private readonly attachments: Repository<Attachment>,
    private readonly disk: StorageDisk,
  ) {}

  /**
   * Gives an already stored file to its owner, in place of the one it had. An
   * old owner can get its first file, but not another one.
   */
  async attach(
    owner: AttachmentOwner,
    { key, originalname, contentType, size }: StoredUpload,
    lockOwner: LockOwner,
  ): Promise<void> {
    try {
      await this.attachments.manager.transaction(async (manager) => {
        await checkChange(manager, owner, lockOwner);
        await manager.update(Attachment, owner, NO_OWNER);
        await manager.insert(Attachment, {
          ...owner,
          key,
          name: attachmentName(originalname, contentType),
          contentType,
          size,
        });
      });
    } catch (error) {
      await this.disk.delete(key).catch((cause: unknown) => {
        this.log.error(`Could not delete the unused file ${key}`, cause);
      });
      throw error;
    }
    await this.purge();
  }

  async get(owner: AttachmentOwner): Promise<Attachment> {
    const attachment = await this.attachments.findOneBy(owner);
    if (!attachment) throw attachmentNotFound();
    return attachment;
  }

  /** The attachments of those owners, by the owner's id. */
  async ofOwners(
    owner:
      | 'loanMovementId'
      | 'bankCreditPaymentId'
      | 'creditCardPaymentId'
      | 'pawnPaymentId'
      | 'savingsMovementId',
    ids: string[],
  ): Promise<Map<string, Attachment>> {
    const found = await this.attachments.findBy({ [owner]: In(ids) });
    return new Map(found.map((item) => [String(item[owner]), item]));
  }

  async detach(owner: AttachmentOwner, lockOwner: LockOwner): Promise<void> {
    await this.attachments.manager.transaction(async (manager) => {
      await checkChange(manager, owner, lockOwner);
      const { affected } = await manager.update(Attachment, owner, NO_OWNER);
      if (!affected) throw attachmentNotFound();
    });
    await this.purge();
  }

  /**
   * Deletes the files that were left with no owner. Call it after deleting
   * something that can have attachments. If the storage fails, the rows stay
   * and the next call tries again, so it never fails the request.
   */
  async purge(): Promise<void> {
    try {
      await this.attachments.manager.transaction(async (manager) => {
        const ownerless = await manager.find(Attachment, {
          where: {
            transactionId: IsNull(),
            loanMovementId: IsNull(),
            bankCreditPaymentId: IsNull(),
            creditCardPaymentId: IsNull(),
            pawnPaymentId: IsNull(),
            savingsMovementId: IsNull(),
          },
          take: PURGE_LIMIT,
          lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
        });
        if (ownerless.length === 0) return;
        const keys = ownerless.map(({ key }) => key);
        await this.disk.delete(keys);
        await manager.delete(Attachment, { key: In(keys) });
      });
    } catch (error) {
      this.log.error('Could not delete the files with no owner', error);
    }
  }
}

async function checkChange(
  manager: EntityManager,
  owner: AttachmentOwner,
  lockOwner: LockOwner,
): Promise<void> {
  const isOld = await lockOwner(manager);
  if (isOld && (await manager.existsBy(Attachment, owner))) {
    throw recordLocked();
  }
}
