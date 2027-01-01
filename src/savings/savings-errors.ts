import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { PayingAccount } from './savings-ledger.js';
import type { ErrorExample } from '../common/openapi/api-error.decorator.js';

/** An error, and how Swagger shows it. */
const describe = (summary: string, message: string, code: string) => ({
  summary,
  message,
  code,
});

export const MOVEMENT_BEFORE_ACCOUNT = describe(
  'El movimiento es anterior al `date` de la cuenta',
  'A movement is before the account',
  'MOVEMENT_BEFORE_ACCOUNT',
);
export const INSUFFICIENT_SAVINGS = describe(
  'La cuenta de ahorro quedaría con menos de cero algún día',
  'The account would not have enough money',
  'INSUFFICIENT_SAVINGS',
);
export const INSUFFICIENT_FUNDS = describe(
  'La cuenta quedaría con menos de cero algún día, o pasaría de su límite de sobregiro',
  'The bank account would not have enough money',
  'INSUFFICIENT_FUNDS',
);
export const CLOSED_ACCOUNT_WITH_MONEY = describe(
  'La cuenta está o quedaría cerrada, pero con dinero',
  'A closed account cannot have money',
  'CLOSED_ACCOUNT_WITH_MONEY',
);
export const PAYMENT_WITHDRAWAL = describe(
  'El movimiento es de un gasto, un ingreso, un pago, un depósito a plazo o una inversión',
  'This movement changes only with what it paid or came from',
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
export const BANK_ACCOUNT_NOT_FOUND = describe(
  'La cuenta corriente o simplificada no existe, está cerrada o es de otro usuario',
  'Active bank account not found',
  'BANK_ACCOUNT_NOT_FOUND',
);
export const INVALID_BANK_ACCOUNT_PAYMENT = describe(
  'Lleva `bankAccountId`, pero no es dinero que recibes o pagas en efectivo',
  'Bank accounts only take cash incomes, and pay cash expenses and debts',
  'INVALID_BANK_ACCOUNT_PAYMENT',
);
export const OVERDRAFT_NOT_ALLOWED = describe(
  'Lleva `overdraftLimit`, pero no es una cuenta corriente',
  'Only checking accounts can have an overdraft',
  'OVERDRAFT_NOT_ALLOWED',
);
export const TWO_ACCOUNTS = describe(
  'Lleva `savingsAccountId` y `bankAccountId` a la vez',
  'Send a savings account or a bank account, not both',
  'TWO_ACCOUNTS',
);

/** What can go wrong in every route that says which account the money is in. */
export const ACCOUNT_CHOICE_ERRORS: ErrorExample[] = [
  SAVINGS_ACCOUNT_NOT_FOUND,
  BANK_ACCOUNT_NOT_FOUND,
  TWO_ACCOUNTS,
  MOVEMENT_BEFORE_ACCOUNT,
];
/** The same, when it pays from it. */
export const SAVINGS_PAYMENT_ERRORS: ErrorExample[] = [
  ...ACCOUNT_CHOICE_ERRORS,
  INSUFFICIENT_SAVINGS,
  INSUFFICIENT_FUNDS,
];

type Described = ReturnType<typeof describe>;
const badRequest = ({ message, code }: Described) =>
  new BadRequestException(message, { errorCode: code });
const conflict = ({ message, code }: Described) =>
  new ConflictException(message, { errorCode: code });

export const movementBeforeAccount = () => badRequest(MOVEMENT_BEFORE_ACCOUNT);
export const insufficientSavings = () => badRequest(INSUFFICIENT_SAVINGS);
export const insufficientFunds = () => badRequest(INSUFFICIENT_FUNDS);
export const payingAccountNotFound = ({
  isBank,
}: Pick<PayingAccount, 'isBank'>) =>
  badRequest(isBank ? BANK_ACCOUNT_NOT_FOUND : SAVINGS_ACCOUNT_NOT_FOUND);
export const invalidAccountPayment = ({
  isBank,
}: Pick<PayingAccount, 'isBank'>) =>
  badRequest(isBank ? INVALID_BANK_ACCOUNT_PAYMENT : INVALID_SAVINGS_PAYMENT);
export const overdraftNotAllowed = () => badRequest(OVERDRAFT_NOT_ALLOWED);
export const twoAccounts = () => badRequest(TWO_ACCOUNTS);
export const closedAccountWithMoney = () => conflict(CLOSED_ACCOUNT_WITH_MONEY);
export const closedSavingsAccount = () => conflict(CLOSED_SAVINGS_ACCOUNT);
export const targetDatePast = () => badRequest(TARGET_DATE_PAST);
export const paymentWithdrawal = () => conflict(PAYMENT_WITHDRAWAL);

export const savingsAccountNotFound = (): NotFoundException =>
  new NotFoundException('Savings account not found');
export const bankAccountNotFound = (): NotFoundException =>
  new NotFoundException('Bank account not found');
export const savingsMovementNotFound = (): NotFoundException =>
  new NotFoundException('Movement not found');
export const savingsGoalNotFound = (): NotFoundException =>
  new NotFoundException('Savings goal not found');
