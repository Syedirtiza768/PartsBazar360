/** What sits at the bottom of the screen depends on the kind of page. */

/** One part: /parts/<slug> or /part/<id>. The purchase bar takes the bottom of the screen. */
export function isPartPage(pathname: string): boolean {
  return /^\/(parts\/(?!category(\/|$)|system(\/|$))[^/]+|part\/[^/]+)/.test(pathname);
}

/** A list of parts: search, category, part type, brand or vehicle. */
export function isListingPage(pathname: string): boolean {
  return /^\/(search|brands|vehicles|parts\/(category|system))(\/|$)/.test(pathname);
}
