import { Column, Entity, PrimaryColumn } from 'typeorm';

/** The countries and territories of ISO 3166-1. It changes by migrations. */
@Entity('countries')
export class Country {
  /** ISO 3166-1 alpha-2, in capitals, such as `SV`. */
  @PrimaryColumn({ type: 'varchar', length: 2 })
  code!: string;

  /** In Spanish, and in Spanish order. */
  @Column({ type: 'varchar', length: 100, collation: 'es-x-icu' })
  name!: string;
}
