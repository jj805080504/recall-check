import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const kicker = (sp.get("kicker") || "RECALL CHECK · GENRANK.COM").slice(0, 64);
  const title = (sp.get("title") || "AI가 추천한 차, 계약 전 공식 리콜 대조표").slice(0, 72);
  const sub = (sp.get("sub") || "GenRank.com AI 답변 원문 × NHTSA · 국토교통부 자동차리콜센터").slice(0, 110);
  const badge = (sp.get("badge") || "공식 리콜 대조").slice(0, 32);
  const tone = sp.get("tone") || "crimson";

  const accent = tone === "forest" ? "#155e42" : tone === "amber" ? "#9a5b13" : "#b91c1c";
  const accentBg = tone === "forest" ? "#e4f2eb" : tone === "amber" ? "#f6ebd4" : "#fae5e5";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          backgroundColor: "#f5f2ea",
          color: "#15171a",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 60px",
          borderTop: `14px solid ${accent}`,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #15171a", paddingBottom: "18px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <span style={{ fontSize: "18px", fontWeight: 700, letterSpacing: "0.1em", color: accent }}>{`${kicker}`}</span>
            <span style={{ fontSize: "24px", fontWeight: 800 }}>리콜된 추천 · RECALL CHECK</span>
          </div>
          <div
            style={{
              padding: "10px 20px",
              backgroundColor: accentBg,
              border: `3px solid ${accent}`,
              color: accent,
              fontSize: "24px",
              fontWeight: 800,
              display: "flex",
            }}
          >
            {`${badge}`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", padding: "18px 0" }}>
          <div style={{ fontSize: "52px", fontWeight: 900, lineHeight: 1.18, letterSpacing: "-0.02em" }}>
            {`${title}`}
          </div>
          <div style={{ fontSize: "25px", color: "#444952", lineHeight: 1.45 }}>
            {`${sub}`}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "2px dashed #6b7280",
            paddingTop: "18px",
            fontSize: "19px",
            color: "#4b5563",
          }}
        >
          <span>{`출처: GenRank.com × NHTSA Recalls/vPIC × 국토부 car.go.kr`}</span>
          <span style={{ fontWeight: 700, color: "#15171a" }}>{`차량등록증·VIN 로컬 OCR (서버 전송 0B)`}</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
