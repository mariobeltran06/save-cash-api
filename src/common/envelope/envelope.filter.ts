import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import {
  envelopeFromException,
  ErrorEnvelope,
  errorEnvelope,
} from './envelope.js';

/** Gives every error the envelope, including the ones thrown outside handlers. */
@Catch()
export class EnvelopeFilter extends BaseExceptionFilter {
  private readonly log = new Logger(EnvelopeFilter.name);

  override catch(exception: unknown, host: ArgumentsHost): void {
    const envelope = this.toEnvelope(exception);
    super.catch(new HttpException(envelope, envelope.statusCode), host);
  }

  private toEnvelope(exception: unknown): ErrorEnvelope {
    if (exception instanceof HttpException) {
      return envelopeFromException(exception);
    }
    // Errors of Express middleware, such as a body over the size limit.
    if (this.isHttpError(exception)) {
      return errorEnvelope(
        exception.statusCode,
        this.getHttpErrorMessage(exception),
      );
    }
    // A bug or an outage: the cause goes to the log, never to the client.
    this.log.error(exception);
    return errorEnvelope(
      HttpStatus.INTERNAL_SERVER_ERROR,
      'Internal server error',
    );
  }
}
