import { NextRequest, NextResponse } from "next/server";
import { decodeVinAndFetchRecalls } from "@/lib/nhtsa";
import { findVehicleByMakeModel } from "@/lib/vehicles";

export async function GET(req: NextRequest) {
  const vin = req.nextUrl.searchParams.get("vin") || "";
  if (!vin.trim()) {
    return NextResponse.json({ valid: false, errorText: "차대번호(VIN)를 입력해 주세요." }, { status: 400 });
  }

  const decoded = await decodeVinAndFetchRecalls(vin);
  if (!decoded.valid) {
    return NextResponse.json(decoded, { status: 400 });
  }

  const matched = findVehicleByMakeModel(decoded.make, decoded.model);
  return NextResponse.json({
    ...decoded,
    matchedSlug: matched?.slug ?? null,
    matchedNameKo: matched?.nameKo ?? null,
    serviceCenterName: matched?.serviceCenterName ?? "제조사 공식 서비스센터 리콜 조회",
    serviceCenterUrl: matched?.serviceCenterUrl ?? "https://www.car.go.kr/ri/stat/list.do",
    carGoKrUrl: "https://www.car.go.kr/ri/stat/list.do",
  });
}
