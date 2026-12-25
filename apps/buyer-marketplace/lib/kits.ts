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
import type { MessageKey } from "@/lib/i18n";
import type { BrowseResponse, Part } from "@/lib/types";

export interface KitRole {
  key: string;
  /** What the buyer reads: "Brake pads". */
  name: string;
  /** The message that holds `name` in the buyer's language. */
  nameKey: MessageKey;
  /** The words searched for, after the model. */
  search: string;
  /** Storefront categories a result's title must place it in. */
  categories: string[];
  /** A further test on the title, where the category holds more than the role. */
  title?: RegExp;
  /** One plain line on choosing: side, axle, quantity. */
  note?: string;
  /** The message that holds `note`. */
  noteKey?: MessageKey;
}

export interface KitJob {
  slug: string;
  name: string;
  nameKey: MessageKey;
  summary: string;
  summaryKey: MessageKey;
  roles: KitRole[];
}

export const KIT_JOBS: KitJob[] = [
  {
    slug: "front-suspension-refresh",
    name: "Front suspension refresh",
    nameKey: "listing.kitJobFrontSuspension",
    summary: "The joints, arms and dampers that wear together at the front of the car.",
    summaryKey: "listing.kitJobFrontSuspensionSummary",
    roles: [
      { key: "arms", name: "Control arms", nameKey: "listing.kitRoleControlArms", search: "front control arm", categories: ["Control Arms"], note: "Left and right differ, and so do upper and lower. Check each side.", noteKey: "listing.kitNoteSides" },
      { key: "ball-joints", name: "Ball joints", nameKey: "listing.kitRoleBallJoints", search: "ball joint", categories: ["Ball Joints"] },
      { key: "links", name: "Sway bar links", nameKey: "listing.kitRoleSwayBarLinks", search: "sway bar link", categories: ["Sway Bar Links"], note: "One for each side.", noteKey: "listing.kitNoteEachSide" },
      { key: "tie-rods", name: "Tie rod ends", nameKey: "listing.kitRoleTieRodEnds", search: "tie rod end", categories: ["Tie Rods"], note: "Inner and outer are separate parts.", noteKey: "listing.kitNoteInnerOuter" },
      { key: "mounts", name: "Strut mounts", nameKey: "listing.kitRoleStrutMounts", search: "strut mount", categories: ["Strut Mounts"] },
      { key: "shocks", name: "Shock absorbers", nameKey: "listing.kitRoleShockAbsorbers", search: "front shock absorber", categories: ["Struts & Shocks"], note: "Replace in pairs across the axle.", noteKey: "listing.kitNotePairs" },
    ],
  },
  {
    slug: "rear-suspension-refresh",
    name: "Rear suspension refresh",
    nameKey: "listing.kitJobRearSuspension",
    summary: "Arms, bushings, links, springs and dampers at the rear of the car.",
    summaryKey: "listing.kitJobRearSuspensionSummary",
    roles: [
      { key: "arms", name: "Arms and bushings", nameKey: "listing.kitRoleArmsBushings", search: "rear arm bushing", categories: ["Control Arms"] },
      { key: "links", name: "Sway bar links", nameKey: "listing.kitRoleSwayBarLinks", search: "rear sway bar link", categories: ["Sway Bar Links"] },
      { key: "springs", name: "Coil springs", nameKey: "listing.kitRoleCoilSprings", search: "rear coil spring", categories: ["Coil Springs"], note: "Replace in pairs across the axle.", noteKey: "listing.kitNotePairs" },
      { key: "shocks", name: "Shock absorbers", nameKey: "listing.kitRoleShockAbsorbers", search: "rear shock absorber", categories: ["Struts & Shocks"], note: "Replace in pairs across the axle.", noteKey: "listing.kitNotePairs" },
    ],
  },
  {
    slug: "brake-service",
    name: "Brake service",
    nameKey: "listing.kitJobBrakes",
    summary: "Pads and discs for one axle, with the sensor and hoses that are checked at the same time.",
    summaryKey: "listing.kitJobBrakesSummary",
    roles: [
      { key: "pads", name: "Brake pads", nameKey: "listing.kitRoleBrakePads", search: "brake pads", categories: ["Brake Pads"], note: "A set covers one axle. Front and rear sets differ.", noteKey: "listing.kitNotePadSet" },
      { key: "discs", name: "Brake discs", nameKey: "listing.kitRoleBrakeDiscs", search: "brake disc", categories: ["Brake Discs & Rotors"], note: "Sold singly unless the listing says pair. Check the diameter.", noteKey: "listing.kitNoteDiscs" },
      { key: "sensors", name: "Pad wear sensors", nameKey: "listing.kitRolePadSensors", search: "brake pad wear sensor", categories: ["Brakes"], title: /wear|sensor/i },
      { key: "hoses", name: "Brake hoses", nameKey: "listing.kitRoleBrakeHoses", search: "brake hose", categories: ["Brake Hoses & Lines"] },
    ],
  },
  {
    slug: "engine-service",
    name: "Engine service",
    nameKey: "listing.kitJobEngine",
    summary: "The filters and plugs changed at a service. Engines differ within a model, so check each number.",
    summaryKey: "listing.kitJobEngineSummary",
    roles: [
      { key: "oil-filter", name: "Oil filter", nameKey: "listing.kitRoleOilFilter", search: "oil filter", categories: ["Oil Filters"] },
      { key: "air-filter", name: "Air filter", nameKey: "listing.kitRoleAirFilter", search: "air filter", categories: ["Air Filters"] },
      { key: "cabin-filter", name: "Cabin filter", nameKey: "listing.kitRoleCabinFilter", search: "cabin filter", categories: ["Cabin Air Filters"] },
      { key: "fuel-filter", name: "Fuel filter", nameKey: "listing.kitRoleFuelFilter", search: "fuel filter", categories: ["Fuel System"], title: /filter/i },
      { key: "plugs", name: "Spark plugs", nameKey: "listing.kitRoleSparkPlugs", search: "spark plug", categories: ["Spark Plugs"], note: "Petrol engines only. One for each cylinder.", noteKey: "listing.kitNotePlugs" },
    ],
  },
  {
    slug: "cooling-refresh",
    name: "Cooling refresh",
    nameKey: "listing.kitJobCooling",
    summary: "The pump, thermostat and plastic parts of the cooling circuit that age together.",
    summaryKey: "listing.kitJobCoolingSummary",
    roles: [
      { key: "pump", name: "Water pump", nameKey: "listing.kitRoleWaterPump", search: "water pump", categories: ["Water Pumps"] },
      { key: "thermostat", name: "Thermostat", nameKey: "listing.kitRoleThermostat", search: "thermostat", categories: ["Thermostats"] },
      { key: "hoses", name: "Coolant hoses", nameKey: "listing.kitRoleCoolantHoses", search: "coolant hose", categories: ["Radiator Hoses"] },
      { key: "tank", name: "Expansion tank", nameKey: "listing.kitRoleExpansionTank", search: "expansion tank", categories: ["Cooling"], title: /tank|reservoir|cap/i },
    ],
  },
  {
    slug: "drive-belt",
    name: "Drive belt",
    nameKey: "listing.kitJobDriveBelt",
    summary: "The belt that drives the alternator and pumps, with the tensioner and pulleys it runs on.",
    summaryKey: "listing.kitJobDriveBeltSummary",
    roles: [
      { key: "belt", name: "Belt", nameKey: "listing.kitRoleBelt", search: "drive belt", categories: ["Engine"], title: /belt/i },
      { key: "tensioner", name: "Tensioner", nameKey: "listing.kitRoleTensioner", search: "belt tensioner", categories: ["Engine", "Timing Belts & Chains"], title: /tension/i },
      { key: "pulley", name: "Idler pulleys", nameKey: "listing.kitRoleIdlerPulleys", search: "idler pulley", categories: ["Engine"], title: /pulley/i },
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
