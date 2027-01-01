import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RecordDueInterceptor } from './record-due.interceptor.js';
import { RecurringTransaction } from './recurring-transaction.entity.js';
import { RecurringTransactionsController } from './recurring-transactions.controller.js';
import { RecurringTransactionsService } from './recurring-transactions.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([RecurringTransaction])],
  controllers: [RecurringTransactionsController],
  providers: [
    RecurringTransactionsService,
    { provide: APP_INTERCEPTOR, useClass: RecordDueInterceptor },
  ],
})
export class RecurringTransactionsModule {}
