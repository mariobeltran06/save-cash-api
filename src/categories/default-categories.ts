import { TransactionType } from '../transactions/transaction-type.js';

const NAMES = {
  [TransactionType.Expense]: [
    'Alimentación',
    'Compras',
    'Educación',
    'Entretenimiento',
    'Otros',
    'Salud',
    'Servicios',
    'Transporte',
    'Vivienda',
  ],
  [TransactionType.Income]: [
    'Negocio',
    'Otros',
    'Regalos',
    'Remesas',
    'Salario',
  ],
};

/** What every new account starts with. The user can rename or delete them. */
export const defaultCategories = (
  userId: string,
): { userId: string; type: TransactionType; name: string }[] =>
  Object.values(TransactionType).flatMap((type) =>
    NAMES[type].map((name) => ({ userId, type, name })),
  );
