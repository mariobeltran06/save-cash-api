import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { PageMeta } from '../pagination/page.js';

export interface EnvelopeError {
  /** Stable and in capitals, for clients to branch on: `NOT_FOUND`. */
  code: string;
  /** One line per problem, such as each invalid field. */
  details: string[];
}

interface EnvelopeBase {
  statusCode: number;
  message: string;
}

export interface SuccessEnvelope<T> extends EnvelopeBase {
  success: true;
  data: T | null;
  /** Only in paginated lists. */
  meta: PageMeta | null;
  error: null;
}

export interface ErrorEnvelope extends EnvelopeBase {
  success: false;
  data: null;
  meta: null;
  error: EnvelopeError;
}

/** The body of every response. The six keys are always present. */
export type Envelope<T> = SuccessEnvelope<T> | ErrorEnvelope;

export function successEnvelope<T>(
  statusCode: number,
  data: T | null | undefined,
  meta: PageMeta | null = null,
): SuccessEnvelope<T> {
  return {
    success: true,
    statusCode,
    message: reasonPhrase(statusCode),
    data: data ?? null,
    meta,
    error: null,
  };
}

export function errorEnvelope(
  statusCode: number,
  message: string,
  { code, details = [] }: Partial<EnvelopeError> = {},
): ErrorEnvelope {
  return {
    success: false,
    statusCode,
    message,
    data: null,
    meta: null,
    error: {
      code: (code ?? HttpStatus[statusCode] ?? 'HTTP_ERROR').toUpperCase(),
      details,
    },
  };
}

/** Reads the body shapes that Nest and its packages give to exceptions. */
export function envelopeFromException(exception: HttpException): ErrorEnvelope {
  const status = exception.getStatus();
  const body = exception.getResponse();
  if (typeof body === 'string') {
    return errorEnvelope(status, body, { code: exception.errorCode });
  }

  const { message, error } = body as { message?: unknown; error?: unknown };
  if (Array.isArray(message)) {
    return errorEnvelope(status, 'Validation failed', {
      code: exception.errorCode ?? 'VALIDATION_ERROR',
      details: message.map(String),
    });
  }
  // A failed health check: `error` holds the indicators that are down. Only
  // their names go out, because their messages can reveal internal hosts.
  if (typeof error === 'object' && error !== null) {
    return errorEnvelope(status, reasonPhrase(status), {
      details: Object.keys(error).map((name) => `${name} is down`),
    });
  }
  return errorEnvelope(
    status,
    typeof message === 'string' ? message : reasonPhrase(status),
    { code: exception.errorCode },
  );
}

function reasonPhrase(statusCode: number): string {
  return STATUS_CODES[statusCode] ?? 'Unknown status';
}
