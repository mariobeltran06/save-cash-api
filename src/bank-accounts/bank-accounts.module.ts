import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { SavingsAccount } from '../savings/savings-account.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { BankAccountAttachmentsController } from './bank-account-attachments.controller.js';
import { BankAccountsController } from './bank-accounts.controller.js';
import {
  BankAccountAttachmentsService,
  BankAccountsService,
} from './bank-accounts.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SavingsAccount, SavingsMovement]),
    AttachmentsModule,
  ],
  controllers: [BankAccountsController, BankAccountAttachmentsController],
  providers: [BankAccountsService, BankAccountAttachmentsService],
})
export class BankAccountsModule {}
