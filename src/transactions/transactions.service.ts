import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import { Transaction } from './transaction.entity.js';
import { uuidV7 } from './uuid-v7.js';

export const transactionNotFound = (): NotFoundException =>
  new NotFoundException('Transaction not found');

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
  ) {}

  async create(
    userId: string,
    { type, amount, date, description }: CreateTransactionDto,
  ): Promise<Transaction> {
    const id = uuidV7();
    await this.transactions.insert({
      id,
      userId,
      type,
      amount,
      date,
      description: description ?? null,
    });
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    { type, from, to, ...page }: ListTransactionsQueryDto,
  ): Promise<Page<Transaction>> {
    const query = this.transactions
      .createQueryBuilder('transaction')
      .where('transaction.userId = :userId', { userId });
    if (type) query.andWhere('transaction.type = :type', { type });
    if (from) query.andWhere('transaction.date >= :from', { from });
    if (to) query.andWhere('transaction.date <= :to', { to });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<Transaction> {
    const transaction = await this.transactions.findOneBy({ id, userId });
    if (!transaction) throw transactionNotFound();
    return transaction;
  }

  async update(
    userId: string,
    id: string,
    { type, amount, date, description }: UpdateTransactionDto,
  ): Promise<Transaction> {
    // TypeORM leaves out the undefined ones.
    const changes = { type, amount, date, description };
    if (Object.values(changes).some((value) => value !== undefined)) {
      await this.transactions.update({ id, userId }, changes);
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.transactions.delete({ id, userId });
    if (!affected) throw transactionNotFound();
  }
}
