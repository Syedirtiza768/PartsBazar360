/**
 * The product page's detail rows. A row appears only when the catalogue has a
 * value a buyer can use; nothing is inferred. Condition is not here: it
 * belongs to the chosen offer.
 */
import { brandPath, categoryPath, isMeaningfulBrand, meaningfulBrand, titleCase } from "@repo/catalog-contracts";
import { translator, type T } from "./i18n";
import { ownNumber, publicLabel } from "./part-view";
import type { Part } from "./types";

export interface ProductSpecification {
  label: string;
  value: string;
  /** Landing page for a category or brand. */
  href?: string;
  isNumber?: boolean;
}

export function productSpecifications(part: Part, t: T = translator("en")): ProductSpecification[] {
  const s = part.itemSpecifics ?? {};
  const number = ownNumber(part, undefined, t);
  const brand = isMeaningfulBrand(part.brand) ? publicLabel(meaningfulBrand(part.brand)) : null;
  const category = publicLabel(part.category);
  const maker = publicLabel(part.manufacturer);
  const features = Array.isArray(s.features) ? s.features.join(", ") : s.features;

  const rows: Array<Omit<ProductSpecification, "value"> & { value: string | null }> = [
    { label: number?.label ?? t("common.partNumber"), value: number?.value ?? null, isNumber: true },
    { label: t("part.brand"), value: brand && titleCase(brand), href: brand ? brandPath(brand) : undefined },
    { label: t("part.specManufacturer"), value: maker && maker.toLowerCase() !== brand?.toLowerCase() ? maker : null },
    { label: t("part.specCategory"), value: category && titleCase(category), href: category ? categoryPath(category) : undefined },
    { label: t("part.specPosition"), value: publicLabel(part.position) ?? publicLabel(s.position) ?? publicLabel(s.placementOnVehicle) },
    { label: t("part.specMaterial"), value: publicLabel(part.material) ?? publicLabel(s.material) },
    { label: t("part.specColour"), value: publicLabel(s.color) },
    { label: t("part.specFinish"), value: publicLabel(s.surfaceFinish) },
    { label: t("part.specFeatures"), value: publicLabel(features) },
    { label: t("part.specMadeIn"), value: publicLabel(s.countryOfOrigin) },
    { label: t("part.warranty"), value: publicLabel(s.warranty) },
  ];
  return rows.filter((row): row is ProductSpecification => Boolean(row.value));
}
