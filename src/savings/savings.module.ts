import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { SavingsAccount } from './savings-account.entity.js';
import { SavingsAttachmentsController } from './savings-attachments.controller.js';
import { SavingsAttachmentsService } from './savings-attachments.service.js';
import { SavingsGoal } from './savings-goal.entity.js';
import { SavingsGoalsController } from './savings-goals.controller.js';
import { SavingsGoalsService } from './savings-goals.service.js';
import { SavingsMovement } from './savings-movement.entity.js';
import { SavingsController } from './savings.controller.js';
import { SavingsService } from './savings.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SavingsAccount, SavingsMovement, SavingsGoal]),
    AttachmentsModule,
  ],
  controllers: [
    SavingsController,
    SavingsAttachmentsController,
    SavingsGoalsController,
  ],
  providers: [SavingsService, SavingsAttachmentsService, SavingsGoalsService],
})
export class SavingsModule {}
