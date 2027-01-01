import { ApiProperty } from '@nestjs/swagger';

/** Travels in the `meta` key of the envelope, next to the list in `data`. */
export class PageMeta {
  @ApiProperty({
    description: 'Máximo de elementos por página que se aplicó',
    type: 'integer',
    example: 20,
  })
  limit!: number;

  @ApiProperty({
    description:
      'Valor para pedir la página siguiente en `cursor`; `null` en la última página',
    type: String,
    nullable: true,
    example: 'WyJkYXRlIERFU0MiLCIyMDI2LTAxLTE1IiwiNDIiXQ',
  })
  nextCursor!: string | null;

  @ApiProperty({
    description: '`true` si hay más elementos después de esta página',
    example: true,
  })
  hasMore!: boolean;
}

/** What a handler returns to answer one page of a list. */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly meta: PageMeta,
  ) {}

  /** For turning entities into DTOs: `page.map(TransactionResponseDto.from)`. */
  map<R>(convert: (item: T) => R): Page<R> {
    return new Page(
      this.items.map((item) => convert(item)),
      this.meta,
    );
  }
}

/** One page of a list that goes inside `data`, next to the totals of it all. */
export class PageWithTotals<Data> {
  constructor(
    readonly data: Data,
    readonly meta: PageMeta,
  ) {}
}
