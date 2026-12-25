/**
 * Reads what a chassis number (VIN) states about a car, on the buyer's own
 * device: the maker, and for most cars the model year. Nothing here calls the
 * network, so the number is never sent anywhere.
 *
 * What a chassis number does not state in a form we can read: the model, the
 * engine, the trim. Those sit in characters 4 to 8, which every maker encodes
 * its own way. So the buyer still chooses the model, and no page may say the
 * number "identified" the car.
 *
 * The maker codes (characters 1 to 3) were checked against the public NHTSA
 * vPIC reference on 2026-12-25 where it holds them (308 of them). The rest are
 * codes for cars built outside North America that vPIC does not list.
 */

/** Make names are written as the vehicle list writes them. */
const MAKER_CODES: Record<string, string> = {
  Toyota: "JT JTE 4T1 4T3 4T4 5TB 5TD 5TE 5TF 2T1 2T3 3TM 3TY MR0 MR1 MR2 MHF 6T1 VNK SB1 NMT AHT LTV LFM LVG 7MU 5YF 7MM",
  Lexus: "JTH JTJ JT6 JT8 2T2 58A JTE 5TD",
  Nissan: "JN JN1 JN8 1N4 1N6 3N1 3N6 3N8 5N1 SJN VSK MNT MDH 94D LGB",
  Infiniti: "JNK JNR JNX 5N3 JN1 JN8 1N4 3N1 5N1",
  Honda: "JHM JHL 1HG 2HG 2HK 2HJ 19X 5FN 5FP 5J6 7FA 3HG 3CZ SHH SHS MRH LUC LVH LHG NLA MAK 93H",
  Acura: "JH4 2HN 2HH 19U 19V 5J8 5KC",
  Mitsubishi: "JA3 JA4 JA7 JMB JMY 4A3 4A4 ML3 MMA MMB MMC MMT 6MM XMC MK2",
  Mazda: "JM0 JM1 JM2 JM3 JM6 JM7 JMZ 1YV 3MZ 3MD 3MV MM0 MM6 MM7 MM8 7MM 4F2 4F4",
  Subaru: "JF1 JF2 JF3 4S3 4S4",
  Suzuki: "JS2 JS3 JS4 JSA MA3 MBH MHY TSM MMS 2S2 2S3 KL5",
  Isuzu: "JAA JAB JAC JAL MPA MP1 4S1 4S2",
  Daihatsu: "JDA JD1 JD2",
  Hyundai: "KMH KM8 KMF KMJ KMC 5NP 5NM 5NT MAL NLH TMA Z94 LBE 5XY XWE",
  Genesis: "KMT KMU KMH 5NM",
  KIA: "KNA KNC KND KNE KNH 5XX 5XY 3KP U5Y U6Y LJD XWE MZB",
  Ssangyong: "KPT KPA",
  "Renault Korea": "KNM",
  Daewoo: "KLA KLY",
  Chevrolet: "1G1 1GC 1GN 1GB 2G1 2GN 2GC 3G1 3GN 3GC 9BG 8AG KL1 KL7 KL8",
  GMC: "1GT 1GK 1GD 2GT 2GK 3GT 3GK",
  Cadillac: "1G6 1GY 3GY",
  Buick: "1G4 2G4 5GA 3G5 KL4",
  Pontiac: "1G2 2G2 5Y2 KL2 6G2",
  Saturn: "1G8 5GZ 3GS",
  Oldsmobile: "1G3",
  Hummer: "5GR 5GT 5GN 137",
  Holden: "6G1 6H8 KL3",
  Ford: "1FA 1FB 1FC 1FD 1FM 1FT 2FA 2FM 2FT 3FA 3FM 3FT 3FE WF0 SFA NM0 MAJ MNA MNB MNC 6FP 1ZV 9BF 8AF LVS AFA",
  Lincoln: "1LN 5LM 2LM 3LN 5LT",
  Mercury: "1ME 2ME 3ME 4M2",
  Chrysler: "1C3 1C4 2C3 2C4 3C4 3C3 1A4 1A8 2A4 2A8 3A4 3A8 1C8 2C8 3C8",
  Dodge: "1C3 1C4 2C3 2C4 3C4 1B3 1B4 1B7 2B3 2B4 2B7 3B7 1D3 1D4 1D7 1D8 2D4 2D8 3D3 3D4 3D7 ZAC",
  Jeep: "1C4 3C4 1J4 1J8 ZAC 1C6",
  Ram: "1C6 3C6 3C7 ZAC",
  Tesla: "5YJ 7SA LRW XP7 7G2",
  "Mercedes-Benz": "WDB WDC WDD WDF WD3 WD4 W1K W1N W1V W1W W1X W1Y W1Z W1H 4JG 55S WMX WDZ ADB",
  Smart: "WME",
  BMW: "WBA WBS WBX WBY WB5 5UX 5YM 5UM 4US 3MW 3MF LBV ABM X4X",
  Mini: "WMW WMZ",
  "Rolls-Royce": "SCA",
  Audi: "WAU WA1 WUA TRU 93U LFV",
  Volkswagen: "WVW WVG WV1 WV2 3VW 3VV 1VW 1V2 9BW AAV LSV LFV XW8 8AW VWV MEX",
  Porsche: "WP0 WP1",
  Opel: "W0L W0V VXK VSX",
  "Land Rover": "SAL",
  Jaguar: "SAJ SAD",
  Bentley: "SCB SJA",
  "Aston Martin": "SCF SD7",
  Lotus: "SCC",
  McLaren: "SBM",
  MG: "LSJ",
  Volvo: "YV1 YV4 LVY LYV 7JR",
  Polestar: "LPS YSM",
  Saab: "YS3 YK1",
  Peugeot: "VF3 VR3 LDC",
  Citroën: "VF7 VR7 LDC",
  DS: "VR1",
  Renault: "VF1 X7L 93Y",
  Dacia: "UU1",
  Fiat: "ZFA 9BD 3C3 NM4",
  "Alfa Romeo": "ZAR ZAS",
  Ferrari: "ZFF ZDF",
  Lamborghini: "ZHW ZPB",
  Maserati: "ZAM ZN6",
  Lancia: "ZLA",
  Iveco: "ZCF",
  Skoda: "TMB XW8 MEX",
  Seat: "VSS",
  Geely: "LB3 L6T",
  Zeekr: "L6T",
  Changan: "LS5 LS4",
  Haval: "LGW",
  Chery: "LVV LVT",
  Jetour: "HJR",
  BYD: "LGX LC0",
  JAC: "LJ1",
  GAC: "LMG",
  BAIC: "LNB",
  Proton: "PL1",
  Perodua: "PM2",
  Tata: "MAT",
  Mahindra: "MA1",
  Lada: "XTA",
};

/** Where several makes share a code, the make most cars with it carry. */
const USUAL: Record<string, string> = {
  "5XY": "KIA", XWE: "KIA", "7MM": "Mazda", "1C4": "Jeep", "3C4": "Jeep", "1C6": "Ram", ZAC: "Jeep",
  "2C3": "Dodge", "1C3": "Chrysler", "2C4": "Chrysler", LFV: "Volkswagen", XW8: "Volkswagen", MEX: "Volkswagen",
};

/** code → makes, the usual one first. */
const BY_CODE: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const [make, codes] of Object.entries(MAKER_CODES)) {
    for (const code of codes.split(" ")) map.set(code, [...(map.get(code) ?? []), make]);
  }
  for (const [code, usual] of Object.entries(USUAL)) {
    const makes = map.get(code);
    if (makes?.includes(usual)) map.set(code, [usual, ...makes.filter((make) => make !== usual)]);
  }
  return map;
})();

/** Model-year letters in order from 1980; the cycle repeats every 30 years. */
const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";

const LETTER_VALUES: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Makers that put the model year in character 10 on cars for every market. */
const YEAR_ON_EVERY_MARKET = new Set(["WVW", "WVG", "WV1", "WV2", "WAU", "WA1", "WUA", "WP0", "WP1", "TMB", "VSS", "TRU"]);

export type VinCountry =
  | "japan" | "korea" | "china" | "germany" | "usa" | "canada" | "mexico" | "australia"
  | "uk" | "france" | "italy" | "sweden" | "india" | "thailand";

export interface VinReading {
  /** The 17 characters, upper case, without spaces. */
  vin: string;
  /** True when a letter O, I or Q was typed and read as 0, 1 or 0. */
  corrected: boolean;
  /** Characters 1 to 3: the maker's code. */
  makerCode: string;
  /** The makes that use this code, the usual one first. Empty when we do not know the code. */
  makes: string[];
  /** Where cars with this code are built, when the code makes that certain. */
  builtIn: VinCountry | null;
  /** Model years the number can mean, newest first. Empty when the number does not state one. */
  years: number[];
  /** "valid" and "invalid" only where the check character is compulsory. */
  checkCharacter: "valid" | "invalid" | "unchecked";
}

export type VinResult =
  | { ok: true; reading: VinReading }
  | { ok: false; reason: "empty" | "length" | "characters" | "check"; length: number };

/** A chassis number never has I, O or Q; buyers type them for 1 and 0. */
export function cleanVin(input: string): { vin: string; corrected: boolean } {
  const typed = input.normalize("NFKC").toUpperCase().replace(/[\s\-._]/g, "");
  const vin = typed.replace(/[OQ]/g, "0").replace(/I/g, "1");
  return { vin, corrected: vin !== typed };
}

export function checkCharacterOf(vin: string): string | null {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const char = vin[i] ?? "";
    const value = /\d/.test(char) ? Number(char) : LETTER_VALUES[char];
    if (value === undefined) return null;
    sum += value * (WEIGHTS[i] ?? 0);
  }
  const rest = sum % 11;
  return rest === 10 ? "X" : String(rest);
}

function builtIn(code: string): VinCountry | null {
  const [a, b] = [code[0] ?? "", code[1] ?? ""];
  const within = (from: string, to: string) => b >= from && b <= to && /[A-Z]/.test(b);
  if (a === "J") return "japan";
  if (a === "K" && within("L", "R")) return "korea";
  if (a === "L") return "china";
  if (a === "W") return "germany";
  if (a === "1" || a === "4" || a === "5") return "usa";
  if (a === "2") return "canada";
  if (a === "3" && within("A", "W")) return "mexico";
  if (a === "6") return "australia";
  if (a === "S" && within("A", "M")) return "uk";
  if (a === "V" && within("F", "R")) return "france";
  if (a === "Z" && within("A", "R")) return "italy";
  if (a === "Y" && within("S", "W")) return "sweden";
  if (a === "M" && within("A", "E")) return "india";
  if (a === "M" && within("L", "R")) return "thailand";
  return null;
}

/**
 * The model years character 10 can mean. North American cars state which
 * 30-year cycle in character 7. Other cars do not, so both are offered when
 * both are possible. Makers that do not use character 10 for the year (most
 * European cars built for markets outside North America) get no year at all:
 * a wrong year is worse than none.
 */
function isNorthAmerican(vin: string): boolean {
  const first = vin[0] ?? "";
  return /[1-5]/.test(first) || (first === "7" && /[F-Z0-9]/.test(vin[1] ?? ""));
}

function modelYears(vin: string, thisYear: number): number[] {
  const first = vin[0] ?? "";
  const northAmerica = isNorthAmerican(vin);
  const asia = /[JKLM]/.test(first) || vin.startsWith("HJ");
  if (!northAmerica && !asia && !YEAR_ON_EVERY_MARKET.has(vin.slice(0, 3))) return [];

  const index = YEAR_CODES.indexOf(vin[9] ?? "");
  if (index < 0) return [];
  const candidates = [2010 + index, 1980 + index].filter((year) => year <= thisYear + 1);
  if (northAmerica && candidates.length > 1) {
    return /[A-Z]/.test(vin[6] ?? "") ? [2010 + index] : [1980 + index];
  }
  return candidates;
}

export function readVin(input: string, today: Date = new Date()): VinResult {
  const { vin, corrected } = cleanVin(input);
  if (!vin) return { ok: false, reason: "empty", length: 0 };
  if (!/^[A-Z0-9]+$/.test(vin)) return { ok: false, reason: "characters", length: vin.length };
  if (vin.length !== 17) return { ok: false, reason: "length", length: vin.length };

  // The check character is compulsory in North America and China. There a
  // wrong one means a typing mistake, and a mistyped number names the wrong car.
  const compulsory = isNorthAmerican(vin) || vin.startsWith("L");
  const expected = checkCharacterOf(vin);
  const checkCharacter = !compulsory ? "unchecked" : expected === vin[8] ? "valid" : "invalid";
  if (checkCharacter === "invalid") return { ok: false, reason: "check", length: 17 };

  const makerCode = vin.slice(0, 3);
  const makes = BY_CODE.get(makerCode) ?? BY_CODE.get(makerCode.slice(0, 2)) ?? [];
  return {
    ok: true,
    reading: {
      vin,
      corrected,
      makerCode,
      makes,
      builtIn: builtIn(makerCode),
      years: modelYears(vin, today.getFullYear()),
      checkCharacter,
    },
  };
}

function plain(name: string): string {
  return name.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

/** The first of the number's makes that the vehicle list holds. */
export function matchMake<M extends { name: string }>(makes: string[], listed: M[]): M | null {
  for (const make of makes) {
    const found = listed.find((item) => plain(item.name) === plain(make));
    if (found) return found;
  }
  return null;
}

/** The one model year to pre-select: the only candidate the list offers. */
export function matchYear(years: number[], listed: Array<{ value: string }>): string | null {
  const offered = years.map(String).filter((year) => listed.some((item) => item.value === year));
  return offered.length === 1 ? (offered[0] ?? null) : null;
}

/** For display: the last six characters only, as the garage shows them. */
export function vinTail(vin: string): string {
  return vin.slice(-6);
}

const HANDOFF_KEY = "pb360_vin_handoff_v1";

/** Carries a typed chassis number to the garage on this device only, never in an address. */
export function handVinToGarage(vin: string) {
  try {
    window.sessionStorage.setItem(HANDOFF_KEY, cleanVin(vin).vin.slice(0, 17));
  } catch {
    // Storage blocked: the garage opens with an empty field.
  }
}

export function takeVinHandoff(): string | null {
  try {
    const value = window.sessionStorage.getItem(HANDOFF_KEY);
    window.sessionStorage.removeItem(HANDOFF_KEY);
    return value;
  } catch {
    return null;
  }
}
