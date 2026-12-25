import type { MessageKey, T } from "./index";

const GROUPS = new Set([
  "Body", "Brakes", "Climate Control", "Cooling", "Electrical", "Engine", "Exhaust",
  "Fuel System", "Interior", "Lighting", "Steering", "Suspension", "Transmission", "Wheels",
]);

/**
 * The fourteen category groups have a name in each language. Every other
 * category name comes from the catalogue and is shown as it is stored.
 */
export function groupLabel(t: T, name: string): string {
  return GROUPS.has(name) ? t(`group.${name.replace(/\s+/g, "")}` as MessageKey) : name;
}
