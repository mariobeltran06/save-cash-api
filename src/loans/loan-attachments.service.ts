import { Injectable } from '@nestjs/common';
import { StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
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
      async (manager) => {
        const movement = await manager
          .createQueryBuilder(LoanMovement, 'movement')
          .innerJoin('movement.loan', 'loan')
          .where('movement.id = :id', { id })
          .andWhere('loan.id = :loanId', { loanId })
          .andWhere('loan.userId = :userId', { userId })
          .setLock('pessimistic_write', undefined, ['movement'])
          .getOne();
        if (!movement) throw movementNotFound();
      },
    );
    return this.attachments.get({ loanMovementId: id });
  }

  async get(userId: string, loanId: string, id: string): Promise<Attachment> {
    await this.getMovement(userId, loanId, id);
    return this.attachments.get({ loanMovementId: id });
  }

  async detach(userId: string, loanId: string, id: string): Promise<void> {
    await this.getMovement(userId, loanId, id);
    await this.attachments.detach({ loanMovementId: id });
  }

  private async getMovement(
    userId: string,
    loanId: string,
    id: string,
  ): Promise<LoanMovement> {
    const movement = await this.movements.findOneBy({
      id,
      loanId,
      loan: { userId },
    });
    if (!movement) throw movementNotFound();
    return movement;
  }
}
