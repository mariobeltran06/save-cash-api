import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { SavingsAccount } from './savings-account.entity.js';
import { SavingsAttachmentsController } from './savings-attachments.controller.js';
import { SavingsAttachmentsService } from './savings-attachments.service.js';
import { SavingsMovement } from './savings-movement.entity.js';
import { SavingsController } from './savings.controller.js';
import { SavingsService } from './savings.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SavingsAccount, SavingsMovement]),
    AttachmentsModule,
  ],
  controllers: [SavingsController, SavingsAttachmentsController],
  providers: [SavingsService, SavingsAttachmentsService],
})
export class SavingsModule {}
