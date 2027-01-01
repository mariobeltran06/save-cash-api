import { ExtraFinancingResponseDto } from '../../extra-financings/dto/extra-financing-response.dto.js';
import { BankCredit } from '../bank-credit.entity.js';
import { BankCreditResponseDto } from './bank-credit-response.dto.js';

// A query that forgot the relation must fail, and not answer half a credit.
it.each([
  [BankCreditResponseDto, 'bank'],
  [ExtraFinancingResponseDto, 'card'],
])('%o needs the %s', (dto, missing) => {
  const credit = Object.assign(new BankCredit(), {
    bank: null,
    creditCard: null,
  });
  expect(() => dto.from(credit, '2026-02-15')).toThrow(
    new RegExp(`The ${missing} .* is missing`),
  );
});
