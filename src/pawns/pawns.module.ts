import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { PawnAttachmentsController } from './pawn-attachments.controller.js';
import { PawnAttachmentsService } from './pawn-attachments.service.js';
import { PawnPayment } from './pawn-payment.entity.js';
import { Pawn } from './pawn.entity.js';
import { PawnsController } from './pawns.controller.js';
import { PawnsService } from './pawns.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Pawn, PawnPayment]), AttachmentsModule],
  controllers: [PawnsController, PawnAttachmentsController],
  providers: [PawnsService, PawnAttachmentsService],
})
export class PawnsModule {}
