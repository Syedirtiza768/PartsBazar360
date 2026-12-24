/**
 * What a buyer's account remembers: vehicles and saved parts.
 *
 * A guest's lists live on the device. At sign-in the device's lists and the
 * account's are joined, and from then on each change goes to both. These
 * functions decide what to send and what to keep; they make no requests, so
 * the rules can be tested without a server.
 *
 * The rule for both lists: something on the device that the account has
 * never seen is added to the account. Something the account once held and no
 * longer does was removed on another device, so it is removed here too
 * rather than put back.
 */
import type { SavedVehicle } from "./garage-context";

/** One entry of `GET /garage`. */
export interface AccountVehicle {
  id: string;
  vehicleConfigId: string;
  nickname?: string | null;
  createdAt?: string;
  vehicleConfig?: {
    trim?: string | null;
    engine?: string | null;
    transmission?: string | null;
    generation?: {
      name?: string | null;
      startYear?: number | null;
      endYear?: number | null;
      model?: { name?: string | null; make?: { name?: string | null } | null } | null;
    } | null;
  } | null;
}

/** An account's vehicle in the shape the storefront keeps. The id is the device's own. */
export function accountVehicleToSaved(row: AccountVehicle, deviceId: string): SavedVehicle {
  const generation = row.vehicleConfig?.generation;
  return {
    id: deviceId,
    serverId: row.id,
    configId: row.vehicleConfigId,
    makeName: generation?.model?.make?.name ?? "",
    modelName: generation?.model?.name ?? "",
    generationName: generation?.name ?? "",
    startYear: generation?.startYear ?? null,
    endYear: generation?.endYear ?? null,
    trim: row.vehicleConfig?.trim ?? null,
    engine: row.vehicleConfig?.engine ?? null,
    transmission: row.vehicleConfig?.transmission ?? null,
    nickname: row.nickname ?? null,
    addedAt: row.createdAt ?? new Date().toISOString(),
  };
}

export interface GarageSyncPlan {
  /** The device's list after the join, before uploads return their ids. */
  vehicles: SavedVehicle[];
  /** Device vehicles the account has never held: send these. */
  upload: SavedVehicle[];
}

/**
 * Join the device's vehicles with the account's. The device's own entry is
 * kept where both have the vehicle, so its id (and the active vehicle) does
 * not change and a VIN typed on this device stays on this device.
 */
export function planGarageSync(
  device: SavedVehicle[],
  account: AccountVehicle[],
  newId: () => string,
): GarageSyncPlan {
  const byConfig = new Map(account.map((row) => [row.vehicleConfigId, row]));
  const vehicles: SavedVehicle[] = [];
  const upload: SavedVehicle[] = [];
  const kept = new Set<string>();

  for (const vehicle of device) {
    if (kept.has(vehicle.configId)) continue;
    const row = byConfig.get(vehicle.configId);
    if (row) {
      vehicles.push({ ...vehicle, serverId: row.id, nickname: row.nickname ?? vehicle.nickname ?? null });
    } else if (vehicle.serverId) {
      continue; // The account held it and no longer does: removed elsewhere.
    } else {
      vehicles.push(vehicle);
      upload.push(vehicle);
    }
    kept.add(vehicle.configId);
  }

  for (const row of account) {
    if (kept.has(row.vehicleConfigId)) continue;
    const saved = accountVehicleToSaved(row, newId());
    // A vehicle whose names did not come back cannot be shown.
    if (saved.makeName && saved.modelName) vehicles.push(saved);
    kept.add(row.vehicleConfigId);
  }

  return { vehicles, upload };
}

export interface SavedPartsSyncPlan {
  /** On the device, never seen by the account: send these. */
  upload: string[];
  /** On the device and once on the account, now gone from it: remove here. */
  drop: string[];
  /** On the account and not on the device: load these. */
  fetch: string[];
}

/** The same join for saved parts, by part id. `synced` is what the account was last known to hold. */
export function planSavedPartsSync(device: string[], account: string[], synced: string[]): SavedPartsSyncPlan {
  const onAccount = new Set(account);
  const onDevice = new Set(device);
  const wasSynced = new Set(synced);
  return {
    upload: device.filter((id) => !onAccount.has(id) && !wasSynced.has(id)),
    drop: device.filter((id) => !onAccount.has(id) && wasSynced.has(id)),
    fetch: account.filter((id) => !onDevice.has(id)),
  };
}
