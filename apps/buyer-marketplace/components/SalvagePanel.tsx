import { publicLabel } from "@/lib/part-view";
import type { SalvageUnit } from "@/lib/types";

/** Facts recorded for this exact used unit. Unrecorded facts are not listed. */
export function SalvagePanel({ units, className }: { units: SalvageUnit[]; className?: string }) {
  const unit = units[0];
  if (!unit) return null;
  const donor = unit.donorVehicle;
  const missing = unit.missingComponents?.filter(Boolean) ?? [];
  const facts: Array<[string, string | null]> = [
    ["Came off", publicLabel([donor?.modelYear, donor?.make, donor?.model, donor?.trim].filter(Boolean).join(" "))],
    ["Vehicle mileage", typeof donor?.mileage === "number" ? `${donor.mileage.toLocaleString("en-US")} ${donor.mileageUnit || "km"}` : null],
    ["Grade", publicLabel(unit.conditionGrade)],
    ["Tested", publicLabel(unit.testedStatus)],
    ["Damage", publicLabel(unit.damageNotes)],
    ["Missing pieces", missing.length ? missing.join(", ") : null],
    ["Warranty", publicLabel(unit.warranty)],
  ];
  const known = facts.filter(([, value]) => value);
  if (!known.length) return null;

  return (
    <section aria-labelledby="unit" className={className}>
      <h2 id="unit" className="section-title">This used part</h2>
      <dl className="mt-3">
        {known.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 border-b border-slate-200 py-2.5 last:border-0 sm:grid-cols-[14rem_minmax(0,1fr)]">
            <dt className="text-graphite-600">{label}</dt>
            <dd className="break-words text-graphite-950">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
