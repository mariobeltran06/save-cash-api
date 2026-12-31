import { cycleOn } from './card-cycle.js';

describe('cycleOn', () => {
  it.each([
    // closing, payment, day, last closing, due, next closing, next due
    [
      5,
      25,
      '2026-02-15',
      '2026-02-05',
      '2026-02-25',
      '2026-03-05',
      '2026-03-25',
    ],
    // The statement is still open on its last day.
    [
      5,
      25,
      '2026-02-05',
      '2026-01-05',
      '2026-01-25',
      '2026-02-05',
      '2026-02-25',
    ],
    [
      20,
      10,
      '2026-01-21',
      '2026-01-20',
      '2026-02-10',
      '2026-02-20',
      '2026-03-10',
    ],
    [
      20,
      10,
      '2026-01-02',
      '2025-12-20',
      '2026-01-10',
      '2026-01-20',
      '2026-02-10',
    ],
    [
      31,
      31,
      '2026-03-15',
      '2026-02-28',
      '2026-03-31',
      '2026-03-31',
      '2026-04-30',
    ],
  ])(
    'closes on the %i and is paid on the %i, seen on %s',
    (
      closingDay,
      paymentDay,
      day,
      lastClosingDate,
      dueDate,
      nextClosingDate,
      nextDueDate,
    ) => {
      expect(cycleOn({ closingDay, paymentDay }, day)).toEqual({
        lastClosingDate,
        dueDate,
        nextClosingDate,
        nextDueDate,
      });
    },
  );
});
