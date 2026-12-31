import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { ExtraFinancingsController } from './extra-financings.controller.js';
import { ExtraFinancingsService } from './extra-financings.service.js';
import { FinancingAttachmentsController } from './financing-attachments.controller.js';
import { FinancingAttachmentsService } from './financing-attachments.service.js';

/** Extra financings are rows of `bank_credits` that belong to a credit card. */
@Module({
  imports: [
    TypeOrmModule.forFeature([BankCredit, BankCreditPayment]),
    AttachmentsModule,
  ],
  controllers: [ExtraFinancingsController, FinancingAttachmentsController],
  providers: [ExtraFinancingsService, FinancingAttachmentsService],
})
export class ExtraFinancingsModule {}
