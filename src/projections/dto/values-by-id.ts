import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  Matches,
  type ValidationOptions,
} from 'class-validator';

export const MAX_VALUES = 100;

const UUID = '[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}';
const idOf = (item: unknown): string =>
  String(item).replace(/:.*/s, '').toLowerCase();

/** The value of each id, from a list of `id:value`. */
export const valuesById = (items: string[]): Map<string, string> =>
  new Map(items.map((item) => [idOf(item), item.slice(item.indexOf(':') + 1)]));

/**
 * A query parameter that is repeated, as `id:value`, with each id only once.
 * `value` is a pattern that starts with `^`.
 */
export const AreValuesById = (
  value: RegExp,
  messages: { invalid: string; repeated: string },
): PropertyDecorator => {
  const each: ValidationOptions = { each: true, message: messages.invalid };
  return applyDecorators(
    // Only one comes as a string.
    Transform(({ value: items }: { value: unknown }) =>
      typeof items === 'string' ? [items] : items,
    ),
    IsArray(),
    ArrayMaxSize(MAX_VALUES),
    ArrayUnique(idOf, { message: messages.repeated }),
    Matches(new RegExp(`^${UUID}:${value.source.slice(1)}`, 'i'), each),
  );
};
