import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { RewardAction, RewardType } from '../card-enums.js';
import { CreditCardReward } from '../credit-card-reward.entity.js';

export class CreateCardRewardDto {
  @ApiProperty({
    description:
      '`cashback` (en dólares), `points` (puntos) o `miles` (millas)',
    enum: RewardType,
    enumName: 'RewardType',
    example: RewardType.Cashback,
  })
  @IsEnum(RewardType)
  type!: RewardType;

  @ApiPropertyOptional({
    description:
      '`earned` si las ganaste, `redeemed` si las usaste o se vencieron',
    enum: RewardAction,
    enumName: 'RewardAction',
    default: RewardAction.Earned,
    example: RewardAction.Earned,
  })
  @IsEnum(RewardAction)
  action: RewardAction = RewardAction.Earned;

  @ApiProperty({
    description:
      'Cuánto, como texto y mayor que cero: dólares, puntos o millas según `type`',
    example: '12.50',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día en que las ganaste o usaste, en el calendario del usuario (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-05',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea',
    type: String,
    nullable: true,
    example: 'Cashback de enero',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}

export class ListCardRewardsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo cashback (`cashback`), puntos (`points`) o millas (`miles`). Sin él llegan todas',
    enum: RewardType,
    enumName: 'RewardType',
  })
  @IsOptional()
  @IsEnum(RewardType)
  type?: RewardType;
}

export class CardRewardResponseDto {
  @ApiProperty({
    description: 'Identificador único de la recompensa',
    format: 'uuid',
    example: '019c2d10-5f20-7b18-a3c4-6d8e0f1a2b3c',
  })
  id!: string;

  @ApiProperty({
    description:
      '`cashback` (en dólares), `points` (puntos) o `miles` (millas)',
    enum: RewardType,
    enumName: 'RewardType',
    example: RewardType.Cashback,
  })
  type!: RewardType;

  @ApiProperty({
    description: '`earned` si se ganaron, `redeemed` si se usaron o vencieron',
    enum: RewardAction,
    enumName: 'RewardAction',
    example: RewardAction.Earned,
  })
  action!: RewardAction;

  @ApiProperty({
    description: 'Cuánto, como texto con 2 decimales y siempre positivo',
    example: '12.50',
  })
  amount!: string;

  @ApiProperty({
    description: 'Día en que se ganaron o usaron (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-05',
  })
  date!: string;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Cashback de enero',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-02-05T14:30:00.000Z',
  })
  createdAt!: Date;

  static from(reward: CreditCardReward): CardRewardResponseDto {
    const { id, type, action, amount, date, description, createdAt } = reward;
    return { id, type, action, amount, date, description, createdAt };
  }
}
