import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { CardAttachmentsController } from './card-attachments.controller.js';
import { CardAttachmentsService } from './card-attachments.service.js';
import { CreditCardPayment } from './credit-card-payment.entity.js';
import { CreditCardReward } from './credit-card-reward.entity.js';
import { CreditCard } from './credit-card.entity.js';
import { CreditCardsController } from './credit-cards.controller.js';
import { CreditCardsService } from './credit-cards.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([CreditCard, CreditCardPayment, CreditCardReward]),
    AttachmentsModule,
  ],
  controllers: [CreditCardsController, CardAttachmentsController],
  providers: [CreditCardsService, CardAttachmentsService],
})
export class CreditCardsModule {}
