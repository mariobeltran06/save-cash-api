import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { Page } from '../common/pagination/page.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { User } from '../users/user.entity.js';
import { CreateSavingsGoalDto } from './dto/create-savings-goal.dto.js';
import { ListSavingsGoalsQueryDto } from './dto/list-savings-goals-query.dto.js';
import { SavingsGoalResponseDto } from './dto/savings-goal-response.dto.js';
import { UpdateSavingsGoalDto } from './dto/update-savings-goal.dto.js';
import {
  CLOSED_SAVINGS_ACCOUNT,
  savingsAccountNotFound,
  savingsGoalNotFound,
  TARGET_DATE_PAST,
} from './savings-errors.js';
import type { SavingsGoal } from './savings-goal.entity.js';
import { SavingsGoalsService } from './savings-goals.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const AccountId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: savingsAccountNotFound }));
const GoalId = (): ParameterDecorator =>
  Param('goalId', new ParseUUIDPipe({ exceptionFactory: savingsGoalNotFound }));

const ApiAccountId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la cuenta',
    schema: { type: 'string', format: 'uuid' },
  });
const ApiGoalId = (): MethodDecorator =>
  ApiParam({
    name: 'goalId',
    description: 'El `id` de la meta',
    schema: { type: 'string', format: 'uuid' },
  });

const ACCOUNT_NOT_FOUND = {
  summary: 'Cuenta no encontrada',
  message: 'Savings account not found',
};
const ApiAccountNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una cuenta con ese `id`, o es de otro usuario',
    [ACCOUNT_NOT_FOUND],
  );
const ApiGoalNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la cuenta o no tiene esa meta, o es de otro usuario',
    [
      ACCOUNT_NOT_FOUND,
      { summary: 'Meta no encontrada', message: 'Savings goal not found' },
    ],
  );

const DETAILS = [
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"',
  'targetDate must be a valid date (YYYY-MM-DD)',
];

@ApiTags('savings-accounts')
@ApiSession()
@ApiRateLimited()
@Controller('savings-accounts/:id/goals')
export class SavingsGoalsController {
  constructor(private readonly goals: SavingsGoalsService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear una meta de ahorro',
    description: `Guarda algo para lo que quieres ahorrar en esa cuenta. Una cuenta puede tener varias metas.

- El avance sale solo del saldo de la cuenta: no hay que registrar nada más que los depósitos.
- Si hay varias metas, el saldo llena primero la de \`targetDate\` más próximo; las que no tienen fecha van al final, de la más antigua a la más nueva.
- Con \`targetDate\`, \`monthlyAmount\` dice cuánto ahorrar cada mes para llegar a tiempo, y \`projectedBalance\`, cuánto tendrías en la cuenta ese día si sigues ahorrando como en los últimos 3 meses. \`isOnTrack\` dice si alcanza.
- En una cuenta nueva el ritmo se mide desde su \`date\`. Si todavía no has depositado nada, el aproximado es solo el saldo de hoy y su interés.
- No aparta ni mueve dinero, y no cambia el balance del mes.
- Repetir la petición crea otra meta.`,
  })
  @ApiAccountId()
  @ApiCreatedResponse({
    description: 'Meta creada, con su avance',
    type: SavingsGoalResponseDto,
  })
  @ApiInvalidBody(DETAILS, TARGET_DATE_PAST)
  @ApiError(HttpStatus.CONFLICT, 'La cuenta está cerrada', [
    CLOSED_SAVINGS_ACCOUNT,
  ])
  @ApiAccountNotFound()
  async create(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Body() body: CreateSavingsGoalDto,
  ): Promise<SavingsGoalResponseDto> {
    return this.withProgress(
      user,
      id,
      await this.goals.create(user.id, id, body),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar las metas de una cuenta',
    description:
      'Devuelve las metas por páginas, de la más antigua a la más nueva, con el avance de cada una según el saldo de hoy. Con `status` llegan solo las que siguen en curso o las cumplidas.',
  })
  @ApiAccountId()
  @ApiPage(SavingsGoalResponseDto, 'Una página de metas')
  @ApiAccountNotFound()
  async list(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Query() query: ListSavingsGoalsQueryDto,
  ): Promise<Page<SavingsGoalResponseDto>> {
    const page = await this.goals.list(user.id, id, query);
    const day = today();
    const money = await this.goals.moneyOf(user.id, id, day);
    return page.map((goal) => SavingsGoalResponseDto.from(goal, money, day));
  }

  @Get(':goalId')
  @ApiOperation({
    summary: 'Ver una meta de ahorro',
    description:
      'Devuelve una meta con lo que ya tienes, lo que falta, el porcentaje de avance, cuánto ahorrar al mes y un aproximado de lo que tendrías en la fecha objetivo.',
  })
  @ApiAccountId()
  @ApiGoalId()
  @ApiOkResponse({ description: 'La meta', type: SavingsGoalResponseDto })
  @ApiGoalNotFound()
  async get(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @GoalId() goalId: string,
  ): Promise<SavingsGoalResponseDto> {
    return this.withProgress(
      user,
      id,
      await this.goals.get(user.id, id, goalId),
    );
  }

  @Patch(':goalId')
  @ApiOperation({
    summary: 'Corregir o cumplir una meta de ahorro',
    description: `Cambia solo los campos que envíes.

- Cuando la cumplas, envía \`"status": "completed"\`: queda al 100 % aunque gastes el dinero, y el saldo de la cuenta pasa a llenar tus otras metas.
- Si la marcaste por error, envía \`"status": "active"\`.
- Una meta en curso se puede cambiar siempre. Una cumplida, solo durante los 3 meses siguientes a cumplirla.`,
  })
  @ApiAccountId()
  @ApiGoalId()
  @ApiOkResponse({
    description: 'La meta ya corregida',
    type: SavingsGoalResponseDto,
  })
  @ApiInvalidBody(DETAILS, TARGET_DATE_PAST)
  @ApiRecordLock('La meta se cumplió hace más de 3 meses')
  @ApiGoalNotFound()
  async update(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @GoalId() goalId: string,
    @Body() body: UpdateSavingsGoalDto,
  ): Promise<SavingsGoalResponseDto> {
    return this.withProgress(
      user,
      id,
      await this.goals.update(user.id, id, goalId, body),
    );
  }

  @Delete(':goalId')
  @ApiOperation({
    summary: 'Eliminar una meta de ahorro',
    description:
      'La borra para siempre. El dinero sigue en la cuenta y pasa a llenar tus otras metas. Una meta en curso se puede eliminar siempre; una cumplida, solo durante los 3 meses siguientes a cumplirla.',
  })
  @ApiAccountId()
  @ApiGoalId()
  @ApiOkResponse({ description: 'Meta eliminada; `data` es `null`' })
  @ApiRecordLock('La meta se cumplió hace más de 3 meses')
  @ApiGoalNotFound()
  delete(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @GoalId() goalId: string,
  ): Promise<void> {
    return this.goals.delete(user.id, id, goalId);
  }

  private async withProgress(
    user: User,
    accountId: string,
    goal: SavingsGoal,
  ): Promise<SavingsGoalResponseDto> {
    const day = today();
    const money = await this.goals.moneyOf(user.id, accountId, day);
    return SavingsGoalResponseDto.from(goal, money, day);
  }
}
