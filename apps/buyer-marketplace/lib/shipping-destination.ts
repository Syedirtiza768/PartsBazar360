import { translator, type MessageKey, type T } from "./i18n";

const STORAGE_KEY = "pb360_shipping_country";

/** Common ISO → shipping-destination labels the rate engine recognizes. */
const ISO_TO_DESTINATION: Record<string, string> = {
  AE: "UAE",
  GB: "United Kingdom",
  SA: "Saudi Arabia",
  US: "United States",
  CA: "Canada",
  AU: "Australia",
  DE: "Germany",
  FR: "France",
  NL: "Netherlands",
  IN: "India",
  PK: "Pakistan",
  BH: "Bahrain",
  KW: "Kuwait",
  QA: "Qatar",
  OM: "Oman",
};

/** All countries available in the shipping-address dropdown, alphabetised. */
export const SHIPPING_COUNTRIES: string[] = [
  "Afghanistan",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Antigua and Barbuda",
  "Argentina",
  "Armenia",
  "Australia",
  "Austria",
  "Azerbaijan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgium",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia and Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei",
  "Bulgaria",
  "Burkina Faso",
  "Burundi",
  "Cabo Verde",
  "Cambodia",
  "Cameroon",
  "Canada",
  "Central African Republic",
  "Chad",
  "Chile",
  "China",
  "Colombia",
  "Comoros",
  "Congo (DRC)",
  "Congo (Republic)",
  "Costa Rica",
  "Croatia",
  "Cuba",
  "Cyprus",
  "Czech Republic",
  "Denmark",
  "Djibouti",
  "Dominica",
  "Dominican Republic",
  "Ecuador",
  "Egypt",
  "El Salvador",
  "Equatorial Guinea",
  "Eritrea",
  "Estonia",
  "Eswatini",
  "Ethiopia",
  "Fiji",
  "Finland",
  "France",
  "Gabon",
  "Gambia",
  "Georgia",
  "Germany",
  "Ghana",
  "Greece",
  "Grenada",
  "Guatemala",
  "Guinea",
  "Guinea-Bissau",
  "Guyana",
  "Haiti",
  "Honduras",
  "Hungary",
  "Iceland",
  "India",
  "Indonesia",
  "Iran",
  "Iraq",
  "Ireland",
  "Israel",
  "Italy",
  "Jamaica",
  "Japan",
  "Jordan",
  "Kazakhstan",
  "Kenya",
  "Kiribati",
  "Kosovo",
  "Kuwait",
  "Kyrgyzstan",
  "Laos",
  "Latvia",
  "Lebanon",
  "Lesotho",
  "Liberia",
  "Libya",
  "Liechtenstein",
  "Lithuania",
  "Luxembourg",
  "Madagascar",
  "Malawi",
  "Malaysia",
  "Maldives",
  "Mali",
  "Malta",
  "Marshall Islands",
  "Mauritania",
  "Mauritius",
  "Mexico",
  "Micronesia",
  "Moldova",
  "Monaco",
  "Mongolia",
  "Montenegro",
  "Morocco",
  "Mozambique",
  "Myanmar",
  "Namibia",
  "Nauru",
  "Nepal",
  "Netherlands",
  "New Zealand",
  "Nicaragua",
  "Niger",
  "Nigeria",
  "North Korea",
  "North Macedonia",
  "Norway",
  "Oman",
  "Pakistan",
  "Palau",
  "Palestine",
  "Panama",
  "Papua New Guinea",
  "Paraguay",
  "Peru",
  "Philippines",
  "Poland",
  "Portugal",
  "Qatar",
  "Romania",
  "Russia",
  "Rwanda",
  "Saint Kitts and Nevis",
  "Saint Lucia",
  "Saint Vincent and the Grenadines",
  "Samoa",
  "San Marino",
  "Sao Tome and Principe",
  "Saudi Arabia",
  "Senegal",
  "Serbia",
  "Seychelles",
  "Sierra Leone",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "Solomon Islands",
  "Somalia",
  "South Africa",
  "South Korea",
  "South Sudan",
  "Spain",
  "Sri Lanka",
  "Sudan",
  "Suriname",
  "Sweden",
  "Switzerland",
  "Syria",
  "Taiwan",
  "Tajikistan",
  "Tanzania",
  "Thailand",
  "Timor-Leste",
  "Togo",
  "Tonga",
  "Trinidad and Tobago",
  "Tunisia",
  "Turkey",
  "Turkmenistan",
  "Tuvalu",
  "UAE",
  "Uganda",
  "Ukraine",
  "United Kingdom",
  "United States",
  "Uruguay",
  "Uzbekistan",
  "Vanuatu",
  "Vatican City",
  "Venezuela",
  "Vietnam",
  "Yemen",
  "Zambia",
  "Zimbabwe",
];

/** The Gulf countries, where most orders go, have a name in each language. */
const COUNTRY_NAMES: Record<string, MessageKey> = {
  UAE: "part.countryUae",
  "Saudi Arabia": "part.countrySaudiArabia",
  Kuwait: "part.countryKuwait",
  Qatar: "part.countryQatar",
  Bahrain: "part.countryBahrain",
  Oman: "part.countryOman",
};

/**
 * A delivery country's name for reading. The name in SHIPPING_COUNTRIES is
 * what is stored and sent to the rate engine; this is only what is shown.
 */
export function countryLabel(country: string, t: T = translator("en")): string {
  const key = COUNTRY_NAMES[country];
  return key ? t(key) : country;
}

export function getShippingCountry(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setShippingCountry(country: string) {
  if (typeof window === "undefined") return;
  const next = country.trim();
  try {
    if (next) window.localStorage.setItem(STORAGE_KEY, next);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore quota / private mode
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: next }));
}

const CHANGED = "pb360:shipping-country";

/** Called when the destination is changed anywhere on the page. */
export function onShippingCountryChange(listener: (country: string) => void) {
  const handle = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(CHANGED, handle);
  return () => window.removeEventListener(CHANGED, handle);
}

const SHIPPING_COUNTRY_SET = new Set(SHIPPING_COUNTRIES);

/** English region name for an ISO code, when it matches a dropdown entry. */
function isoToListedCountry(code: string): string {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "region" }).of(code);
    return name && SHIPPING_COUNTRY_SET.has(name) ? name : "";
  } catch {
    return "";
  }
}

/** The six Gulf countries, by the time zone a device there is set to. */
const GULF_TIME_ZONES: Record<string, string> = {
  "asia/dubai": "UAE",
  "asia/riyadh": "Saudi Arabia",
  "asia/kuwait": "Kuwait",
  "asia/qatar": "Qatar",
  "asia/bahrain": "Bahrain",
  "asia/muscat": "Oman",
};

/**
 * The delivery country a device's time zone points to, for the Gulf only.
 *
 * The site sits behind no network that reports a visitor's country, so the
 * geo hint is empty and every visitor was asked to choose a country before
 * seeing a delivery price. A phone set to Dubai time is almost always in the
 * UAE. Other zones cover several countries, so they are left for the buyer
 * to choose.
 */
export function destinationForTimeZone(timeZone: string | null | undefined): string {
  return GULF_TIME_ZONES[String(timeZone ?? "").trim().toLowerCase()] ?? "";
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

/**
 * The saved destination; else the country the network reports; else the Gulf
 * country the device's clock is set to. A guess is shown, never saved: it
 * becomes the buyer's choice only when they change or confirm it at checkout.
 */
export function resolveShippingCountry(detectedIso?: string | null): string {
  const saved = getShippingCountry();
  if (saved) return saved;
  const code = (detectedIso ?? "").trim().toUpperCase();
  const reported = code ? ISO_TO_DESTINATION[code] || isoToListedCountry(code) : "";
  if (reported) return reported;
  return typeof window === "undefined" ? "" : destinationForTimeZone(deviceTimeZone());
}
