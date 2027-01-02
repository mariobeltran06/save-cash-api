import { Module } from '@nestjs/common';
import { UpcomingPaymentsController } from './upcoming-payments.controller.js';
import { UpcomingPaymentsService } from './upcoming-payments.service.js';

/** Like the projections, it reads the tables of the other modules. */
@Module({
  controllers: [UpcomingPaymentsController],
  providers: [UpcomingPaymentsService],
})
export class UpcomingPaymentsModule {}
