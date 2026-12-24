/**
 * Cheap structural checks on a pushed listing, run before it is queued so a
 * malformed payload is rejected synchronously with a reason RealTrack can show.
 *
 * Business eligibility (English title, stock, marketplace, brand exclusions)
 * is deliberately NOT duplicated here — the worker applies the same
 * `processListing` rules the pull sync uses and reports the outcome through
 * the status endpoint.
 */
export function validatePushedListing(
  listing: Record<string, unknown>,
): string | null {
  const title = listing.title;
  if (typeof title !== 'string' || !title.trim()) {
    return 'title is required';
  }
  if (title.length > 500) return 'title is too long';

  const price = listing.price;
  const numericPrice =
    typeof price === 'number'
      ? price
      : typeof price === 'string'
        ? Number(price.replace(/,/g, ''))
        : NaN;
  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    return 'price must be a non-negative number';
  }

  // The marketplace catalog is USD-only (MARKETPLACE_CURRENCY). A missing
  // currency is refused as well: the receiver never guesses a price's currency.
  const currency = listing.currency;
  if (typeof currency !== 'string' || currency.trim().toUpperCase() !== 'USD') {
    return 'currency must be USD';
  }

  // Stock is never guessed. A pushed listing must state how many units exist;
  // zero is allowed and takes the offer off sale.
  const quantity = listing.quantityAvailable ?? listing.quantity;
  if (quantity === undefined || quantity === null || quantity === '') {
    return 'quantityAvailable is required: a whole number, zero or more';
  }
  const n = typeof quantity === 'number' ? quantity : Number(quantity);
  if (!Number.isInteger(n) || n < 0) {
    return 'quantity must be a non-negative integer';
  }

  const status =
    typeof listing.listingStatus === 'string'
      ? listing.listingStatus.trim().toLowerCase()
      : '';
  if (status !== 'active' && status !== 'ended') {
    return 'listingStatus must be active or ended';
  }

  // Condition decides the seller, the badge and the buyer's rights, so it is
  // never guessed either. A message that takes an offer off sale is always
  // accepted: a missing fact must not keep a sold part on sale.
  const condition = listing.condition;
  if (isGoingOnSale(listing) && (typeof condition !== 'string' || !condition.trim())) {
    return 'condition is required';
  }

  const images = listing.imageUrls;
  if (images !== undefined && !Array.isArray(images)) {
    return 'imageUrls must be an array';
  }

  return null;
}

/** True when a pushed listing asks to be sellable: active, with stock. */
export function isGoingOnSale(listing: Record<string, unknown>): boolean {
  return (
    typeof listing.listingStatus === 'string' &&
    listing.listingStatus.trim().toLowerCase() === 'active' &&
    Number(listing.quantityAvailable ?? listing.quantity) > 0
  );
}
