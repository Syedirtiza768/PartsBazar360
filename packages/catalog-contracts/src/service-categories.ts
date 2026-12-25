/**
 * Categories where a new part is the usual purchase: wear and service items.
 *
 * A category page with no order chosen shows new parts first in these, so
 * "Brake Pads" does not open with used pads photographed on a wrecked car.
 * Used listings stay on the page and in the count; only the order changes.
 * Names are the storefront's own category names, compared without case.
 */
const SERVICE_CATEGORIES = new Set(
  [
    "Air Filters",
    "Ball Joints",
    "Batteries",
    "Belt",
    "Brake Discs & Rotors",
    "Brake Hoses & Lines",
    "Brake Pads",
    "Cabin Air Filters",
    "Clutch Kits",
    "Coil Springs",
    "Engine Mount Components",
    "Engine Mounts",
    "Ignition Coils",
    "Lubricants",
    "Oil Filters",
    "Radiator Hoses",
    "Spark Plugs",
    "Strut Mounts",
    "Struts & Shocks",
    "Sway Bar Links",
    "Thermostats",
    "Tie Rods",
    "Timing Belts & Chains",
    "Transmission Supports & Mounts",
    "Tyres",
    "Water Pumps",
    "Wheel Hubs",
    "Wiper Blades",
  ].map((name) => name.toLowerCase()),
);

export function isServiceCategory(name: unknown): boolean {
  return SERVICE_CATEGORIES.has(String(name ?? "").trim().toLowerCase());
}
