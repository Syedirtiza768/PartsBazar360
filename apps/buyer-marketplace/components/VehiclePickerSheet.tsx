"use client";

import { useState, type ReactNode } from "react";
import { Sheet } from "@repo/ui/sheet";
import { VehiclePicker, type VehicleMakeOption } from "./VehiclePicker";
import { useT } from "@/lib/i18n/client";

/** A button that opens the vehicle picker over the page, keeping the task behind it. */
export function VehiclePickerSheet({
  children,
  className,
  goToResults = false,
  initialMakes,
}: {
  children: ReactNode;
  className?: string;
  /** Open the parts listed for the vehicle afterwards. */
  goToResults?: boolean;
  initialMakes?: VehicleMakeOption[];
}) {
  const [open, setOpen] = useState(false);
  const t = useT();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("picker.title")} size="md">
        <VehiclePicker
          bare
          initialMakes={initialMakes}
          goToResults={goToResults}
          onDone={() => setOpen(false)}
        />
      </Sheet>
    </>
  );
}
