/**
 * Cover photos looked at by eye that do not show the part for sale, and that
 * are shared by too few listings for the sharing rule to catch.
 */
export const REVIEWED_WEAK_COVERS: ReadonlySet<string> = new Set<string>([
  // The inside of a car.
  'https://i.ebayimg.com/00/s/MTYwMFg2MzE=/z/hGAAAeSwedVquC0r/$_57.JPG?set_id=8800005007',
  // A brand logo card.
  'https://i.ebayimg.com/00/s/MzY4WDUyOA==/z/GhwAAeSwO6xpu-N5/$_1.JPG?set_id=2',
  // A whole car.
  'https://i.ebayimg.com/00/s/MTYwMFgxNjAw/z/Dm0AAeSwRvdqjgpC/$_57.JPG?set_id=8800005007',
]);
