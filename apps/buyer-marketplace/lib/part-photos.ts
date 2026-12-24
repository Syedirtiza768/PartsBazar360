/**
 * Photos of our own stock for each part category. Where each one came from is
 * listed in docs/DESIGN_SYSTEM.md, "Buyer photography".
 */
export const CATEGORY_PHOTOS: Record<string, string> = {
  Brakes: "brakes",
  Suspension: "suspension",
  Engine: "engine",
  Lighting: "lighting",
  Electrical: "electrical",
  Cooling: "cooling",
  Interior: "interior",
  Body: "tail-light",
};

export const photoSrc = (name: string) => `/buyer/photos/${name}.webp`;
