/**
 * The product page's detail rows. A row appears only when the catalogue has a
 * value a buyer can use; nothing is inferred. Condition is not here: it
 * belongs to the chosen offer.
 */
import { brandPath, categoryPath, isMeaningfulBrand, meaningfulBrand, titleCase } from "@repo/catalog-contracts";
import { ownNumber, publicLabel } from "./part-view";
import type { Part } from "./types";

export interface ProductSpecification {
  label: string;
  value: string;
  /** Landing page for a category or brand. */
  href?: string;
  isNumber?: boolean;
}

export function productSpecifications(part: Part): ProductSpecification[] {
  const s = part.itemSpecifics ?? {};
  const number = ownNumber(part);
  const brand = isMeaningfulBrand(part.brand) ? publicLabel(meaningfulBrand(part.brand)) : null;
  const category = publicLabel(part.category);
  const maker = publicLabel(part.manufacturer);
  const features = Array.isArray(s.features) ? s.features.join(", ") : s.features;

  const rows: Array<Omit<ProductSpecification, "value"> & { value: string | null }> = [
    { label: number?.label ?? "Part number", value: number?.value ?? null, isNumber: true },
    { label: "Brand", value: brand && titleCase(brand), href: brand ? brandPath(brand) : undefined },
    { label: "Manufacturer", value: maker && maker.toLowerCase() !== brand?.toLowerCase() ? maker : null },
    { label: "Category", value: category && titleCase(category), href: category ? categoryPath(category) : undefined },
    { label: "Position on vehicle", value: publicLabel(part.position) ?? publicLabel(s.position) ?? publicLabel(s.placementOnVehicle) },
    { label: "Material", value: publicLabel(part.material) ?? publicLabel(s.material) },
    { label: "Colour", value: publicLabel(s.color) },
    { label: "Finish", value: publicLabel(s.surfaceFinish) },
    { label: "Features", value: publicLabel(features) },
    { label: "Made in", value: publicLabel(s.countryOfOrigin) },
    { label: "Warranty", value: publicLabel(s.warranty) },
  ];
  return rows.filter((row): row is ProductSpecification => Boolean(row.value));
}
