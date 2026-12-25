"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { handToSupport } from "@/lib/private-handoff";
import { matchMake, readVin, takeVinHandoff, type VinReading } from "@/lib/vin";
import type { VehicleMakeOption, VehiclePreset } from "./VehiclePicker";

const ERRORS: Record<"empty" | "length" | "characters" | "check", MessageKey> = {
  empty: "vin.errEmpty",
  length: "vin.errLength",
  characters: "vin.errCharacters",
  check: "vin.errCheck",
};

/**
 * Reads a chassis number on this device and starts the vehicle picker from
 * what it states: the make, and the model year where the maker puts one in
 * the number. It does not state the model, so the buyer chooses that. The
 * number is not sent anywhere; it is kept with the saved vehicle on the device.
 */
export function ChassisLookup({
  makes,
  onRead,
}: {
  /** The makes the vehicle list offers, to say plainly when a make is not among them. */
  makes: VehicleMakeOption[];
  onRead: (preset: VehiclePreset | null) => void;
}) {
  const router = useRouter();
  const t = useT();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<VinReading | null>(null);
  const [chosenMake, setChosenMake] = useState<string | null>(null);

  const read = (text: string) => {
    const result = readVin(text);
    if (!result.ok) {
      setReading(null);
      setChosenMake(null);
      setError(t(ERRORS[result.reason], { length: result.length }));
      onRead(null);
      return;
    }
    setError(null);
    setReading(result.reading);
    setValue(result.reading.vin);
    const only = result.reading.makes.length === 1 ? (result.reading.makes[0] ?? null) : null;
    setChosenMake(only);
    onRead({ makeNames: only ? [only] : [], years: result.reading.years, vin: result.reading.vin });
  };

  // A number typed in the search field arrives here through this tab's storage.
  useEffect(() => {
    const handed = takeVinHandoff();
    if (handed) {
      setValue(handed);
      read(handed);
    }
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    read(value);
  };

  const choose = (make: string) => {
    if (!reading) return;
    setChosenMake(make);
    onRead({ makeNames: [make], years: reading.years, vin: reading.vin });
  };

  const clear = () => {
    setValue("");
    setReading(null);
    setChosenMake(null);
    setError(null);
    onRead(null);
  };

  const listed = (make: string) => makes.length === 0 || Boolean(matchMake([make], makes));
  const offered = reading?.makes.filter(listed) ?? [];
  const notListed = reading && reading.makes.length > 0 && offered.length === 0 ? (reading.makes[0] ?? null) : null;

  return (
    <section aria-labelledby="chassis-title" data-chassis-lookup className="panel p-4 sm:p-6">
      <h2 id="chassis-title" className="section-title">{t("vin.title")}</h2>
      <form onSubmit={submit} className="mt-3 grid gap-3" noValidate>
        <Input
          label={t("vin.label")}
          name="chassis-number"
          value={value}
          onChange={(event) => {
            setValue(event.target.value.toUpperCase());
            setError(null);
          }}
          maxLength={24}
          dir="ltr"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          error={error ?? undefined}
          hint={t("vin.hint")}
        />
        <Button type="submit" variant="outline" className="sm:justify-self-start">{t("vin.read")}</Button>
      </form>

      {reading && (
        <div role="status" data-chassis-reading className="mt-4 border-t border-slate-200 pt-4 text-graphite-800">
          {reading.corrected && <p className="mb-2 text-sm text-graphite-600">{t("vin.corrected")}</p>}

          {reading.makes.length === 0 ? (
            <p>{t("vin.makeUnknown", { code: reading.makerCode })}</p>
          ) : notListed ? (
            <>
              <p className="font-semibold text-graphite-950">{t("vin.makeOne", { make: notListed })}</p>
              <p className="mt-1">{t("vin.makeNotListed", { make: notListed })}</p>
              <button
                type="button"
                className="text-link mt-2 min-h-touch"
                onClick={() => {
                  // The buyer chooses to send it: it goes into the help form, never an address.
                  handToSupport(`VIN: ${reading.vin}\nPart I need: `);
                  router.push("/support?category=FITMENT");
                }}
              >
                {t("vin.askUs")}
              </button>
            </>
          ) : (
            <>
              {offered.length === 1 || chosenMake ? (
                <p className="font-semibold text-graphite-950" data-chassis-make>
                  {t("vin.makeOne", { make: chosenMake ?? offered[0] ?? "" })}
                </p>
              ) : (
                <p className="font-semibold text-graphite-950">{t("vin.makeShared", { code: reading.makerCode })}</p>
              )}
              {offered.length > 1 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {offered.map((make) => (
                    <Button key={make} type="button" size="sm" variant={chosenMake === make ? "primary" : "outline"} onClick={() => choose(make)} aria-pressed={chosenMake === make}>
                      {make}
                    </Button>
                  ))}
                </div>
              )}
              <p className="mt-1 text-sm text-graphite-700">
                {reading.builtIn && <>{t("vin.builtIn", { country: t(`vin.country.${reading.builtIn}` as MessageKey) })} </>}
                {reading.years.length === 1
                  ? t("vin.yearOne", { year: reading.years[0] ?? "" })
                  : reading.years.length > 1
                    ? t("vin.yearTwo", { a: reading.years[0] ?? "", b: reading.years[1] ?? "" })
                    : t("vin.yearNone")}
              </p>
              <p className="mt-2">{t("vin.next")}</p>
              <p className="mt-1 text-sm text-graphite-600">{t("vin.keptNote")}</p>
            </>
          )}
          <button type="button" onClick={clear} className="text-link mt-2 min-h-touch text-sm">{t("vin.another")}</button>
        </div>
      )}
    </section>
  );
}
