import { encodeCursor } from './cursor.js';
import { byAmount, paginateList } from './paginate-list.js';

interface Total {
  name: string;
  amount: string;
}

const total = (name: string, amount: string): Total => ({ name, amount });
const TOTALS = [
  total('Ropa', '9.50'),
  total('Deuda', '-20.00'),
  total('Zapatos', '100.00'),
  total('Árboles', '9.50'),
  total('Casa', '-3.00'),
];

const read = (list: Total[], limit: number, cursor?: string) =>
  paginateList(list, { limit, cursor }, 'totals', ({ name, amount }) =>
    byAmount(amount, { id: name, name }),
  );

describe('paginateList', () => {
  it.each([1, 2, 5])('reads every item once, %i at a time', (limit) => {
    const names: string[] = [];
    let cursor: string | undefined;
    do {
      const { items, meta } = read(TOTALS, limit, cursor);
      names.push(...items.map(({ name }) => name));
      expect(meta.hasMore).toBe(meta.nextCursor !== null);
      cursor = meta.nextCursor ?? undefined;
    } while (cursor !== undefined && names.length < 10);

    // By amount, not by text; the equal ones, by name.
    expect(names).toEqual(['Zapatos', 'Árboles', 'Ropa', 'Casa', 'Deuda']);
  });

  it('goes on from the same place when the last item is gone', () => {
    const { meta } = read(TOTALS, 2);
    const left = TOTALS.filter(({ name }) => name !== 'Árboles');

    const { items } = read(left, 1, meta.nextCursor ?? undefined);

    expect(items).toEqual([total('Ropa', '9.50')]);
  });

  it('answers an empty list', () => {
    expect(read([], 20)).toEqual({
      items: [],
      meta: { limit: 20, nextCursor: null, hasMore: false },
    });
  });

  it.each([
    ['of another list', encodeCursor('others DESC', { value: '1', id: '' })],
    ['without a number', encodeCursor('totals DESC', { value: 'x', id: '' })],
  ])('rejects a cursor %s', (_, cursor) => {
    expect(() => read(TOTALS, 1, cursor)).toThrow(
      expect.objectContaining({ status: 400, errorCode: 'INVALID_CURSOR' }),
    );
  });
});
