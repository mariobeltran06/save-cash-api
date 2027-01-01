import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Response as ExpressResponse } from 'express';
import { map, Observable } from 'rxjs';
import { Page, PageWithTotals } from '../pagination/page.js';
import { successEnvelope } from './envelope.js';

/** Wraps what every handler returns. File downloads go out as they are. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<ExpressResponse>();
    return next.handle().pipe(
      map((data: unknown) => {
        if (data instanceof StreamableFile) return data;
        if (data instanceof Page) {
          return successEnvelope(response.statusCode, data.items, data.meta);
        }
        return data instanceof PageWithTotals
          ? successEnvelope(response.statusCode, data.data, data.meta)
          : successEnvelope(response.statusCode, data);
      }),
    );
  }
}
