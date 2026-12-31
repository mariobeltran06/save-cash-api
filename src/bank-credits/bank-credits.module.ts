import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { BankCreditPayment } from './bank-credit-payment.entity.js';
import { BankCredit } from './bank-credit.entity.js';
import { BankCreditsController } from './bank-credits.controller.js';
import { BankCreditsService } from './bank-credits.service.js';
import { CreditAttachmentsController } from './credit-attachments.controller.js';
import { CreditAttachmentsService } from './credit-attachments.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([BankCredit, BankCreditPayment]),
    AttachmentsModule,
  ],
  controllers: [BankCreditsController, CreditAttachmentsController],
  providers: [BankCreditsService, CreditAttachmentsService],
})
export class BankCreditsModule {}
