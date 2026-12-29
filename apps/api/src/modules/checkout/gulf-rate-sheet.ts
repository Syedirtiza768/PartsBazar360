/**
 * Worldwide delivery prices by weight, from the RealTrack policies named
 * "BLAP shipping policy N KG" (read 2026-12-29). Where copies of a policy
 * differ, this is the price most of them carry. [up to kg, USD]
 */
const POLICY_RATES_USD: ReadonlyArray<readonly [number, number]> = [
  [1, 34],
  [2, 38],
  [3, 48.99],
  [4, 56],
  [5, 64],
  [6, 75],
  [7, 85],
  [8, 96],
  [9, 106],
  [10, 117],
  [11, 128],
  [12, 140],
  [13, 151],
  [14, 162],
  [15, 174],
  [16, 186],
  [17, 197],
  [18, 209],
  [19, 220],
  [20, 232],
  [21, 244],
  [22, 255],
  [23, 267],
  [24, 270],
  [25, 290],
  [26, 302],
  [27, 313],
  [28, 325],
  [29, 337],
  [30, 348],
  [35, 450],
  [40, 550],
  [50, 650],
  [55, 750],
  [60, 800],
  [70, 900],
];

const AED_PER_USD = 3.6725;

/** Gulf countries priced this way, as normalized country names. */
const GULF_COUNTRIES = new Set([
  'saudi arabia',
  'kuwait',
  'qatar',
  'bahrain',
  'oman',
]);

/**
 * AED for a parcel of this weight to a Gulf country, or null when the policy
 * prices do not apply. Past the last weight, the last step carries on.
 */
export function gulfPolicyAmount(
  countryKey: string,
  grams: number,
): number | null {
  if (!GULF_COUNTRIES.has(countryKey)) return null;
  const kg = grams / 1000;
  const row = POLICY_RATES_USD.find(([maxKg]) => kg <= maxKg);
  if (row) return row[1] * AED_PER_USD;
  const [lastKg, lastUsd] = POLICY_RATES_USD[POLICY_RATES_USD.length - 1];
  const [priorKg, priorUsd] = POLICY_RATES_USD[POLICY_RATES_USD.length - 2];
  const perKg = (lastUsd - priorUsd) / (lastKg - priorKg);
  return (lastUsd + Math.ceil(kg - lastKg) * perKg) * AED_PER_USD;
}
