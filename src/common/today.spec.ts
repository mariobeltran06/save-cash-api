import { today } from './today.js';

describe('today', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['2026-03-01T05:59:59Z', '2026-02-28'],
    ['2026-03-01T06:00:00Z', '2026-03-01'],
  ])('at %s is %s', (now, day) => {
    vi.useFakeTimers({ now: Date.parse(now) });
    expect(today()).toBe(day);
  });
});
