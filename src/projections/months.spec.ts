import { pageOfMonths } from './months.js';

describe('pageOfMonths', () => {
  const rows = [{ month: '2026-02' }, { month: '2026-03' }];

  it('goes on from the last month of the page before', () => {
    const first = pageOfMonths(rows, { limit: 1 }, 'savings');
    const cursor = first.meta.nextCursor ?? '';

    expect(first.items).toEqual([rows[0]]);
    expect(pageOfMonths(rows, { limit: 1, cursor }, 'savings')).toEqual({
      items: [rows[1]],
      meta: { limit: 1, nextCursor: null, hasMore: false },
    });
  });

  it('has an empty page without months', () => {
    expect(pageOfMonths([], { limit: 1 }, 'savings').items).toEqual([]);
  });
});
