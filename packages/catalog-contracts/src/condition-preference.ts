/**
 * The buyer's remembered condition choice (All, New or Used) and the rules for
 * applying it to a listing page.
 *
 * The header carries a three-way control. Its value is kept on the device and
 * applied as the ordinary `condition` URL parameter, so the URL stays the one
 * description of what a page shows: a shared link shows the same parts, and
 * the filter chip, the filter panel and the header always agree.
 *
 * The rules live here, away from React, so they can be tested. Three things
 * they protect:
 *
 *  - a remembered choice never hides a part number the buyer typed;
 *  - removing the condition filter on a page turns the choice off, so the
 *    filter cannot come back on the next click;
 *  - filtering one page from the filter panel does not, by itself, start
 *    filtering every other page. Only the header control turns the choice on.
 */

export type ConditionPreference = 'NEW' | 'USED';

/** Device storage key for the remembered choice. */
export const CONDITION_PREFERENCE_STORAGE_KEY = 'pb360_condition_v1';

export function parseConditionPreference(
  value: unknown,
): ConditionPreference | null {
  const text = String(value ?? '')
    .trim()
    .toUpperCase();
  return text === 'NEW' || text === 'USED' ? text : null;
}

/**
 * What a URL's `condition` parameter means to the three-way control:
 * nothing chosen, exactly New or exactly Used, or something the control has
 * no position for (several conditions, or Remanufactured).
 */
export type UrlCondition =
  | { kind: 'none' }
  | { kind: 'single'; value: ConditionPreference }
  | { kind: 'custom' };

export function readUrlCondition(param: string | null | undefined): UrlCondition {
  const values = [
    ...new Set(
      String(param ?? '')
        .split(',')
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (values.length === 0) return { kind: 'none' };
  const single = values.length === 1 ? parseConditionPreference(values[0]) : null;
  return single ? { kind: 'single', value: single } : { kind: 'custom' };
}

/** Parameters that change how a listing is shown, not which listing it is. */
const NOT_PART_OF_SCOPE = new Set([
  'condition',
  'page',
  'pageSize',
  'sort',
  // Left behind by the condition-word reading ("used alternator").
  'was',
]);

/**
 * Identity of a listing, ignoring its condition filter, page and sort. Two
 * URLs with the same key are the same listing seen with different filters,
 * which is how "the buyer removed the condition here" is told apart from
 * "the buyer arrived at a different page".
 */
export function listingScopeKey(
  path: string,
  params: Record<string, string | null | undefined>,
): string {
  const parts = Object.keys(params)
    .filter((key) => !NOT_PART_OF_SCOPE.has(key) && params[key])
    .sort()
    .map((key) => `${key}=${String(params[key]).trim()}`);
  return `${path.replace(/\/+$/, '') || '/'}?${parts.join('&')}`;
}

const NUMBER_FILLER = new Set([
  'oem',
  'oe',
  'genuine',
  'original',
  'part',
  'parts',
  'no',
  'no.',
  'number',
  'pn',
  'p/n',
  'ref',
  '#',
]);

/**
 * True when a typed search may be a part number, for the search boxes, which
 * decide before the server has read the query.
 *
 * Deliberately wide: a wrong "yes" only means the remembered condition is
 * applied a moment later by the results page, which has the server's own
 * reading. A wrong "no" would filter a part-number search, so it must be rare.
 */
export function mayBePartNumberQuery(query: string): boolean {
  const tokens = String(query ?? '')
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  const hasDigit = (token: string) => /\d/.test(token);
  // A long token with a digit in it: "A2128200139", "52119-60481".
  if (
    tokens.some(
      (token) => hasDigit(token) && token.replace(/[^a-z0-9]/gi, '').length >= 5,
    )
  ) {
    return true;
  }
  // Nothing but digit groups, a short letter prefix and filler:
  // "11 12 7 581 215", "A 212 820 01 39", "oem 4L0 698".
  const meaningful = tokens.filter(
    (token) => !NUMBER_FILLER.has(token.toLowerCase()),
  );
  return (
    meaningful.some(hasDigit) &&
    meaningful.every((token) => hasDigit(token) || /^[a-z]{1,2}$/i.test(token))
  );
}

export interface ConditionSyncInput {
  /** The remembered choice, or null for All. */
  preference: ConditionPreference | null;
  /** The page's `condition` parameter. */
  urlCondition: string | null | undefined;
  /** `listingScopeKey` of the page. */
  scopeKey: string;
  /**
   * The listing the buyer was on immediately before, if they came straight
   * from one. Null after any other kind of page.
   */
  previous: { scopeKey: string; urlCondition: string | null | undefined } | null;
  /**
   * False where the choice must not be applied by itself: a part-number
   * search. The buyer can still filter such a page by hand.
   */
  applicable: boolean;
}

export type ConditionSyncAction =
  /** Nothing to do. */
  | { action: 'none' }
  /** Add the remembered condition to this page's URL. */
  | { action: 'apply'; condition: ConditionPreference }
  /** The buyer changed the filter on this page: remember the new value. */
  | { action: 'adopt'; preference: ConditionPreference }
  /** The buyer removed or widened the filter on this page: back to All. */
  | { action: 'clear' };

/**
 * Decide what a listing page does about the remembered condition.
 *
 * | Preference | URL            | Came from the same listing with…   | Result |
 * |------------|----------------|-------------------------------------|--------|
 * | none       | anything       | anything                            | none   |
 * | set        | no condition   | a condition                         | clear  |
 * | set        | no condition   | anything else                       | apply (unless not applicable) |
 * | set        | the same       | anything                            | none   |
 * | set        | other New/Used | a different condition, same listing | adopt  |
 * | set        | several/other  | a different condition, same listing | clear  |
 * | set        | differs        | a different listing (a shared link) | none   |
 */
export function decideConditionSync(
  input: ConditionSyncInput,
): ConditionSyncAction {
  const { preference, previous, scopeKey } = input;
  if (!preference) return { action: 'none' };

  const url = readUrlCondition(input.urlCondition);
  const sameListing = previous?.scopeKey === scopeKey;
  const before = sameListing ? readUrlCondition(previous?.urlCondition) : null;
  const changedHere =
    !!before && JSON.stringify(before) !== JSON.stringify(url);

  if (url.kind === 'none') {
    if (before && before.kind !== 'none') return { action: 'clear' };
    return input.applicable
      ? { action: 'apply', condition: preference }
      : { action: 'none' };
  }
  if (url.kind === 'single') {
    if (url.value === preference) return { action: 'none' };
    return changedHere
      ? { action: 'adopt', preference: url.value }
      : { action: 'none' };
  }
  return changedHere ? { action: 'clear' } : { action: 'none' };
}

/**
 * Which position the header control shows.
 *
 * On a listing the URL is the truth, so the control shows what the page is
 * filtered by; `null` means the page has a condition filter the control has
 * no position for. Everywhere else it shows the remembered choice.
 */
export function conditionControlValue(input: {
  preference: ConditionPreference | null;
  /** Undefined when the page is not a listing. */
  listing?: { urlCondition: string | null | undefined; applicable: boolean };
}): ConditionPreference | 'ALL' | null {
  const { preference, listing } = input;
  if (!listing) return preference ?? 'ALL';
  const url = readUrlCondition(listing.urlCondition);
  if (url.kind === 'single') return url.value;
  if (url.kind === 'custom') return null;
  // No condition on the page. Where the choice applies it is about to be
  // added, so show it; on a part-number search show that all are listed.
  return listing.applicable && preference ? preference : 'ALL';
}

/** Add the remembered condition to a storefront link. */
export function withConditionPreference(
  href: string,
  preference: ConditionPreference | null,
): string {
  if (!preference) return href;
  const [beforeHash, hash] = href.split('#', 2);
  const [path, query = ''] = (beforeHash ?? '').split('?', 2);
  const params = new URLSearchParams(query);
  if (params.has('condition')) return href;
  params.set('condition', preference);
  return `${path}?${params.toString()}${hash ? `#${hash}` : ''}`;
}
