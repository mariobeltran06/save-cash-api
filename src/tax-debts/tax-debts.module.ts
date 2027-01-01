import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { TaxDebtAttachmentsController } from './tax-debt-attachments.controller.js';
import { TaxDebtAttachmentsService } from './tax-debt-attachments.service.js';
import { TaxDebtsController } from './tax-debts.controller.js';
import { TaxDebtsService } from './tax-debts.service.js';

/** Tax debts are rows of `bank_credits` that say if they have an amnesty. */
@Module({
  imports: [
    TypeOrmModule.forFeature([BankCredit, BankCreditPayment]),
    AttachmentsModule,
  ],
  controllers: [TaxDebtsController, TaxDebtAttachmentsController],
  providers: [TaxDebtsService, TaxDebtAttachmentsService],
})
export class TaxDebtsModule {}
