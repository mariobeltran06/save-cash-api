import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

/** A text of one line, without the spaces around it and not empty. */
export const IsLine = (maxLength: number): PropertyDecorator =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(1, maxLength),
    Matches(/^\P{Cc}*$/u, {
      message: '$property must not have control characters',
    }),
  );
