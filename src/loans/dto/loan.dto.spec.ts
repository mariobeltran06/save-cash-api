import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { InterestPeriod, LoanFrequency } from '../loan-enums.js';
import { Loan } from '../loan.entity.js';
import { CreateLoanMovementDto } from './create-loan-movement.dto.js';
import { CreateLoanDto } from './create-loan.dto.js';
import { LoanResponseDto } from './loan-response.dto.js';
import { UpdateLoanDto } from './update-loan.dto.js';

const VALID = {
  direction: 'borrowed',
  person: { firstName: ' Rosa ', lastName: 'Pérez' },
  amount: '500',
  installmentAmount: '50',
  frequency: 'monthly',
  date: '2026-01-10',
  firstPaymentDate: '2026-01-31',
};

const invalid = (
  dto:
    typeof CreateLoanDto | typeof UpdateLoanDto | typeof CreateLoanMovementDto,
  body: object,
) =>
  validateSync(plainToInstance<object, object>(dto, body)).map(
    ({ property }) => property,
  );

describe('CreateLoanDto', () => {
  it.each([
    {},
    { direction: 'lent' },
    { affectsBalance: false },
    { person: undefined, email: ' Luis@Example.com ' },
    {
      person: { firstName: 'Rosa', lastName: 'Pérez', relationship: 'Tía' },
    },
    { frequency: 'daily' },
    { frequency: 'weekly' },
    { frequency: 'biweekly' },
    { interestRate: '10', interestPeriod: 'monthly', description: 'Carro' },
    { interestRate: '2.75', interestPeriod: 'yearly' },
    { interestRate: '100.00' },
    { interestRate: null, description: null },
  ])('accepts %o', (change) => {
    expect(invalid(CreateLoanDto, { ...VALID, ...change })).toEqual([]);
  });

  it.each([
    ['direction', 'given'],
    ['person', 'Rosa'],
    ['person', { firstName: 'Rosa' }],
    ['person', { firstName: ' ', lastName: 'Pérez' }],
    ['person', [{ firstName: 'Rosa', lastName: 'Pérez' }]],
    ['email', 'rosa'],
    ['email', 5],
    ['affectsBalance', 'no'],
    ['affectsBalance', null],
    ['amount', '0'],
    ['installmentAmount', 50],
    ['installmentAmount', undefined],
    ['frequency', 'yearly'],
    ['frequency', undefined],
    ['interestRate', '-1'],
    ['interestRate', '10%'],
    ['interestRate', '100.01'],
    ['interestPeriod', 'weekly'],
    ['date', '2026-02-30'],
    ['firstPaymentDate', undefined],
    ['description', 'a\nb'],
  ])('rejects %s = %j', (property, value) => {
    expect(invalid(CreateLoanDto, { ...VALID, [property]: value })).toEqual([
      property,
    ]);
  });
});

describe('UpdateLoanDto', () => {
  it('needs no field, and null clears the optional ones', () => {
    expect(invalid(UpdateLoanDto, {})).toEqual([]);
    const cleared = { interestRate: null, description: null };
    expect(invalid(UpdateLoanDto, cleared)).toEqual([]);
  });

  it.each(Object.keys(VALID).filter((key) => key !== 'person'))(
    'rejects null as %s',
    (property) => {
      expect(invalid(UpdateLoanDto, { [property]: null })).toEqual([property]);
    },
  );
});

describe('CreateLoanMovementDto', () => {
  const PAYMENT = { type: 'payment', amount: '50', date: '2026-01-31' };

  it('accepts payments and additions', () => {
    expect(invalid(CreateLoanMovementDto, PAYMENT)).toEqual([]);
    const addition = { ...PAYMENT, type: 'addition', description: null };
    expect(invalid(CreateLoanMovementDto, addition)).toEqual([]);
  });

  it.each([
    ['principalAmount', '0'],
    ['type', 'expense'],
    ['amount', '-5'],
    ['date', undefined],
    ['description', ''],
  ])('rejects %s = %j', (property, value) => {
    const body = { ...PAYMENT, [property]: value };
    expect(invalid(CreateLoanMovementDto, body)).toEqual([property]);
  });
});

describe('LoanResponseDto', () => {
  const respond = (loan: Partial<Loan>) =>
    LoanResponseDto.from(
      Object.assign(new Loan(), {
        amount: '500.00',
        prepaidPrincipal: '0.00',
        remainingPrincipal: '500.00',
        firstName: 'Rosa',
        lastName: 'Pérez',
        relationship: null,
        addedAmount: '0.00',
        interestRate: '0.00',
        interestPeriod: null,
        interestAmount: '0.00',
        settledOn: '2026-01-10',
        date: '2026-01-10',
        paidAmount: '0.00',
        installmentAmount: '50.00',
        frequency: LoanFrequency.Monthly,
        firstPaymentDate: '2026-01-31',
        ...loan,
      }),
      '2026-03-01',
    );

  it('adds the interest charged until that day', () => {
    expect(
      respond({
        addedAmount: '100.00',
        interestRate: '10.00',
        interestPeriod: InterestPeriod.Monthly,
        paidAmount: '50.00',
      }),
    ).toMatchObject({
      interestAmount: '55.00',
      totalAmount: '655.00',
      remainingAmount: '605.00',
      status: 'pending',
    });
  });

  it.each([
    ['0.00', '2026-01-31'],
    ['49.99', '2026-01-31'],
    ['50.00', '2026-02-28'],
    ['120.00', '2026-03-31'],
    ['500.00', null],
  ])('with %s paid, the next payment is on %s', (paidAmount, date) => {
    expect(respond({ paidAmount }).nextPaymentDate).toBe(date);
  });

  it('keeps the next payment date after paying only principal', () => {
    const loan = { paidAmount: '70.00', prepaidPrincipal: '20.00' };
    expect(respond(loan).nextPaymentDate).toBe('2026-02-28');
    const principal = { paidAmount: '70.00', prepaidPrincipal: '70.00' };
    expect(respond(principal).nextPaymentDate).toBe('2026-01-31');
  });

  it('is paid when nothing is left', () => {
    expect(
      respond({ paidAmount: '500.00', remainingPrincipal: '0.00' }),
    ).toMatchObject({
      remainingAmount: '0.00',
      status: 'paid',
    });
  });
});
