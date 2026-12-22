import "server-only";

export type RecallSeverity = "critical" | "major" | "software";

export interface RecallCampaign {
  campaignNumber: string;
  modelYear: number;
  affectedYears: number[];
  reportDate: string;
  componentRaw: string;
  componentKo: string;
  severity: RecallSeverity;
  severityKo: string;
  summary: string;
  consequence: string;
  consequenceKo: string;
  remedy: string;
  parkIt: boolean;
  parkOutside: boolean;
}

export interface VehicleRecallSummary {
  make: string;
  model: string;
  yearsChecked: number[];
  totalCount: number;
  criticalCount: number;
  campaigns: RecallCampaign[];
  byYear: Record<number, number>;
  ok: boolean;
}

export interface VinDecodeResult {
  vin: string;
  valid: boolean;
  make: string;
  model: string;
  modelYear: number;
  plantCountry: string;
  bodyClass: string;
  fuelType: string;
  errorText?: string;
  recalls: RecallCampaign[];
}

const CACHE_TTL_MS = 6 * 3600 * 1000;
const g = globalThis as unknown as {
  __nhtsaRecalls?: Map<string, { data: RecallCampaign[]; storedAt: number }>;
};
if (!g.__nhtsaRecalls) g.__nhtsaRecalls = new Map();

export function classifyRecallComponent(component: string, consequence: string): {
  componentKo: string;
  severity: RecallSeverity;
  severityKo: string;
} {
  const c = `${component} ${consequence}`.toUpperCase();
  if (c.includes("FIRE") || c.includes("THERMAL") || c.includes("FUEL")) {
    return { componentKo: "연료·화재 위험 계통", severity: "critical", severityKo: "치명 · 화재/연료" };
  }
  if (c.includes("AIR BAG") || c.includes("AIRBAG")) {
    return { componentKo: "에어백 전개 장치", severity: "critical", severityKo: "치명 · 충돌보호" };
  }
  if (c.includes("SEAT BELT")) {
    return { componentKo: "안전벨트 체결·리텐션", severity: "critical", severityKo: "치명 · 안전벨트" };
  }
  if (c.includes("STEERING")) {
    return { componentKo: "조향장치 (핸들·랙)", severity: "critical", severityKo: "치명 · 조향결함" };
  }
  if (c.includes("BRAKE")) {
    return { componentKo: "제동·브레이크 계통", severity: "critical", severityKo: "치명 · 제동결함" };
  }
  if (c.includes("ENGINE")) {
    return { componentKo: "엔진·냉각 핵심 부품", severity: "critical", severityKo: "치명 · 엔진/동력" };
  }
  if (c.includes("ELECTRICAL") || c.includes("BATTERY") || c.includes("PROPULSION")) {
    return { componentKo: "전력·배터리·ICCU 계통", severity: "critical", severityKo: "치명 · 동력상실" };
  }
  if (c.includes("POWER TRAIN") || c.includes("TRANSMISSION")) {
    return { componentKo: "변속기·동력전달 장치", severity: "critical", severityKo: "치명 · 동력전달" };
  }
  if (c.includes("SUSPENSION") || c.includes("TIRE") || c.includes("WHEEL")) {
    return { componentKo: "현가장치·타이어·차축", severity: "critical", severityKo: "치명 · 주행안정" };
  }
  if (c.includes("BACK OVER") || c.includes("CAMERA") || c.includes("VISIBILITY")) {
    return { componentKo: "후방카메라·시야 보조", severity: "major", severityKo: "주의 · 시야/후진" };
  }
  if (c.includes("EXTERIOR LIGHTING") || c.includes("LAMP") || c.includes("HEADLIGHT")) {
    return { componentKo: "외부 등화·브레이크등", severity: "major", severityKo: "주의 · 등화장치" };
  }
  if (c.includes("STRUCTURE") || c.includes("LATCH") || c.includes("HOOD") || c.includes("DOOR")) {
    return { componentKo: "차체·루프·도어 잠금", severity: "major", severityKo: "주의 · 차체구조" };
  }
  return { componentKo: "전자제어·소프트웨어", severity: "software", severityKo: "점검 · 소프트웨어" };
}

export function summarizeConsequenceKo(consequence: string, componentKo: string): string {
  const c = consequence.toUpperCase();
  if (c.includes("FIRE") || c.includes("THERMAL")) return "화재 발생 위험으로 탑승자 부상·차량 소손 우려";
  if (c.includes("DRIVE POWER") || c.includes("STALL") || c.includes("PROPULSION"))
    return "주행 중 구동력 상실·시동 꺼짐으로 충돌 위험 증가";
  if (c.includes("AIR BAG") || c.includes("AIRBAG")) return "충돌 시 에어백 미전개·오작동으로 부상 위험 증가";
  if (c.includes("SEAT BELT") || c.includes("RESTRAINT")) return "충돌 시 안전벨트 구속력 저하로 탑승자 부상 위험";
  if (c.includes("STEERING")) return "주행 중 조향 제어력 저하·고착으로 사고 위험 증가";
  if (c.includes("BRAKE") || c.includes("STOPPING")) return "제동거리 증가·브레이크 성능 저하로 충돌 위험";
  if (c.includes("REARVIEW") || c.includes("REAR VIEW") || c.includes("VISIBILITY") || c.includes("CAMERA"))
    return "후방 시야 미표시·시야 제한으로 후진 충돌 위험 증가";
  if (c.includes("LIGHT") || c.includes("LAMP")) return "등화장치 미점등으로 야간·악천후 시인성 저하";
  if (c.includes("DETACH") || c.includes("SEPARATE") || c.includes("LATCH") || c.includes("DOOR"))
    return "주행 중 부품 이탈 또는 도어·후드 열림 위험";
  return `${componentKo} 결함으로 안전 사고·부상 위험 증가`;
}

interface NhtsaRawRecall {
  NHTSACampaignNumber?: string;
  ReportReceivedDate?: string;
  Component?: string;
  Summary?: string;
  Consequence?: string;
  Remedy?: string;
  parkIt?: boolean;
  parkOutSide?: boolean;
}

export async function fetchRecallsForYear(make: string, model: string, year: number): Promise<{ campaigns: RecallCampaign[]; ok: boolean }> {
  const key = `${make.toLowerCase()}|${model.toLowerCase()}|${year}`;
  const hit = g.__nhtsaRecalls!.get(key);
  if (hit && Date.now() - hit.storedAt < CACHE_TTL_MS) {
    return { campaigns: hit.data, ok: true };
  }
  const url = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${year}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "RecallCheck-SSR/1.0" },
      signal: AbortSignal.timeout(9000),
      next: { revalidate: 21600 },
    });
    if (!res.ok) {
      // NHTSA returns 400 when a make/model/year combo has 0 recall records registered
      if (res.status === 400 || res.status === 404) {
        g.__nhtsaRecalls!.set(key, { data: [], storedAt: Date.now() });
        return { campaigns: [], ok: true };
      }
      return { campaigns: hit?.data ?? [], ok: false };
    }
    const json = (await res.json()) as { results?: NhtsaRawRecall[] };
    const list: RecallCampaign[] = (json.results ?? []).map((r) => {
      const comp = r.Component || "VEHICLE SYSTEM";
      const cons = r.Consequence || "";
      const cls = classifyRecallComponent(comp, cons);
      return {
        campaignNumber: r.NHTSACampaignNumber || "N/A",
        modelYear: year,
        affectedYears: [year],
        reportDate: r.ReportReceivedDate || "",
        componentRaw: comp,
        componentKo: cls.componentKo,
        severity: cls.severity,
        severityKo: cls.severityKo,
        summary: r.Summary || "",
        consequence: cons,
        consequenceKo: summarizeConsequenceKo(cons, cls.componentKo),
        remedy: r.Remedy || "",
        parkIt: Boolean(r.parkIt),
        parkOutside: Boolean(r.parkOutSide),
      };
    });
    g.__nhtsaRecalls!.set(key, { data: list, storedAt: Date.now() });
    return { campaigns: list, ok: true };
  } catch {
    return { campaigns: hit?.data ?? [], ok: false };
  }
}

export async function fetchVehicleRecallSummary(
  make: string,
  model: string,
  years: number[] = [2023, 2024, 2025]
): Promise<VehicleRecallSummary> {
  const results = await Promise.all(years.map((y) => fetchRecallsForYear(make, model, y)));
  const byYear: Record<number, number> = {};
  const dedup = new Map<string, RecallCampaign>();
  let anyOk = false;

  results.forEach((res, idx) => {
    const yr = years[idx];
    if (res.ok) anyOk = true;
    byYear[yr] = res.campaigns.length;
    for (const c of res.campaigns) {
      const existing = dedup.get(c.campaignNumber);
      if (existing) {
        if (!existing.affectedYears.includes(yr)) existing.affectedYears.push(yr);
        if (yr > existing.modelYear) existing.modelYear = yr;
      } else {
        dedup.set(c.campaignNumber, { ...c, affectedYears: [yr] });
      }
    }
  });

  const campaigns = Array.from(dedup.values()).sort((a, b) => {
    const sevOrder = { critical: 0, major: 1, software: 2 };
    if (sevOrder[a.severity] !== sevOrder[b.severity]) return sevOrder[a.severity] - sevOrder[b.severity];
    return b.modelYear - a.modelYear;
  });

  return {
    make,
    model,
    yearsChecked: years,
    totalCount: campaigns.length,
    criticalCount: campaigns.filter((c) => c.severity === "critical").length,
    campaigns,
    byYear,
    ok: anyOk,
  };
}

const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

export async function decodeVinAndFetchRecalls(rawVin: string): Promise<VinDecodeResult> {
  const vin = rawVin.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!VIN_REGEX.test(vin)) {
    return {
      vin,
      valid: false,
      make: "",
      model: "",
      modelYear: 0,
      plantCountry: "",
      bodyClass: "",
      fuelType: "",
      errorText: "차대번호(VIN)는 알파벳(I·O·Q 제외)과 숫자 조합의 정확히 17자리여야 합니다.",
      recalls: [],
    };
  }

  try {
    const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`, {
      headers: { Accept: "application/json", "User-Agent": "RecallCheck-SSR/1.0" },
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        vin,
        valid: false,
        make: "",
        model: "",
        modelYear: 0,
        plantCountry: "",
        bodyClass: "",
        fuelType: "",
        errorText: `공식 VIN 디코더 응답 오류 (HTTP ${res.status})`,
        recalls: [],
      };
    }
    const json = (await res.json()) as {
      Results?: {
        Make?: string;
        Model?: string;
        ModelYear?: string;
        PlantCountry?: string;
        BodyClass?: string;
        FuelTypePrimary?: string;
        ErrorCode?: string;
      }[];
    };
    const row = json.Results?.[0];
    const make = (row?.Make || "").trim();
    const model = (row?.Model || "").trim();
    const modelYear = Number(row?.ModelYear || 0);

    if (!make || !model || !modelYear) {
      return {
        vin,
        valid: false,
        make,
        model,
        modelYear,
        plantCountry: row?.PlantCountry || "",
        bodyClass: row?.BodyClass || "",
        fuelType: row?.FuelTypePrimary || "",
        errorText: "유효한 차종·연식을 디코딩하지 못했습니다. 17자리 차대번호를 다시 확인하거나 아래 인기 차종에서 직접 선택해 주세요.",
        recalls: [],
      };
    }

    const recallRes = await fetchRecallsForYear(make, model, modelYear);
    return {
      vin,
      valid: true,
      make,
      model,
      modelYear,
      plantCountry: row?.PlantCountry || "확인됨",
      bodyClass: row?.BodyClass || "",
      fuelType: row?.FuelTypePrimary || "",
      recalls: recallRes.campaigns,
    };
  } catch {
    return {
      vin,
      valid: false,
      make: "",
      model: "",
      modelYear: 0,
      plantCountry: "",
      bodyClass: "",
      fuelType: "",
      errorText: "공식 NHTSA VIN 디코더 응답이 지연되었습니다. 잠시 후 다시 시도하거나 차종을 직접 선택해 주세요.",
      recalls: [],
    };
  }
}
