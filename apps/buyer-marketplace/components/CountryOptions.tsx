import { SHIPPING_COUNTRIES } from "@/lib/shipping-destination";

/** Gulf countries first: most orders go there, and the full list is long. */
const NEARBY = ["UAE", "United Arab Emirates", "Saudi Arabia", "Kuwait", "Qatar", "Bahrain", "Oman"].filter((name) => SHIPPING_COUNTRIES.includes(name));

export function CountryOptions() {
  return (
    <>
      <optgroup label="Gulf">{NEARBY.map((name) => <option key={name} value={name}>{name}</option>)}</optgroup>
      <optgroup label="All countries">
        {SHIPPING_COUNTRIES.filter((name) => !NEARBY.includes(name)).map((name) => <option key={name} value={name}>{name}</option>)}
      </optgroup>
    </>
  );
}
