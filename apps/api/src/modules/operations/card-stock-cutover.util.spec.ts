import {
  CARD_STOCK_TAKEN_FROM,
  orderTakesStockAtPayment,
} from './card-stock-cutover.util';

describe('orderTakesStockAtPayment', () => {
  it('uses the guest-first checkout commit, 13:47:44 on 2026-08-07 in +05:00, as the cutover', () => {
    expect(CARD_STOCK_TAKEN_FROM.toISOString()).toBe(
      '2026-08-07T08:47:44.000Z',
    );
  });

  it('is false one second before the cutover and true from the cutover on', () => {
    expect(orderTakesStockAtPayment(new Date('2026-08-07T08:47:43Z'))).toBe(
      false,
    );
    expect(orderTakesStockAtPayment(new Date('2026-08-07T08:47:44Z'))).toBe(
      true,
    );
    expect(orderTakesStockAtPayment(new Date('2026-12-01T00:00:00Z'))).toBe(
      true,
    );
  });

  it('is false a millisecond before the cutover, so a sub-second error is caught', () => {
    expect(orderTakesStockAtPayment(new Date('2026-08-07T08:47:43.999Z'))).toBe(
      false,
    );
  });
});
