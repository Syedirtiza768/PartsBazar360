/**
 * Card payments take their stock when they settle. That began with the guest-first
 * checkout, commit f26ff8b (2026-08-07, 13:47 +05:00). Before that commit a succeeded
 * card payment never decremented Inventory, so cancelling one of those orders must not
 * put its units back: they were never taken.
 *
 * The cutover is the commit time, the earliest the code could have run. The production
 * deploy came later, so an order paid between the commit and that deploy is still
 * restocked wrongly. Move this to the deploy time once it is known.
 */
export const CARD_STOCK_TAKEN_FROM = new Date('2026-08-07T13:47:44+05:00');

/**
 * True when an order was created on or after the cutover. The gate itself can only err
 * toward too little stock: an order created before the cutover is left alone even if it
 * was paid after it. The deploy window described above is the one way this can overcount.
 */
export function orderTakesStockAtPayment(createdAt: Date): boolean {
  return createdAt.getTime() >= CARD_STOCK_TAKEN_FROM.getTime();
}
