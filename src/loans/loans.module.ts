import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { LoanAttachmentsController } from './loan-attachments.controller.js';
import { LoanAttachmentsService } from './loan-attachments.service.js';
import { LoanMovement } from './loan-movement.entity.js';
import { Loan } from './loan.entity.js';
import { LoansController } from './loans.controller.js';
import { LoansService } from './loans.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Loan, LoanMovement]), AttachmentsModule],
  controllers: [LoansController, LoanAttachmentsController],
  providers: [LoansService, LoanAttachmentsService],
})
export class LoansModule {}
