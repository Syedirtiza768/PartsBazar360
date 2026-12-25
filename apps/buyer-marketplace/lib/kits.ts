/**
 * Job lists: the parts one repair uses, found in new stock for one car.
 *
 * A job is a fixed list of roles ("brake pads", "brake discs"). For a chosen
 * make and model each role is a search of the live catalogue for new parts,
 * so a job list can never show a part that is not for sale.
 *
 * It is a way to find parts, and says so on the page. It is not a packaged
 * kit: there is no kit price, no claim that the parts were chosen to work
 * together, and no claim that any of them fits the buyer's exact car. The
 * listed vehicle comes from the seller's records, as everywhere else.
 */

import { placeByTitle } from "@repo/catalog-contracts";
import { fetchCatalogue } from "@/lib/catalogue-down";
import { INTERNAL_API_URL } from "@/lib/api";
import type { BrowseResponse, Part } from "@/lib/types";

export interface KitRole {
  key: string;
  /** What the buyer reads: "Brake pads". */
  name: string;
  /** The words searched for, after the model. */
  search: string;
  /** Storefront categories a result's title must place it in. */
  categories: string[];
  /** A further test on the title, where the category holds more than the role. */
  title?: RegExp;
  /** One plain line on choosing: side, axle, quantity. */
  note?: string;
}

export interface KitJob {
  slug: string;
  name: string;
  summary: string;
  roles: KitRole[];
}

export const KIT_JOBS: KitJob[] = [
  {
    slug: "front-suspension-refresh",
    name: "Front suspension refresh",
    summary: "The joints, arms and dampers that wear together at the front of the car.",
    roles: [
      { key: "arms", name: "Control arms", search: "front control arm", categories: ["Control Arms"], note: "Left and right differ, and so do upper and lower. Check each side." },
      { key: "ball-joints", name: "Ball joints", search: "ball joint", categories: ["Ball Joints"] },
      { key: "links", name: "Sway bar links", search: "sway bar link", categories: ["Sway Bar Links"], note: "One for each side." },
      { key: "tie-rods", name: "Tie rod ends", search: "tie rod end", categories: ["Tie Rods"], note: "Inner and outer are separate parts." },
      { key: "mounts", name: "Strut mounts", search: "strut mount", categories: ["Strut Mounts"] },
      { key: "shocks", name: "Shock absorbers", search: "front shock absorber", categories: ["Struts & Shocks"], note: "Replace in pairs across the axle." },
    ],
  },
  {
    slug: "rear-suspension-refresh",
    name: "Rear suspension refresh",
    summary: "Arms, bushings, links, springs and dampers at the rear of the car.",
    roles: [
      { key: "arms", name: "Arms and bushings", search: "rear arm bushing", categories: ["Control Arms"] },
      { key: "links", name: "Sway bar links", search: "rear sway bar link", categories: ["Sway Bar Links"] },
      { key: "springs", name: "Coil springs", search: "rear coil spring", categories: ["Coil Springs"], note: "Replace in pairs across the axle." },
      { key: "shocks", name: "Shock absorbers", search: "rear shock absorber", categories: ["Struts & Shocks"], note: "Replace in pairs across the axle." },
    ],
  },
  {
    slug: "brake-service",
    name: "Brake service",
    summary: "Pads and discs for one axle, with the sensor and hoses that are checked at the same time.",
    roles: [
      { key: "pads", name: "Brake pads", search: "brake pads", categories: ["Brake Pads"], note: "A set covers one axle. Front and rear sets differ." },
      { key: "discs", name: "Brake discs", search: "brake disc", categories: ["Brake Discs & Rotors"], note: "Sold singly unless the listing says pair. Check the diameter." },
      { key: "sensors", name: "Pad wear sensors", search: "brake pad wear sensor", categories: ["Brakes"], title: /wear|sensor/i },
      { key: "hoses", name: "Brake hoses", search: "brake hose", categories: ["Brake Hoses & Lines"] },
    ],
  },
  {
    slug: "engine-service",
    name: "Engine service",
    summary: "The filters and plugs changed at a service. Engines differ within a model, so check each number.",
    roles: [
      { key: "oil-filter", name: "Oil filter", search: "oil filter", categories: ["Oil Filters"] },
      { key: "air-filter", name: "Air filter", search: "air filter", categories: ["Air Filters"] },
      { key: "cabin-filter", name: "Cabin filter", search: "cabin filter", categories: ["Cabin Air Filters"] },
      { key: "fuel-filter", name: "Fuel filter", search: "fuel filter", categories: ["Fuel System"], title: /filter/i },
      { key: "plugs", name: "Spark plugs", search: "spark plug", categories: ["Spark Plugs"], note: "Petrol engines only. One for each cylinder." },
    ],
  },
  {
    slug: "cooling-refresh",
    name: "Cooling refresh",
    summary: "The pump, thermostat and plastic parts of the cooling circuit that age together.",
    roles: [
      { key: "pump", name: "Water pump", search: "water pump", categories: ["Water Pumps"] },
      { key: "thermostat", name: "Thermostat", search: "thermostat", categories: ["Thermostats"] },
      { key: "hoses", name: "Coolant hoses", search: "coolant hose", categories: ["Radiator Hoses"] },
      { key: "tank", name: "Expansion tank", search: "expansion tank", categories: ["Cooling"], title: /tank|reservoir|cap/i },
    ],
  },
  {
    slug: "drive-belt",
    name: "Drive belt",
    summary: "The belt that drives the alternator and pumps, with the tensioner and pulleys it runs on.",
    roles: [
      { key: "belt", name: "Belt", search: "drive belt", categories: ["Engine"], title: /belt/i },
      { key: "tensioner", name: "Tensioner", search: "belt tensioner", categories: ["Engine", "Timing Belts & Chains"], title: /tension/i },
      { key: "pulley", name: "Idler pulleys", search: "idler pulley", categories: ["Engine"], title: /pulley/i },
    ],
  },
];

export function kitJob(slug: string): KitJob | null {
  return KIT_JOBS.find((job) => job.slug === slug) ?? null;
}

/** Whether a listing is the part a role asks for, read from its own title. */
export function fillsRole(role: KitRole, part: Pick<Part, "title">): boolean {
  const placed = placeByTitle(part.title);
  if (!placed || !role.categories.includes(placed.category)) return false;
  return role.title ? role.title.test(part.title) : true;
}

/** The search a role runs for one car: new parts only. */
export function kitRoleParams(role: KitRole, make: string, model: string): URLSearchParams {
  return new URLSearchParams({ make, q: `${model} ${role.search}`.trim(), condition: "NEW" });
}

export interface KitRoleResult {
  role: KitRole;
  parts: Part[];
  /** The same search on the search page, for the buyer who wants every result. */
  searchHref: string;
}

const PER_ROLE = 4;

/**
 * New parts in stock for each role of a job, for one make and model. A search
 * the catalogue loosened to find something is not used: a loosened result is
 * not for this car.
 */
export async function getKitParts(job: KitJob, make: string, model: string): Promise<KitRoleResult[]> {
  return Promise.all(
    job.roles.map(async (role) => {
      const params = kitRoleParams(role, make, model);
      const searchHref = `/search?${params}`;
      const query = new URLSearchParams(params);
      query.set("pageSize", "12");
      const results = await fetchCatalogue<BrowseResponse>(`${INTERNAL_API_URL}/search/parts?${query}`, {
        next: { revalidate: 300, tags: ["kits"] },
        signal: AbortSignal.timeout(12_000),
      }).catch(() => null);
      const usable = results && !results.relaxed ? results.items : [];
      return { role, parts: usable.filter((part) => fillsRole(role, part)).slice(0, PER_ROLE), searchHref };
    }),
  );
}
