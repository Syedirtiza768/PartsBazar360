/**
 * The order of the vehicles table on a part page.
 *
 * The API sends rows oldest first, so a control arm for a 2012 car opened
 * with 1975 models and the buyer's own car sat behind "Show all 227
 * vehicles". The rows are the same; only their order changes:
 *
 *   1. the buyer's chosen vehicle,
 *   2. the vehicle the listing's title names,
 *   3. everything else, newest first.
 *
 * Nothing is added or removed, and no row is called a fit.
 */
import type { CompatibilityRow } from "./types";

export interface RowVehicle {
  makeName?: string | null;
  modelName?: string | null;
  startYear?: number | null;
  endYear?: number | null;
}

const same = (a: unknown, b: unknown) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** The last year a row covers: 2014 for 2014, for "2007-2014" and for "2007–2014". */
export function rowYear(row: CompatibilityRow): number {
  const years = String(row.year ?? "").match(/(19|20)\d{2}/g);
  return years ? Math.max(...years.map(Number)) : 0;
}

function rowSpan(row: CompatibilityRow): [number, number] | null {
  const years = String(row.year ?? "").match(/(19|20)\d{2}/g)?.map(Number);
  return years?.length ? [Math.min(...years), Math.max(...years)] : null;
}

const overlaps = (span: [number, number] | null, from?: number | null, to?: number | null) => {
  if (!span || (!from && !to)) return true;
  return span[1] >= (from ?? to ?? 0) && span[0] <= (to ?? from ?? 9999);
};

/** The years a title opens with: "2007-2014 BMW 335i …" or "2011 Chevrolet …". */
function titleYears(title: string): [number, number] | null {
  const span = title.match(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})\b/);
  if (span) return [Number(span[1]), Number(span[2])];
  const one = title.match(/\b((?:19|20)\d{2})\b/);
  return one ? [Number(one[1]), Number(one[1])] : null;
}

const namesWord = (text: string, word: string) =>
  word.length >= 2 &&
  new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`, "i").test(text);

export function orderVehicleRows(
  rows: CompatibilityRow[],
  context: { vehicle?: RowVehicle | null; title?: string | null } = {},
): CompatibilityRow[] {
  const { vehicle } = context;
  const title = context.title ?? "";
  const years = titleYears(title);

  const rank = (row: CompatibilityRow): number => {
    const span = rowSpan(row);
    if (
      vehicle?.makeName && vehicle.modelName &&
      same(row.make, vehicle.makeName) && same(row.model, vehicle.modelName) &&
      overlaps(span, vehicle.startYear, vehicle.endYear)
    ) return 0;
    if (namesWord(title, String(row.model ?? "").trim()) && overlaps(span, years?.[0], years?.[1])) return 1;
    return 2;
  };

  return rows
    .map((row, index) => ({ row, index, rank: rank(row), year: rowYear(row) }))
    .sort((a, b) =>
      a.rank - b.rank ||
      b.year - a.year ||
      String(a.row.make ?? "").localeCompare(String(b.row.make ?? "")) ||
      String(a.row.model ?? "").localeCompare(String(b.row.model ?? "")) ||
      a.index - b.index)
    .map((entry) => entry.row);
}
