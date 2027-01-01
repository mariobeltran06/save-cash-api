import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ErrorExample } from '../common/openapi/api-error.decorator.js';

/** An error, and how Swagger shows it. */
const describe = (summary: string, message: string, code: string) => ({
  summary,
  message,
  code,
});

export const MOVEMENT_BEFORE_ACCOUNT = describe(
  'El movimiento es anterior al `date` de la cuenta de ahorro',
  'A movement is before the account',
  'MOVEMENT_BEFORE_ACCOUNT',
);
export const INSUFFICIENT_SAVINGS = describe(
  'La cuenta de ahorro quedaría con menos de cero algún día',
  'The account would not have enough money',
  'INSUFFICIENT_SAVINGS',
);
export const CLOSED_ACCOUNT_WITH_MONEY = describe(
  'La cuenta está o quedaría cerrada, pero con dinero',
  'A closed account cannot have money',
  'CLOSED_ACCOUNT_WITH_MONEY',
);
export const PAYMENT_WITHDRAWAL = describe(
  'El movimiento es de un gasto, de un pago o de un depósito a plazo',
  'This movement changes only with its payment or term deposit',
  'PAYMENT_WITHDRAWAL',
);
export const CLOSED_SAVINGS_ACCOUNT = describe(
  'La cuenta de ahorro está cerrada',
  'The savings account is closed',
  'CLOSED_SAVINGS_ACCOUNT',
);
export const TARGET_DATE_PAST = describe(
  'La fecha de la meta ya pasó',
  'The target date is in the past',
  'TARGET_DATE_PAST',
);
export const SAVINGS_ACCOUNT_NOT_FOUND = describe(
  'La cuenta de ahorro no existe, está cerrada o es de otro usuario',
  'Active savings account not found',
  'SAVINGS_ACCOUNT_NOT_FOUND',
);
export const INVALID_SAVINGS_PAYMENT = describe(
  'Lleva `savingsAccountId`, pero no es dinero que pagas en efectivo',
  'Savings only pay for cash expenses and what the user owes',
  'INVALID_SAVINGS_PAYMENT',
);

/** What can go wrong in every route that pays from an account. */
export const SAVINGS_PAYMENT_ERRORS: ErrorExample[] = [
  SAVINGS_ACCOUNT_NOT_FOUND,
  MOVEMENT_BEFORE_ACCOUNT,
  INSUFFICIENT_SAVINGS,
];

type Described = ReturnType<typeof describe>;
const badRequest = ({ message, code }: Described) =>
  new BadRequestException(message, { errorCode: code });
const conflict = ({ message, code }: Described) =>
  new ConflictException(message, { errorCode: code });

export const movementBeforeAccount = () => badRequest(MOVEMENT_BEFORE_ACCOUNT);
export const insufficientSavings = () => badRequest(INSUFFICIENT_SAVINGS);
export const payingAccountNotFound = () =>
  badRequest(SAVINGS_ACCOUNT_NOT_FOUND);
export const invalidSavingsPayment = () => badRequest(INVALID_SAVINGS_PAYMENT);
export const closedAccountWithMoney = () => conflict(CLOSED_ACCOUNT_WITH_MONEY);
export const closedSavingsAccount = () => conflict(CLOSED_SAVINGS_ACCOUNT);
export const targetDatePast = () => badRequest(TARGET_DATE_PAST);
export const paymentWithdrawal = () => conflict(PAYMENT_WITHDRAWAL);

export const savingsAccountNotFound = (): NotFoundException =>
  new NotFoundException('Savings account not found');
export const savingsMovementNotFound = (): NotFoundException =>
  new NotFoundException('Movement not found');
export const savingsGoalNotFound = (): NotFoundException =>
  new NotFoundException('Savings goal not found');
