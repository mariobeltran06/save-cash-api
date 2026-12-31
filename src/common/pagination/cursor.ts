import { BadRequestException } from '@nestjs/common';

/** The last row of a page, which the next page starts after. */
export interface CursorPosition {
  value: string;
  id: string;
}

export const invalidCursor = (): BadRequestException =>
  new BadRequestException('Invalid cursor', { errorCode: 'INVALID_CURSOR' });

/** `sort` names the order of the list, because a cursor only works in its own. */
export function encodeCursor(
  sort: string,
  { value, id }: CursorPosition,
): string {
  return Buffer.from(JSON.stringify([sort, value, id])).toString('base64url');
}

export function decodeCursor(sort: string, cursor: string): CursorPosition {
  let parts: unknown;
  try {
    parts = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    throw invalidCursor();
  }
  if (!Array.isArray(parts) || parts.length !== 3) throw invalidCursor();

  const [cursorSort, value, id] = parts as unknown[];
  if (
    cursorSort !== sort ||
    typeof value !== 'string' ||
    typeof id !== 'string'
  ) {
    throw invalidCursor();
  }
  return { value, id };
}
