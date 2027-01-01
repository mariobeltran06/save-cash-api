import { ApiProperty } from '@nestjs/swagger';
import { SavingsGoalStatus } from '../savings-enums.js';
import { AccountMoney, progressOf } from '../savings-goal-progress.js';
import { SavingsGoal } from '../savings-goal.entity.js';

export class SavingsGoalResponseDto {
  @ApiProperty({
    description: 'Identificador único de la meta',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({
    description: 'Para qué ahorras',
    example: 'Viaje a Guatemala',
  })
  name!: string;

  @ApiProperty({
    description:
      'Cuánto quieres juntar, en dólares (USD), como texto con 2 decimales',
    example: '600.00',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Para qué día la quieres cumplir (`YYYY-MM-DD`); `null` si no tiene fecha',
    type: String,
    format: 'date',
    nullable: true,
    example: '2030-12-15',
  })
  targetDate!: string | null;

  @ApiProperty({
    description:
      '`active` si sigues ahorrando para ella, `completed` si ya la marcaste como cumplida',
    enum: SavingsGoalStatus,
    enumName: 'SavingsGoalStatus',
    example: SavingsGoalStatus.Active,
  })
  status!: SavingsGoalStatus;

  @ApiProperty({
    description:
      'Lo que ya tienes para esta meta con el saldo de hoy de la cuenta, en dólares (USD), sin pasar de `amount`. El saldo llena primero la meta con la fecha más próxima, así que ningún dólar cuenta en dos metas',
    example: '150.00',
  })
  savedAmount!: string;

  @ApiProperty({
    description:
      'Lo que te falta, en dólares (USD): `"0.00"` si ya llegaste o está cumplida',
    example: '450.00',
  })
  remainingAmount!: string;

  @ApiProperty({
    description:
      'Tu avance, de 0 a 100, sin decimales. Es 100 solo cuando no falta nada',
    type: 'integer',
    minimum: 0,
    maximum: 100,
    example: 25,
  })
  progress!: number;

  @ApiProperty({
    description:
      'Lo que tendrías que ahorrar cada mes para llegar a tiempo, en dólares (USD). `null` si ya llegaste, no tiene fecha o la fecha ya pasó',
    type: String,
    nullable: true,
    example: '45.00',
  })
  monthlyAmount!: string | null;

  @ApiProperty({
    description:
      'Un aproximado de lo que tendrías en toda la cuenta al llegar a `targetDate`, en dólares (USD). Parte del saldo de hoy, supone que sigues ahorrando como en los últimos 3 meses (depósitos menos retiros, sin contar lo que se mueve una sola vez, como el dinero de un depósito a plazo) y suma el interés si la cuenta tiene tasa. `null` si no tiene fecha, ya pasó o es muy lejana para estimarlo, o si la meta está cumplida',
    type: String,
    nullable: true,
    example: '720.00',
  })
  projectedBalance!: string | null;

  @ApiProperty({
    description:
      'Si a ese ritmo llegas a tiempo: `true` cuando `projectedBalance` alcanza para esta meta y para las que se llenan antes. `null` si no hay aproximado',
    type: Boolean,
    nullable: true,
    example: true,
  })
  isOnTrack!: boolean | null;

  @ApiProperty({
    description:
      'Cuándo la marcaste como cumplida, en UTC (ISO 8601); `null` si sigue en curso',
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  completedAt!: Date | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  updatedAt!: Date;

  static from(
    goal: SavingsGoal,
    money: AccountMoney,
    day: string,
  ): SavingsGoalResponseDto {
    return {
      id: goal.id,
      name: goal.name,
      amount: goal.amount,
      targetDate: goal.targetDate,
      status: goal.completedAt
        ? SavingsGoalStatus.Completed
        : SavingsGoalStatus.Active,
      ...progressOf(goal, money, day),
      completedAt: goal.completedAt,
      createdAt: goal.createdAt,
      updatedAt: goal.updatedAt,
    };
  }
}
