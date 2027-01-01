import { toCents } from '../money.js';
import { decodeCursor, encodeCursor, invalidCursor } from './cursor.js';
import { PageQueryDto } from './page-query.dto.js';
import { PageMeta } from './page.js';

/** Where an item goes: by number, and then by a text that no other one has. */
export interface ListPosition {
  /** "12", or an amount with its 2 decimals. All the items use the same. */
  value: string;
  id: string;
}

const NUMBER = /^-?\d+(\.\d{2})?$/;

/**
 * Sorts a list that is already in memory and takes one page of it, for lists
 * that are worked out instead of read. Anything else uses `paginate()`. `name`
 * tells the list apart, because a cursor only works in its own.
 */
export function paginateList<T>(
  list: T[],
  { limit, cursor }: PageQueryDto,
  name: string,
  positionOf: (item: T) => ListPosition,
  direction: 'ASC' | 'DESC' = 'DESC',
): { items: T[]; meta: PageMeta } {
  const sort = `${name} ${direction}`;
  const compare = (a: ListPosition, b: ListPosition): number => {
    const difference = toCents(a.value) - toCents(b.value);
    if (difference === 0n) return a.id.localeCompare(b.id, 'es');
    return difference > 0n === (direction === 'ASC') ? 1 : -1;
  };

  let rows = list
    .map((item) => ({ item, position: positionOf(item) }))
    .sort((a, b) => compare(a.position, b.position));
  if (cursor !== undefined) {
    const after = decodeCursor(sort, cursor);
    // A cursor changed by hand.
    if (!NUMBER.test(after.value)) throw invalidCursor();
    rows = rows.filter(({ position }) => compare(position, after) > 0);
  }

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const hasMore = rows.length > limit;
  return {
    items: page.map(({ item }) => item),
    meta: {
      limit,
      nextCursor: hasMore && last ? encodeCursor(sort, last.position) : null,
      hasMore,
    },
  };
}

/** From the highest amount to the lowest; the equal ones, by name. */
export const byAmount = (
  amount: string,
  group: { id: string; name: string } | null,
): ListPosition => ({
  value: amount,
  id: group ? `${group.name} ${group.id}` : '',
});
