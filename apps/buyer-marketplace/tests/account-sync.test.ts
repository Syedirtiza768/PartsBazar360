import assert from "node:assert/strict";
import { test } from "node:test";
import { accountVehicleToSaved, planGarageSync, planSavedPartsSync, type AccountVehicle } from "@/lib/account-sync";
import type { SavedVehicle } from "@/lib/garage-context";

const device = (id: string, configId: string, fields: Partial<SavedVehicle> = {}): SavedVehicle => ({
  id, configId, makeName: "BMW", modelName: "335i", generationName: "E90", addedAt: "2026-12-01T00:00:00.000Z", ...fields,
});
const account = (id: string, vehicleConfigId: string, nickname: string | null = null): AccountVehicle => ({
  id, vehicleConfigId, nickname, createdAt: "2026-12-20T00:00:00.000Z",
  vehicleConfig: { trim: "M Sport", engine: "3.0L", generation: { name: "F30", startYear: 2012, endYear: 2018, model: { name: "328i", make: { name: "BMW" } } } },
});
let n = 0;
const newId = () => `new-${++n}`;

test("an account vehicle reads like a device vehicle", () => {
  assert.deepEqual(accountVehicleToSaved(account("uv1", "c1", "Daily"), "d1"), {
    id: "d1", serverId: "uv1", configId: "c1", makeName: "BMW", modelName: "328i", generationName: "F30",
    startYear: 2012, endYear: 2018, trim: "M Sport", engine: "3.0L", transmission: null, nickname: "Daily",
    addedAt: "2026-12-20T00:00:00.000Z",
  });
});

test("at sign-in the device's vehicles join the account's", () => {
  const plan = planGarageSync(
    [device("a", "c1", { vin: "ONLY-ON-THIS-PHONE" }), device("b", "c2")],
    [account("uv1", "c1", "Daily"), account("uv3", "c3")],
    newId,
  );
  // Both have c1: the device's entry stays (same id, its VIN), linked to the account's.
  assert.deepEqual(plan.vehicles.map((v) => [v.id, v.configId, v.serverId ?? null]), [["a", "c1", "uv1"], ["b", "c2", null], ["new-1", "c3", "uv3"]]);
  assert.equal(plan.vehicles[0]!.vin, "ONLY-ON-THIS-PHONE");
  assert.equal(plan.vehicles[0]!.nickname, "Daily");
  // Only the vehicle the account never held is sent.
  assert.deepEqual(plan.upload.map((v) => v.configId), ["c2"]);
});

test("a vehicle removed on another device is removed here, not put back", () => {
  const plan = planGarageSync([device("a", "c1", { serverId: "uv1" }), device("b", "c2")], [], newId);
  assert.deepEqual(plan.vehicles.map((v) => v.configId), ["c2"]);
  assert.deepEqual(plan.upload.map((v) => v.configId), ["c2"]);
});

test("the same vehicle twice is one vehicle, and a nameless one is not shown", () => {
  const twice = planGarageSync([device("a", "c1"), device("b", "c1")], [], newId);
  assert.equal(twice.vehicles.length, 1);
  const nameless = planGarageSync([], [{ id: "uv9", vehicleConfigId: "c9" }], newId);
  assert.deepEqual(nameless.vehicles, []);
});

test("saved parts: send the new, drop what was removed elsewhere, load the rest", () => {
  assert.deepEqual(
    planSavedPartsSync(["new-here", "both", "removed-elsewhere"], ["both", "from-other-device"], ["both", "removed-elsewhere"]),
    { upload: ["new-here"], drop: ["removed-elsewhere"], fetch: ["from-other-device"] },
  );
  // First sign-in on a device: everything on it is new to the account.
  assert.deepEqual(planSavedPartsSync(["a", "b"], [], []), { upload: ["a", "b"], drop: [], fetch: [] });
  // Nothing to do when both agree.
  assert.deepEqual(planSavedPartsSync(["a"], ["a"], ["a"]), { upload: [], drop: [], fetch: [] });
});
