import { fromCents, toCents } from '../common/money.js';
import { ExtraPaymentEffect, TermUnit } from './credit-enums.js';
import {
  allowsPrincipalOn,
  balanceOn,
  CreditSums,
  CreditTerms,
  Installment,
  isPaid,
  planOf,
  remainingTable,
  settle,
} from './credit-ledger.js';

const CREDIT: CreditTerms = {
  amount: '5000.00',
  interestRate: '12.00',
  lateInterestRate: '5.00',
  term: 36,
  termUnit: TermUnit.Months,
  installmentAmount: null,
  insuranceAmount: '3.00',
  extraPaymentEffect: ExtraPaymentEffect.ShorterTerm,
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
const LOWER = {
  ...CREDIT,
  extraPaymentEffect: ExtraPaymentEffect.LowerInstallment,
};
const pay = (
  date: string,
  amount: string,
  principalAmount = '0.00',
  lateInterestAmount: string | null = null,
) => ({
  date,
  amount,
  principalAmount,
  insuranceAmount: '3.00',
  lateInterestAmount,
});

const settled = (
  credit: CreditTerms,
  ...payments: ReturnType<typeof pay>[]
): CreditSums => {
  const sums = settle(credit, payments);
  if (!sums) throw new Error('Paid too much');
  return sums;
};
const show = (row?: Installment) =>
  row && [
    row.number,
    row.date,
    ...[
      row.payment,
      row.principal,
      row.interest,
      row.lateInterest,
      row.balance,
    ].map(fromCents),
  ];

describe('planOf', () => {
  it('works out an equal payment that ends the debt in the term', () => {
    const { table, installment } = planOf(CREDIT);
    expect(fromCents(installment)).toBe('169.05');
    expect(table).toHaveLength(36);
    // 5000 at 12 % for 31 of 365 days.
    expect(show(table[0])).toEqual([
      1,
      '2026-02-10',
      '169.05',
      '115.09',
      '50.96',
      '0.00',
      '4884.91',
    ]);
    expect(show(table[35])).toEqual([
      36,
      '2029-01-10',
      '168.72',
      '164.05',
      '1.67',
      '0.00',
      '0.00',
    ]);
    const principal = table.reduce((sum, row) => sum + row.principal, 0n);
    expect(fromCents(principal)).toBe('5000.00');
  });

  it('counts the term in years', () => {
    const years = { ...CREDIT, term: 3, termUnit: TermUnit.Years };
    expect(planOf(years)).toEqual(planOf(CREDIT));
  });

  it('needs no interest', () => {
    const free = { ...CREDIT, interestRate: '0.00', insuranceAmount: '0.00' };
    const { table } = planOf(free);
    expect(fromCents(table[0]?.payment ?? 0n)).toBe('138.89');
    expect(fromCents(table[35]?.payment ?? 0n)).toBe('138.85');
  });

  it.each([
    // Too much for the term: it ends before.
    ['500.00', 11, '0.00'],
    // Less than the interest: the last one takes all.
    ['20.00', 36, '0.00'],
  ])('takes an installment of %s', (installmentAmount, length, balance) => {
    const { table } = planOf({ ...CREDIT, installmentAmount });
    expect(table).toHaveLength(length);
    expect(fromCents(table.at(-1)?.balance ?? -1n)).toBe(balance);
  });

  it('stops at the last date that can be written', () => {
    const late = {
      ...CREDIT,
      date: '9999-11-30',
      firstPaymentDate: '9999-11-30',
    };
    expect(planOf(late).table).toHaveLength(2);
  });
});

describe('settle', () => {
  it('follows the plan when all is paid on its day', () => {
    const { table } = planOf(CREDIT);
    const payments = table.map(({ date, payment }) =>
      pay(date, fromCents(payment)),
    );
    const half = settled(CREDIT, ...payments.slice(0, 18));
    expect(remainingTable(CREDIT, half, '2027-07-11')).toEqual(table.slice(18));
    const all = settled(CREDIT, ...payments);
    expect(isPaid(all)).toBe(true);
    expect(all).toMatchObject({
      insurancePaid: '108.00',
      lateInterestPaid: '0.00',
    });
    expect(remainingTable(CREDIT, all, '2030-01-01')).toEqual([]);
  });

  it('ends sooner after a payment to the principal', () => {
    const sums = settled(CREDIT, pay('2026-02-10', '1169.05', '1000.00'));
    expect(sums.remainingPrincipal).toBe('3884.91');
    const table = remainingTable(CREDIT, sums, '2026-02-11');
    expect(show(table[0])?.slice(0, 3)).toEqual([2, '2026-03-10', '169.05']);
    expect(show(table.at(-1))?.slice(0, 3)).toEqual([
      28,
      '2028-05-10',
      '131.23',
    ]);
  });

  it('or lowers the installment and keeps the last day', () => {
    const sums = settled(LOWER, pay('2026-02-10', '1169.05', '1000.00'));
    const table = remainingTable(LOWER, sums, '2026-02-11');
    expect(show(table[0])?.slice(0, 3)).toEqual([2, '2026-03-10', '135.06']);
    expect(show(table.at(-1))?.slice(0, 3)).toEqual([
      36,
      '2029-01-10',
      '134.69',
    ]);
    // The new installment covers the next one, with no late interest.
    const next = settled(
      LOWER,
      pay('2026-02-10', '1169.05', '1000.00'),
      pay('2026-03-10', '135.06'),
    );
    expect(balanceOn(LOWER, next, '2026-04-10').lateInterest).toBe(0n);
    expect(remainingTable(LOWER, next, '2026-04-10')[0]?.number).toBe(3);
  });

  it('takes one between two installments', () => {
    const between = { ...pay('2026-02-20', '1000.00', '1000.00') };
    between.insuranceAmount = '0.00';
    for (const credit of [CREDIT, LOWER]) {
      const sums = settled(credit, pay('2026-02-10', '169.05'), between);
      const table = remainingTable(credit, sums, '2026-02-20');
      expect(table[0]?.number).toBe(2);
      // What is left is what the plan says.
      expect(table).toEqual(planOf(credit, sums.prepayments).table.slice(1));
    }
  });

  it('adds late interest on the overdue principal', () => {
    const none = settled(CREDIT);
    // Not on the day itself.
    expect(balanceOn(CREDIT, none, '2026-02-10').lateInterest).toBe(0n);
    // 115.09 for 33 days and 121.08 for 5, at 5 %.
    expect(balanceOn(CREDIT, none, '2026-03-15').lateInterest).toBe(60n);
    const [first, second] = remainingTable(CREDIT, none, '2026-03-15');
    expect(show(first)?.slice(0, 3)).toEqual([1, '2026-02-10', '169.65']);
    expect(show(second)?.slice(0, 3)).toEqual([2, '2026-03-10', '169.05']);

    // It's the same with a payment in between that covers nothing overdue.
    const paid = settled(CREDIT, pay('2026-03-15', '338.70'));
    expect(paid).toMatchObject({
      lateInterestPaid: '0.60',
      remainingLateInterest: '0.00',
    });
    expect(remainingTable(CREDIT, paid, '2026-03-16')[0]?.number).toBe(3);
  });

  it('takes the late interest that the bank really charged', () => {
    const waived = settled(CREDIT, pay('2026-02-12', '169.05', '0.00', '0.00'));
    expect(waived).toMatchObject({
      lateInterestPaid: '0.00',
      remainingLateInterest: '0.00',
    });
    expect(remainingTable(CREDIT, waived, '2026-02-12')[0]?.number).toBe(2);
    expect(
      settled(CREDIT, pay('2026-02-12', '174.05', '0.00', '5.00')),
    ).toMatchObject({ lateInterestPaid: '5.00' });
  });

  it('charges no interest on interest', () => {
    const { interest } = balanceOn(CREDIT, settled(CREDIT), '2028-01-10');
    expect(fromCents(interest)).toBe('1200.00');
  });

  it('rejects paying more than what is owed that day', () => {
    // 5000 of principal, 50.96 of interest and 3 of insurance.
    expect(isPaid(settled(CREDIT, pay('2026-02-10', '5053.96')))).toBe(true);
    expect(settle(CREDIT, [pay('2026-02-10', '5053.97')])).toBeNull();
    expect(
      settle(CREDIT, [pay('2026-02-10', '5003.01', '5000.01')]),
    ).toBeNull();
  });

  it('keeps every cent, whatever is paid', () => {
    for (const credit of [CREDIT, LOWER]) {
      const sums = settled(
        credit,
        pay('2026-02-25', '100.00'),
        pay('2026-03-10', '400.00', '150.00'),
        pay('2026-06-01', '90.00'),
        pay('2026-06-10', '1000.00', '500.00'),
      );
      const { remaining } = balanceOn(credit, sums, sums.settledOn);
      const charged =
        toCents(credit.amount) +
        toCents(sums.interestAmount) +
        toCents(sums.insurancePaid) +
        toCents(sums.lateInterestPaid) +
        toCents(sums.remainingLateInterest);
      expect(charged - toCents(sums.paidAmount)).toBe(remaining);
      const table = remainingTable(credit, sums, '2026-08-01');
      expect(table.reduce((sum, row) => sum + row.principal, 0n)).toBe(
        toCents(sums.remainingPrincipal),
      );
      for (const row of table) {
        expect(row.principal).toBeGreaterThanOrEqual(0n);
        expect(row.interest).toBeGreaterThanOrEqual(0n);
      }
    }
  });
});

describe('allowsPrincipalOn', () => {
  const credit = { firstPaymentDate: '2026-01-31', principalPaymentDays: [15] };
  it.each([
    ['2026-03-31', true],
    ['2026-03-15', true],
    ['2026-03-30', false],
    // The last day of a month without the 31st.
    ['2026-02-28', true],
    ['2028-02-28', false],
  ])('on %s: %s', (date, allowed) => {
    expect(allowsPrincipalOn(credit, date)).toBe(allowed);
  });
});

describe('a tax debt', () => {
  const DEBT: CreditTerms = {
    ...CREDIT,
    amount: '900.00',
    interestRate: '7.90',
    overdueInterestRate: '11.90',
    lateInterestRate: '0',
    insuranceAmount: '0',
    term: 9,
    rateChanges: [],
  };

  it('keeps its installment when the rates change, except the last', () => {
    const first = planOf(DEBT).table[0]?.payment ?? 0n;
    const changed = {
      ...DEBT,
      rateChanges: [
        {
          from: '2026-02-01',
          interestRate: '9.00',
          overdueInterestRate: '20.00',
        },
      ],
    };
    const payment = {
      date: '2026-02-10',
      amount: fromCents(first),
      principalAmount: '0',
      insuranceAmount: '0',
      lateInterestAmount: null,
    };
    const sums = settle(changed, [payment]);
    if (!sums) throw new Error('Paid too much');
    const table = remainingTable(changed, sums, '2026-02-10');
    // The one that was paid is still paid in full.
    expect(table[0]).toMatchObject({ number: 2, payment: first });
    expect(table).toHaveLength(8);
    expect(table.at(-1)?.payment).toBeGreaterThan(first);
    expect(table.at(-1)?.balance).toBe(0n);
  });
});
