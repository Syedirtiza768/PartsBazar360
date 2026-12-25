"use client";

import { randomId } from "@/lib/uuid";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { planGarageSync, type AccountVehicle } from "./account-sync";
import { API_BASE_URL } from "./api";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";

/**
 * The buyer's vehicles. A guest's live on the device (localStorage). For a
 * signed-in buyer the same list is also kept on the account (`/garage`): the
 * two are joined at sign-in by `planGarageSync`, and each change after that
 * goes to both. The device stays the source the pages read, so the garage
 * works the same signed in or out, and offline. A VIN stays on the device.
 */

export interface SavedVehicle {
  id: string;
  /** The account's id for this vehicle, once it is saved there. */
  serverId?: string | null;
  configId: string;
  makeName: string;
  modelName: string;
  generationName: string;
  startYear?: number | null;
  endYear?: number | null;
  trim?: string | null;
  engine?: string | null;
  transmission?: string | null;
  nickname?: string | null;
  vin?: string | null;
  addedAt: string;
}

const STORAGE_KEY = "pb360_garage_v1";

interface GarageState {
  vehicles: SavedVehicle[];
  activeId: string | null;
}

interface GarageContextValue {
  vehicles: SavedVehicle[];
  activeVehicle: SavedVehicle | null;
  /** True once localStorage has been read (avoids SSR/first-paint flicker). */
  ready: boolean;
  addVehicle: (vehicle: Omit<SavedVehicle, "id" | "addedAt">) => SavedVehicle;
  updateVehicle: (id: string, patch: Partial<Pick<SavedVehicle, "nickname" | "vin">>) => void;
  removeVehicle: (id: string) => void;
  setActive: (id: string | null) => void;
}

const GarageContext = createContext<GarageContextValue | undefined>(undefined);

function readStorage(): GarageState {
  if (typeof window === "undefined") return { vehicles: [], activeId: null };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { vehicles: [], activeId: null };
    const parsed = JSON.parse(raw) as GarageState;
    if (!Array.isArray(parsed.vehicles)) return { vehicles: [], activeId: null };
    return { vehicles: parsed.vehicles, activeId: parsed.activeId ?? null };
  } catch {
    return { vehicles: [], activeId: null };
  }
}

function writeStorage(state: GarageState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full/blocked — the garage degrades to session-only.
  }
}

export function GarageProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GarageState>({ vehicles: [], activeId: null });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setState(readStorage());
    setReady(true);
  }, []);

  // Callbacks and the sync below read the latest list without re-subscribing.
  const latest = useRef(state);
  const persist = useCallback((next: GarageState) => {
    latest.current = next;
    setState(next);
    writeStorage(next);
  }, []);
  useEffect(() => { latest.current = state; }, [state]);

  const { token, ready: authReady } = useAuth();
  /** A request to the account's garage. Failures are silent: the device list still works. */
  const account = useCallback(
    async (path: string, init: RequestInit = {}): Promise<unknown> => {
      if (!token) return null;
      try {
        const res = await fetch(`${API_BASE_URL}/garage${path}`, {
          ...init,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        });
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      }
    },
    [token],
  );

  // At sign-in (and on each page load while signed in): join the device's
  // vehicles with the account's.
  useEffect(() => {
    if (!ready || !authReady || !token) return;
    let cancelled = false;
    (async () => {
      const rows = await account("");
      if (cancelled || !Array.isArray(rows)) return;
      const plan = planGarageSync(latest.current.vehicles, rows as AccountVehicle[], randomId);
      const sent = await Promise.all(plan.upload.map((vehicle) =>
        account("", { method: "POST", body: JSON.stringify({ vehicleConfigId: vehicle.configId, nickname: vehicle.nickname ?? undefined }) })));
      if (cancelled) return;
      const serverIds = new Map(plan.upload.map((vehicle, i) => [vehicle.id, (sent[i] as AccountVehicle | null)?.id ?? null]));
      const vehicles = plan.vehicles.map((vehicle) =>
        serverIds.get(vehicle.id) ? { ...vehicle, serverId: serverIds.get(vehicle.id) } : vehicle);
      const activeId = vehicles.some((vehicle) => vehicle.id === latest.current.activeId) ? latest.current.activeId : null;
      persist({ vehicles, activeId });
    })();
    return () => { cancelled = true; };
  }, [ready, authReady, token, account, persist]);

  const addVehicle = useCallback(
    (vehicle: Omit<SavedVehicle, "id" | "addedAt">) => {
      const existing = state.vehicles.find((v) => v.configId === vehicle.configId);
      if (existing) {
        // A chassis number read for a car already saved is kept with it.
        const kept = vehicle.vin && vehicle.vin !== existing.vin ? { ...existing, vin: vehicle.vin } : existing;
        persist({ vehicles: state.vehicles.map((v) => (v.id === existing.id ? kept : v)), activeId: existing.id });
        return kept;
      }
      const saved: SavedVehicle = {
        ...vehicle,
        id: randomId(),
        addedAt: new Date().toISOString(),
      };
      persist({ vehicles: [saved, ...state.vehicles], activeId: saved.id });
      void account("", { method: "POST", body: JSON.stringify({ vehicleConfigId: saved.configId }) }).then((row) => {
        const serverId = (row as AccountVehicle | null)?.id;
        if (!serverId) return;
        const now = latest.current;
        persist({ ...now, vehicles: now.vehicles.map((v) => (v.id === saved.id ? { ...v, serverId } : v)) });
      });
      return saved;
    },
    [state, persist, account],
  );

  const updateVehicle = useCallback(
    (id: string, patch: Partial<Pick<SavedVehicle, "nickname" | "vin">>) => {
      persist({
        ...state,
        vehicles: state.vehicles.map((v) => (v.id === id ? { ...v, ...patch } : v)),
      });
      // The name goes to the account; the VIN stays on this device.
      const serverId = state.vehicles.find((v) => v.id === id)?.serverId;
      if (serverId && "nickname" in patch)
        void account(`/${serverId}`, { method: "PATCH", body: JSON.stringify({ nickname: patch.nickname ?? null }) });
    },
    [state, persist, account],
  );

  const removeVehicle = useCallback(
    (id: string) => {
      const serverId = state.vehicles.find((v) => v.id === id)?.serverId;
      persist({
        vehicles: state.vehicles.filter((v) => v.id !== id),
        activeId: state.activeId === id ? null : state.activeId,
      });
      if (serverId) void account(`/${serverId}`, { method: "DELETE" });
    },
    [state, persist, account],
  );

  const setActive = useCallback(
    (id: string | null) => {
      persist({ ...state, activeId: id });
    },
    [state, persist],
  );

  const activeVehicle = useMemo(
    () => state.vehicles.find((v) => v.id === state.activeId) ?? null,
    [state],
  );

  const value = useMemo(
    () => ({
      vehicles: state.vehicles,
      activeVehicle,
      ready,
      addVehicle,
      updateVehicle,
      removeVehicle,
      setActive,
    }),
    [state.vehicles, activeVehicle, ready, addVehicle, updateVehicle, removeVehicle, setActive],
  );

  return <GarageContext.Provider value={value}>{children}</GarageContext.Provider>;
}

export function useGarage() {
  const hydrated = useHydrated();
  const ctx = useContext(GarageContext);
  if (!ctx) throw new Error("useGarage must be used within a GarageProvider");
  return hydrated ? ctx : { ...ctx, vehicles: [], activeVehicle: null, ready: false };
}

/** "BMW 7 Series (F01/F02)" or the nickname when set. */
export function vehicleShortLabel(v: SavedVehicle): string {
  return v.nickname || `${v.makeName} ${v.modelName}`;
}

/** Full descriptor: "BMW 7 Series F01 (2008–2015) · 3.0L · Automatic". */
export function vehicleFullLabel(v: SavedVehicle): string {
  const years =
    v.startYear && v.endYear
      ? ` (${v.startYear}–${v.endYear})`
      : v.startYear
        ? ` (${v.startYear}–)`
        : "";
  const specs = [v.engine, v.transmission].filter(Boolean).join(" · ");
  return `${v.makeName} ${v.modelName} ${v.generationName}${years}${specs ? ` · ${specs}` : ""}`;
}
