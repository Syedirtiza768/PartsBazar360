/**
 * The vehicle picker's catalogue, built from the vehicle configurations that
 * the buyer search index actually lists parts for.
 *
 * The picker used to read the raw vehicle tables, which hold every make ever
 * imported: 84 of 191 makes had nothing behind them, `TOYOTA` sat beside
 * `Toyota`, and a model's "generation" list was one entry per year plus
 * overlapping ranges. Building the options from the configurations that have
 * parts means every choice leads somewhere, and the same names are merged
 * instead of listed twice.
 *
 * Nothing here infers fitment. A configuration is offered under a year only
 * when its own generation row covers that year, and choosing an option still
 * selects exactly one stored configuration.
 */

export interface CatalogConfigurationRow {
  id: string;
  trim: string | null;
  engine: string | null;
  transmission: string | null;
  generation: {
    id: string;
    name: string;
    startYear: number | null;
    endYear: number | null;
    model: {
      id: string;
      name: string;
      make: { id: string; name: string };
    };
  };
}

export interface PickerOption {
  id: string;
  name: string;
}

export interface PickerYear {
  /** A four-digit year, or `undated` for configurations with no year range. */
  value: string;
  label: string;
}

export interface PickerConfiguration {
  id: string;
  trim: string | null;
  engine: string | null;
  transmission: string | null;
  generationId: string;
  generationName: string;
  startYear: number | null;
  endYear: number | null;
  /** Parts in the buyer index that list this configuration. */
  partCount: number;
}

export const UNDATED_YEAR = 'undated';

const MIN_YEAR = 1900;
/** An open-ended or mistyped range never expands past this many years. */
const MAX_YEAR_SPAN = 40;

/**
 * Spellings that name the same make but do not normalise to the same key.
 * Kept to cases with no second meaning.
 */
const MAKE_ALIASES: Record<string, string> = {
  vw: 'volkswagen',
};

/** Lower-case, no accents, letters and digits only: `Škoda` and `SKODA` match. */
export function normaliseVehicleName(name: string): string {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function makeKey(name: string): string {
  const key = normaliseVehicleName(name);
  return MAKE_ALIASES[key] ?? key;
}

/** Years a generation row covers. Empty when the row carries no start year. */
export function generationYears(
  startYear: number | null,
  endYear: number | null,
  currentYear: number,
): number[] {
  if (startYear == null || !Number.isFinite(startYear)) return [];
  const ceiling = currentYear + 1;
  const from = Math.trunc(startYear);
  if (from < MIN_YEAR || from > ceiling) return [];
  // No end year means the range is still open, which is how the old picker
  // printed it ("2019–now"). An end before the start is treated as one year.
  let to = endYear == null ? currentYear : Math.trunc(endYear);
  if (!Number.isFinite(to) || to < from) to = from;
  to = Math.min(to, ceiling, from + MAX_YEAR_SPAN);
  const years: number[] = [];
  for (let year = from; year <= to; year++) years.push(year);
  return years;
}

interface Member {
  id: string;
  name: string;
  parts: number;
  configs: number;
}

interface ModelGroup {
  key: string;
  members: Map<string, Member>;
  configurations: PickerConfiguration[];
}

interface MakeGroup {
  key: string;
  members: Map<string, Member>;
  models: Map<string, ModelGroup>;
}

function addMember(
  members: Map<string, Member>,
  id: string,
  name: string,
  parts: number,
) {
  const member = members.get(id);
  if (member) {
    member.parts += parts;
    member.configs += 1;
  } else {
    members.set(id, { id, name, parts, configs: 1 });
  }
}

/**
 * The member a merged group is shown as: the spelling with the most parts
 * behind it, so `Kia` (44 models) wins over `KIA` (29).
 */
function leadMember(members: Map<string, Member>): Member {
  return [...members.values()].sort(
    (a, b) =>
      b.parts - a.parts ||
      b.configs - a.configs ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  )[0];
}

function byName(a: PickerOption, b: PickerOption): number {
  return a.name.localeCompare(b.name, 'en', {
    sensitivity: 'base',
    numeric: true,
  });
}

export class VehicleCatalog {
  private readonly makeGroups = new Map<string, MakeGroup>();
  private readonly makeById = new Map<string, MakeGroup>();
  private readonly modelById = new Map<string, ModelGroup>();
  private readonly currentYear: number;

  constructor(
    rows: CatalogConfigurationRow[],
    partCounts: Map<string, number>,
    currentYear: number = new Date().getFullYear(),
  ) {
    this.currentYear = currentYear;
    for (const row of rows) {
      const parts = partCounts.get(row.id) ?? 0;
      // A configuration no part lists would be a dead end in the picker.
      if (parts <= 0) continue;
      const generation = row.generation;
      const model = generation?.model;
      const make = model?.make;
      if (!generation || !model || !make) continue;
      const mKey = makeKey(make.name);
      const moKey = normaliseVehicleName(model.name);
      if (!mKey || !moKey) continue;

      let makeGroup = this.makeGroups.get(mKey);
      if (!makeGroup) {
        makeGroup = { key: mKey, members: new Map(), models: new Map() };
        this.makeGroups.set(mKey, makeGroup);
      }
      addMember(makeGroup.members, make.id, make.name, parts);
      this.makeById.set(make.id, makeGroup);

      let modelGroup = makeGroup.models.get(moKey);
      if (!modelGroup) {
        modelGroup = { key: moKey, members: new Map(), configurations: [] };
        makeGroup.models.set(moKey, modelGroup);
      }
      addMember(modelGroup.members, model.id, model.name, parts);
      this.modelById.set(model.id, modelGroup);

      modelGroup.configurations.push({
        id: row.id,
        trim: row.trim ?? null,
        engine: row.engine ?? null,
        transmission: row.transmission ?? null,
        generationId: generation.id,
        generationName: generation.name,
        startYear: generation.startYear ?? null,
        endYear: generation.endYear ?? null,
        partCount: parts,
      });
    }
  }

  get makeCount(): number {
    return this.makeGroups.size;
  }

  get configurationCount(): number {
    let total = 0;
    for (const make of this.makeGroups.values())
      for (const model of make.models.values())
        total += model.configurations.length;
    return total;
  }

  makes(): PickerOption[] {
    return [...this.makeGroups.values()]
      .map((group) => {
        const lead = leadMember(group.members);
        return { id: lead.id, name: lead.name };
      })
      .sort(byName);
  }

  /**
   * Every make and model with its configurations, for reading a vehicle out
   * of a typed search. Same merging and same names as the picker shows.
   */
  lexiconInput(): Array<{
    name: string;
    models: Array<{
      name: string;
      configurations: Array<{
        id: string;
        startYear: number | null;
        endYear: number | null;
      }>;
    }>;
  }> {
    return [...this.makeGroups.values()].map((make) => ({
      name: leadMember(make.members).name,
      models: [...make.models.values()].map((model) => ({
        name: leadMember(model.members).name,
        configurations: model.configurations.map((config) => ({
          id: config.id,
          startYear: config.startYear,
          endYear: config.endYear,
        })),
      })),
    }));
  }

  /** `null` when the id is not a make this catalogue knows. */
  models(makeId: string): PickerOption[] | null {
    const group = this.makeById.get(makeId);
    if (!group) return null;
    return [...group.models.values()]
      .map((model) => {
        const lead = leadMember(model.members);
        return { id: lead.id, name: lead.name };
      })
      .sort(byName);
  }

  /** Newest first. `null` when the id is not a model this catalogue knows. */
  years(modelId: string): PickerYear[] | null {
    const model = this.modelById.get(modelId);
    if (!model) return null;
    const years = new Set<number>();
    let undated = false;
    for (const config of model.configurations) {
      const covered = generationYears(
        config.startYear,
        config.endYear,
        this.currentYear,
      );
      if (covered.length === 0) undated = true;
      for (const year of covered) years.add(year);
    }
    const options: PickerYear[] = [...years]
      .sort((a, b) => b - a)
      .map((year) => ({ value: String(year), label: String(year) }));
    if (undated)
      options.push({ value: UNDATED_YEAR, label: 'Year not listed' });
    return options;
  }

  /**
   * Configurations whose generation covers the year, the ones with the most
   * parts first. `null` when the id is not a model this catalogue knows.
   */
  configurations(modelId: string, year: string): PickerConfiguration[] | null {
    const model = this.modelById.get(modelId);
    if (!model) return null;
    const wanted = year === UNDATED_YEAR ? null : Number(year);
    if (wanted !== null && !Number.isInteger(wanted)) return [];
    return model.configurations
      .filter((config) => {
        const covered = generationYears(
          config.startYear,
          config.endYear,
          this.currentYear,
        );
        return wanted === null
          ? covered.length === 0
          : covered.includes(wanted);
      })
      .sort(
        (a, b) =>
          b.partCount - a.partCount ||
          (a.engine ?? '').localeCompare(b.engine ?? '') ||
          (a.trim ?? '').localeCompare(b.trim ?? '') ||
          a.id.localeCompare(b.id),
      );
  }
}
