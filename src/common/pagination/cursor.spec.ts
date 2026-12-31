import { decodeCursor, encodeCursor } from './cursor.js';

const encode = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('cursor', () => {
  it('gives back the position it was made from', () => {
    const position = { value: '2026-01-15 10:00:00.123456+00', id: 'ñ-1' };

    expect(
      decodeCursor('date DESC', encodeCursor('date DESC', position)),
    ).toEqual(position);
  });

  it.each([
    ['empty', ''],
    ['not JSON', 'abc'],
    ['not a list', encode({ value: 'a' })],
    ['incomplete', encode(['date DESC', 'a'])],
    ['of another type', encode(['date DESC', 1, 'b'])],
    ['of another order', encode(['date ASC', 'a', 'b'])],
  ])('rejects a cursor that is %s', (_, cursor) => {
    expect(() => decodeCursor('date DESC', cursor)).toThrow(
      expect.objectContaining({ status: 400, errorCode: 'INVALID_CURSOR' }),
    );
  });
});
