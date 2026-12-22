import { VEHICLE_CATALOG, type VehicleMapping } from "./vehicles";

export interface VehicleOcrResult {
  vin: string | null;
  matchedVehicle: VehicleMapping | null;
  detectedYear: number | null;
  rawExcerpt: string;
}

/** Extract valid 17-char VIN (fixing common O->0 / I->1 OCR slips & stray spaces on VIN lines) */
export function extractVinFromText(rawText: string): string | null {
  const upper = rawText.toUpperCase();
  const candidates: string[] = [];

  // 1) Check every line mentioning VIN / 차대번호 / CHASSIS with whitespace stripped
  for (const line of upper.split(/\r?\n/)) {
    if (/(?:VIN|차대번호|CHASSIS)/.test(line)) {
      const afterLabel = line.replace(/^.*?(?:VIN|차대번호|CHASSIS)[^A-Z0-9]*/, "");
      const compact = afterLabel.replace(/[^A-Z0-9]/g, "");
      if (compact.length >= 17) candidates.push(compact.slice(0, 17));
    }
  }

  // 2) Also scan general 17-char tokens across full OCR text
  const allTokens = upper.match(/[A-Z0-9]{17}/g) ?? [];
  candidates.push(...allTokens);

  for (const raw of candidates) {
    const cleaned = raw.replace(/O/g, "0").replace(/I/g, "1").replace(/Q/g, "0");
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(cleaned) && /[A-Z]/.test(cleaned) && /[0-9]{4,}/.test(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

export function parseVehicleOcrText(rawText: string): VehicleOcrResult {
  const vin = extractVinFromText(rawText);
  const lower = rawText.toLowerCase();

  let matchedVehicle: VehicleMapping | null = null;
  for (const v of VEHICLE_CATALOG) {
    for (const alias of v.aliases) {
      if (lower.includes(alias.toLowerCase())) {
        matchedVehicle = v;
        break;
      }
    }
    if (matchedVehicle) break;
  }

  const yearMatches = rawText.match(/\b(201[89]|202[0-6])\b/g);
  const detectedYear = yearMatches ? Number(yearMatches[0]) : null;

  return {
    vin,
    matchedVehicle,
    detectedYear,
    rawExcerpt: rawText.trim().slice(0, 360),
  };
}

/** Realistic Korean vehicle registration / used-car inspection card for 1-click live local OCR + real VIN decode */
export const SAMPLE_VEHICLE_CARD = {
  header: "KOREA VEHICLE REGISTRATION CARD",
  subHeader: "USED CAR PRE-CONTRACT INSPECTION",
  modelLine: "MODEL: 2024 HYUNDAI IONIQ 5",
  vinLine: "VIN: KM8KRDAF8RU254321",
  fuelLine: "FUEL: ELECTRIC (EV)  ORIGIN: KOREA",
  plateLine: "LISTING: ENCAR #38492014",
};
