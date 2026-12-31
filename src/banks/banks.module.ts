import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bank } from './bank.entity.js';
import { BanksController } from './banks.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([Bank])],
  controllers: [BanksController],
})
export class BanksModule {}
