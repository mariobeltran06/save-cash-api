import {
  BadRequestException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { envelopeFromException, successEnvelope } from './envelope.js';

describe('envelope', () => {
  it('turns missing data into null and keeps falsy values', () => {
    expect(successEnvelope(200, undefined).data).toBeNull();
    expect(successEnvelope(200, 0).data).toBe(0);
    expect(successEnvelope(200, []).data).toEqual([]);
  });

  it.each([
    [new NotFoundException('No such expense'), 'No such expense', 'NOT_FOUND'],
    [new NotFoundException(), 'Not Found', 'NOT_FOUND'],
    [new HttpException('Slow down', 429), 'Slow down', 'TOO_MANY_REQUESTS'],
    [
      new BadRequestException('No', { errorCode: 'over_budget' }),
      'No',
      'OVER_BUDGET',
    ],
    [new HttpException({}, 499), 'Unknown status', 'HTTP_ERROR'],
  ])('maps %s', (exception, message, code) => {
    expect(envelopeFromException(exception)).toEqual({
      success: false,
      statusCode: exception.getStatus(),
      message,
      data: null,
      meta: null,
      error: { code, details: [] },
    });
  });

  it('lists every validation problem', () => {
    const exception = new BadRequestException(['a is wrong', 'b is wrong']);

    expect(envelopeFromException(exception)).toMatchObject({
      message: 'Validation failed',
      error: {
        code: 'VALIDATION_ERROR',
        details: ['a is wrong', 'b is wrong'],
      },
    });
  });

  it('names what is down without its internal message', () => {
    const exception = new ServiceUnavailableException({
      status: 'error',
      error: { database: { status: 'down', message: 'connect 10.0.0.5' } },
    });

    expect(envelopeFromException(exception)).toMatchObject({
      message: 'Service Unavailable',
      error: { code: 'SERVICE_UNAVAILABLE', details: ['database is down'] },
    });
  });
});
