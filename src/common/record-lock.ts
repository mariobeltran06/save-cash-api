import { ConflictException, HttpStatus } from '@nestjs/common';
import { FindOperator, Raw } from 'typeorm';
import { ApiError, ErrorExample } from './openapi/api-error.decorator.js';

/** For `createdAt`: recorded less than 3 months ago, by the database's clock. */
export const isRecent = (): FindOperator<Date> =>
  Raw(
    (column) => `${column} > now() - INTERVAL '3 months'`,
  ) as FindOperator<Date>;

const MESSAGE = 'Records older than 3 months cannot be changed or deleted';
const CODE = 'RECORD_LOCKED';

export const recordLocked = (): ConflictException =>
  new ConflictException(MESSAGE, { errorCode: CODE });

export const ApiRecordLock = (
  description: string,
  ...otherExamples: ErrorExample[]
): MethodDecorator =>
  ApiError(HttpStatus.CONFLICT, description, [
    {
      summary: 'Pasaron más de 3 meses desde que se registró',
      message: MESSAGE,
      code: CODE,
    },
    ...otherExamples,
  ]);
