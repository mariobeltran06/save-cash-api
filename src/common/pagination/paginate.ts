import { ObjectLiteral, QueryFailedError, SelectQueryBuilder } from 'typeorm';
import {
  CursorPosition,
  decodeCursor,
  encodeCursor,
  invalidCursor,
} from './cursor.js';
import { PageQueryDto } from './page-query.dto.js';
import { Page } from './page.js';

/** PostgreSQL's codes for a text that isn't a valid date, number, uuid… */
const INVALID_VALUE_CODES = new Set([
  '22P02',
  '22003',
  '22007',
  '22008',
  '22021',
]);
const CURSOR_VALUE = 'cursor_value';

/**
 * Reads one page of `query`, which brings the filters (the owner included) and
 * no order. Rows with the same `orderBy` value are ordered by id, so none is
 * repeated or skipped. Index the filter columns, then `orderBy`, then the id.
 */
export async function paginate<Entity extends ObjectLiteral>(
  query: SelectQueryBuilder<Entity>,
  { limit, cursor }: PageQueryDto,
  orderBy: keyof Entity & string,
  direction: 'ASC' | 'DESC' = 'DESC',
): Promise<Page<Entity>> {
  const idProperty = checkQuery(query, orderBy);
  const sort = `${orderBy} ${direction}`;
  const column = `${query.alias}.${orderBy}`;
  const id = `${query.alias}.${idProperty}`;

  const page = query
    .clone()
    // As text: a Date would lose the microseconds and repeat or skip rows.
    .addSelect(`CAST(${column} AS text)`, CURSOR_VALUE)
    .orderBy(column, direction)
    .addOrderBy(id, direction)
    // The extra row says whether there is a next page, without a COUNT.
    .limit(limit + 1);
  if (cursor !== undefined) {
    const after = decodeCursor(sort, cursor);
    groupFilters(page);
    page.andWhere(
      `(${column}, ${id}) ${direction === 'DESC' ? '<' : '>'} (:cursorValue, :cursorId)`,
      { cursorValue: after.value, cursorId: after.id },
    );
  }

  const { entities, raw } = await page
    .getRawAndEntities<Record<typeof CURSOR_VALUE, string>>()
    .catch((error: unknown) => {
      // A cursor changed by hand.
      if (cursor !== undefined && isInvalidValue(error)) throw invalidCursor();
      throw error;
    });

  const items = entities.slice(0, limit);
  const last = items.at(-1);
  const lastValue = raw[items.length - 1]?.[CURSOR_VALUE];
  const hasMore = entities.length > limit;
  let nextCursor: string | null = null;
  if (hasMore && last && lastValue !== undefined) {
    const position: CursorPosition = {
      value: lastValue,
      id: String(last[idProperty]),
    };
    nextCursor = encodeCursor(sort, position);
  }
  return new Page(items, { limit, nextCursor, hasMore });
}

/** Rejects what would silently lose rows. Returns the name of the id. */
function checkQuery<Entity extends ObjectLiteral>(
  { expressionMap }: SelectQueryBuilder<Entity>,
  orderBy: string,
): string {
  const metadata = expressionMap.mainAlias?.metadata;
  const [id, ...otherIds] = metadata?.primaryColumns ?? [];
  if (!metadata || !id || otherIds.length > 0) {
    throw new Error('paginate() needs an entity with a single id');
  }
  const column = metadata.findColumnWithPropertyName(orderBy);
  if (!column || column.isNullable) {
    throw new Error(
      `paginate() can't order by ${orderBy}: it must be NOT NULL`,
    );
  }
  if (
    expressionMap.joinAttributes.some(
      ({ relation }) =>
        !relation || relation.isOneToMany || relation.isManyToMany,
    )
  ) {
    throw new Error('paginate() only allows joins that keep one row per item');
  }
  return id.propertyName;
}

/** Puts the filters in parentheses, so that an OR can't escape the cursor. */
function groupFilters<Entity extends ObjectLiteral>({
  expressionMap,
}: SelectQueryBuilder<Entity>): void {
  if (expressionMap.wheres.length === 0) return;
  const filters = expressionMap.wheres;
  expressionMap.wheres = [
    { type: 'simple', condition: { operator: 'brackets', condition: filters } },
  ];
}

function isInvalidValue(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const { code } = error.driverError as { code?: unknown };
  return typeof code === 'string' && INVALID_VALUE_CODES.has(code);
}
