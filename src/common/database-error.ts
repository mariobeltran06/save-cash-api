import { QueryFailedError } from 'typeorm';

/** Whether PostgreSQL rejected a query because of that constraint or index. */
export const violates = (error: unknown, constraint: string): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { constraint?: string }).constraint === constraint;
