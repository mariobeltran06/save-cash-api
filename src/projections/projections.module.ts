import { Module } from '@nestjs/common';
import { DebtsProjectionService } from './debts-projection.service.js';
import { ProjectionsController } from './projections.controller.js';
import { ProjectionsService } from './projections.service.js';
import { WealthProjectionsService } from './wealth-projections.service.js';

/** Its queries go over the tables of the other modules, and it has none. */
@Module({
  controllers: [ProjectionsController],
  providers: [
    ProjectionsService,
    WealthProjectionsService,
    DebtsProjectionService,
  ],
})
export class ProjectionsModule {}
