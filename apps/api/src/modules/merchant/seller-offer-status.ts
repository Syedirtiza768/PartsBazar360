import { BadRequestException, ConflictException } from '@nestjs/common';

/**
 * A seller may take an active offer of their own down, by setting it to PAUSED.
 * A seller may not make an offer active. The offer has no field that says who
 * paused it, so an admin's pause and a seller's pause look the same, and letting
 * a seller resume a PAUSED offer would let them reactivate one an admin held
 * (PB-W-15). Putting an offer back up is an admin action.
 */
export const SELLER_PAUSED = 'PAUSED';
export const SELLER_ACTIVE = 'ACTIVE';

export function assertSellerStatusChange(
  current: string,
  requested: string,
): void {
  if (requested !== SELLER_PAUSED) {
    throw new BadRequestException(
      'A seller can only pause an offer (status PAUSED). Putting an offer back up is done by an admin.',
    );
  }
  if (current !== SELLER_ACTIVE) {
    throw new ConflictException(
      `This offer is ${current}, so a seller cannot change its status. An admin manages it.`,
    );
  }
}
