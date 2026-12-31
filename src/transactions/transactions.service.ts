import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import {
  attachmentNotFound,
  AttachmentsService,
} from '../attachments/attachments.service.js';
import { violates } from '../common/database-error.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import { Transaction, TRANSACTION_CATEGORY_KEY } from './transaction.entity.js';
import { uuidV7 } from './uuid-v7.js';

export const transactionNotFound = (): NotFoundException =>
  new NotFoundException('Transaction not found');

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    private readonly attachments: AttachmentsService,
  ) {}

  async create(
    userId: string,
    { type, amount, date, categoryId, description }: CreateTransactionDto,
  ): Promise<Transaction> {
    const id = uuidV7();
    await this.transactions
      .insert({
        id,
        userId,
        type,
        amount,
        date,
        categoryId: categoryId ?? null,
        description: description ?? null,
      })
      .catch(rejectWrongCategory);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    { type, categoryId, from, to, ...page }: ListTransactionsQueryDto,
  ): Promise<Page<Transaction>> {
    const query = this.transactions
      .createQueryBuilder('transaction')
      .leftJoinAndSelect('transaction.category', 'category')
      .leftJoinAndSelect('transaction.attachment', 'attachment')
      .where('transaction.userId = :userId', { userId });
    if (type) query.andWhere('transaction.type = :type', { type });
    if (categoryId) {
      query.andWhere('transaction.categoryId = :categoryId', { categoryId });
    }
    if (from) query.andWhere('transaction.date >= :from', { from });
    if (to) query.andWhere('transaction.date <= :to', { to });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<Transaction> {
    const transaction = await this.transactions.findOne({
      where: { id, userId },
      relations: { category: true, attachment: true },
    });
    if (!transaction) throw transactionNotFound();
    return transaction;
  }

  async update(
    userId: string,
    id: string,
    { type, amount, date, categoryId, description }: UpdateTransactionDto,
  ): Promise<Transaction> {
    // TypeORM leaves out the undefined ones.
    const changes = { type, amount, date, categoryId, description };
    if (Object.values(changes).some((value) => value !== undefined)) {
      const query = this.transactions
        .createQueryBuilder()
        .update()
        .set({
          ...changes,
          // A category is of one type, so another type leaves it behind.
          ...(type !== undefined &&
            categoryId === undefined && {
              categoryId: () =>
                'CASE WHEN "type" = :newType THEN "category_id" END',
            }),
        })
        .where({ id, userId })
        .setParameter('newType', type);
      await query.execute().catch(rejectWrongCategory);
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.transactions.delete({ id, userId });
    if (!affected) throw transactionNotFound();
    await this.attachments.purge();
  }

  async attach(
    userId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { transactionId: id },
      file,
      async (manager) => {
        const transaction = await manager.findOne(Transaction, {
          where: { id, userId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!transaction) throw transactionNotFound();
      },
    );
    return this.attachments.get({ transactionId: id });
  }

  async getAttachment(userId: string, id: string): Promise<Attachment> {
    const { attachment } = await this.get(userId, id);
    if (!attachment) throw attachmentNotFound();
    return attachment;
  }

  async detach(userId: string, id: string): Promise<void> {
    await this.get(userId, id);
    await this.attachments.detach({ transactionId: id });
  }
}

function rejectWrongCategory(error: unknown): never {
  if (violates(error, TRANSACTION_CATEGORY_KEY)) {
    throw new BadRequestException('Category not found for this type', {
      errorCode: 'INVALID_CATEGORY',
    });
  }
  throw error;
}
