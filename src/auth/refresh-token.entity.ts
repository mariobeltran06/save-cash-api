import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { RefreshTokenFamily } from './refresh-token-family.entity.js';

@Entity('refresh_tokens')
export class RefreshToken {
  /** SHA-256 of the token: the token itself is never stored. */
  @PrimaryColumn({ type: 'varchar' })
  id!: string;

  @Index()
  @Column({ name: 'family_id', type: 'varchar' })
  familyId!: string;

  @ManyToOne(() => RefreshTokenFamily, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'family_id' })
  family!: RefreshTokenFamily;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt!: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  claims!: Record<string, unknown> | null;
}
