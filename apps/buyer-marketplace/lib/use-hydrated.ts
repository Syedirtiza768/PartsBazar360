import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * False while React matches this component to the HTML from the server.
 *
 * Parts of a page arrive late (related parts, for one) and are matched after
 * the saved vehicle, currency and saved parts have already been read. Without
 * this they would differ from the server's HTML and React would throw that
 * part of the page away and draw it again.
 */
export const useHydrated = (): boolean => useSyncExternalStore(never, () => true, () => false);
