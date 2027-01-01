import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';

/** Something that the user puts money in. The money is in its movements. */
@Entity('investments')
@Index(['userId', 'date', 'id'])
export class Investment {
  /** UUID v7: it grows with time, so it orders the investments of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** Always the day of its opening movement: it's here to order the lists. */
  @Column({ type: 'date' })
  date!: string;

  /**
   * The user had it before using the app, so its opening movement takes nothing
   * from the balance. The others do count.
   */
  @Column({ name: 'is_preexisting', type: 'boolean', default: false })
  isPreexisting!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
