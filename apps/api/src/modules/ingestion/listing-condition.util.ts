import { isMeaningfulBrand, isVehicleMakeName } from '@repo/catalog-contracts';
import type { PushQualityTier } from './realtrack-push.contract';

/** eBay's words for a condition, in the languages the stores list in. */
const CONDITION_WORDS: Array<[RegExp, PushQualityTier]> = [
  [/^(for parts|parts only|als ersatzteil|pour pi[eè]ces)/, 'FOR_PARTS'],
  [
    /remanufactured|general[uü]berholt|rigenerat|reconditionn/,
    'REMANUFACTURED',
  ],
  [/refurbished|ricondizionat|reacondicionad/, 'REFURBISHED'],
  [/^(brand )?new\b|^neu\b|^neuf\b|^nuovo\b|^nuevo\b/, 'NEW'],
  [/^(used|pre-?owned|gebraucht|usato|usado|d?.?occasion)\b/, 'USED'],
];

/** The condition a listing states, or null when it states none we know. */
export function statedCondition(listing: {
  condition?: unknown;
}): PushQualityTier | null {
  if (typeof listing.condition !== 'string') return null;
  const words = listing.condition.trim().toLowerCase();
  return CONDITION_WORDS.find(([pattern]) => pattern.test(words))?.[1] ?? null;
}

export interface Provenance {
  partType: string;
  partSource: string;
  qualityTier: string;
}

/**
 * Condition and origin to store for an imported listing. A push hint wins,
 * then what the listing states, then what is stored: most pulled listings
 * state nothing, and must not turn a new part back into a used one. A listing
 * seen for the first time without any of these is a dismantled part.
 */
export function listingProvenance(
  listing: { condition?: unknown },
  brand: string | null | undefined,
  stored: Provenance | null | undefined,
  hints: Partial<Provenance> = {},
): Provenance {
  const qualityTier =
    hints.qualityTier ??
    statedCondition(listing) ??
    stored?.qualityTier ??
    'USED';
  const origin =
    stored?.qualityTier === qualityTier ? stored : originOf(qualityTier, brand);
  return {
    qualityTier,
    partType: hints.partType ?? origin.partType,
    partSource: hints.partSource ?? origin.partSource,
  };
}

function originOf(qualityTier: string, brand: string | null | undefined) {
  // "Used, off a vehicle" is only true of a used part.
  if (qualityTier === 'USED' || qualityTier === 'FOR_PARTS')
    return { partType: 'SALVAGE_OEM', partSource: 'OEM' };
  if (isMeaningfulBrand(brand) && !isVehicleMakeName(brand))
    return { partType: 'AFTERMARKET', partSource: 'AFTERMARKET' };
  // A car maker's name on a new part does not prove the maker made it.
  return { partType: 'UNCLASSIFIED', partSource: 'OEM' };
}
