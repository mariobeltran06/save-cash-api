import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { EntityManager } from 'typeorm';
import type { User } from '../users/user.entity.js';
import { recordDue } from './record-due.js';

/** So that every module sees the recurring expenses and incomes until today. */
@Injectable()
export class RecordDueInterceptor implements NestInterceptor {
  private readonly log = new Logger(RecordDueInterceptor.name);

  constructor(private readonly manager: EntityManager) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const { user } = context
      .switchToHttp()
      .getRequest<Request & { user?: User | null }>();
    if (user) {
      // It's undone whole and the next request tries again, so a failure here
      // must not keep the user out of everything else.
      await recordDue(this.manager, user.id).catch((error: unknown) => {
        this.log.error(error);
      });
    }
    return next.handle();
  }
}
