import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TermDeposit } from './term-deposit.entity.js';
import { TermDepositsController } from './term-deposits.controller.js';
import { TermDepositsService } from './term-deposits.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([TermDeposit])],
  controllers: [TermDepositsController],
  providers: [TermDepositsService],
})
export class TermDepositsModule {}
