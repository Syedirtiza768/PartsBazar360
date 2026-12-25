import { numberLocale, translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { publicLabel } from "@/lib/part-view";
import type { SalvageUnit } from "@/lib/types";

/** Facts recorded for this exact used unit. Unrecorded facts are not listed. */
export async function SalvagePanel({ units, className }: { units: SalvageUnit[]; className?: string }) {
  const unit = units[0];
  if (!unit) return null;
  const lang = await getLang();
  const t = translator(lang);
  const donor = unit.donorVehicle;
  const missing = unit.missingComponents?.filter(Boolean) ?? [];
  const facts: Array<[string, string | null]> = [
    [t("part.cameOff"), publicLabel([donor?.modelYear, donor?.make, donor?.model, donor?.trim].filter(Boolean).join(" "))],
    [t("part.vehicleMileage"), typeof donor?.mileage === "number" ? `${donor.mileage.toLocaleString(numberLocale(lang))} ${donor.mileageUnit || "km"}` : null],
    [t("part.grade"), publicLabel(unit.conditionGrade)],
    [t("part.tested"), publicLabel(unit.testedStatus)],
    [t("part.damage"), publicLabel(unit.damageNotes)],
    [t("part.missingPieces"), missing.length ? missing.join(", ") : null],
    [t("part.warranty"), publicLabel(unit.warranty)],
  ];
  const known = facts.filter(([, value]) => value);
  if (!known.length) return null;

  return (
    <section aria-labelledby="unit" className={className}>
      <h2 id="unit" className="section-title">{t("part.thisUsedPart")}</h2>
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
