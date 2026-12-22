import Link from "next/link";
import type { Metadata } from "next";
import { getHomeAuditSnapshot } from "@/lib/service";
import { decodeVinAndFetchRecalls } from "@/lib/nhtsa";
import { buildReportMetadata, SITE_URL } from "@/lib/seo";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";
import { CopyButton } from "@/components/CopyButton";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ car?: string; year?: string; vin?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const snap = await getHomeAuditSnapshot().catch(() => null);
  const year = Number(sp.year) || 2024;
  if (sp.vin) {
    const decoded = await decodeVinAndFetchRecalls(sp.vin).catch(() => null);
    if (decoded?.valid) {
      return buildReportMetadata({
        carName: `${decoded.make} ${decoded.model}`,
        year: decoded.modelYear,
        vin: decoded.vin,
        recallCount: decoded.recalls.length,
        criticalCount: decoded.recalls.filter((c) => c.severity === "critical").length,
        weekLabel: snap?.weekLabel,
      });
    }
  }
  const vehicle = snap?.vehicles.find((v) => v.slug === sp.car) || snap?.vehicles[0];
  const filtered = vehicle ? vehicle.recalls.campaigns.filter((c) => c.modelYear === year) : [];
  return buildReportMetadata({
    carName: vehicle?.nameKo,
    year,
    recallCount: filtered.length || vehicle?.recalls.totalCount || 0,
    criticalCount: (filtered.length ? filtered : vehicle?.recalls.campaigns || []).filter((c) => c.severity === "critical").length,
    weekLabel: snap?.weekLabel,
  });
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ car?: string; year?: string; vin?: string }>;
}) {
  const sp = await searchParams;
  const snap = await getHomeAuditSnapshot();
  const year = Number(sp.year) || 2024;
  const vinDecoded = sp.vin ? await decodeVinAndFetchRecalls(sp.vin) : null;
  const vehicle = snap.vehicles.find((v) => v.slug === sp.car) || snap.vehicles[0];

  const campaigns = vinDecoded?.valid
    ? vinDecoded.recalls
    : vehicle.recalls.campaigns.filter((c) => c.modelYear === year);
  const displayCampaigns = campaigns.length > 0 || vinDecoded?.valid ? campaigns : vehicle.recalls.campaigns;
  const criticalCount = displayCampaigns.filter((c) => c.severity === "critical").length;
  const titleLabel = vinDecoded?.valid
    ? `${vinDecoded.modelYear} ${vinDecoded.make} ${vinDecoded.model}`
    : `${year} ${vehicle.nameKo}`;
  const shareUrl = `${SITE_URL}/report?${new URLSearchParams({
    ...(sp.car ? { car: sp.car } : { car: vehicle.slug }),
    year: String(vinDecoded?.valid ? vinDecoded.modelYear : year),
    ...(vinDecoded?.valid ? { vin: vinDecoded.vin } : {}),
  }).toString()}`;

  const dealerSms = `안녕하세요. ${titleLabel}${vinDecoded?.valid ? ` (VIN ${vinDecoded.vin})` : ""} 계약 전 확인 요청드립니다. 공식 리콜 ${displayCampaigns.length}건(치명 ${criticalCount}건)의 시정조치 완료 여부와 국토부 자동차리콜센터 조회·정비이력서 확인 부탁드립니다.`;

  return (
    <>
      <SiteHeader weekLabel={snap.weekLabel} nextRunLabel={snap.nextRunLabel} activeNav="report" />
      <main className="container">
        <nav className="breadcrumb" aria-label="경로">
          <Link href="/" className="inline-link">리콜된 추천 1면</Link>
          <span>/</span>
          <span>공유 안전검증 전표</span>
        </nav>

        <header className="detail-header">
          <div>
            <div className="eyebrow">
              SHAREABLE VEHICLE SAFETY REPORT · {vinDecoded?.valid ? `VIN ${vinDecoded.vin}` : `측정 주 ${snap.weekLabel}`}
            </div>
            <h1 className="detail-title">{titleLabel} 안전검증 전표</h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-secondary)" }}>
              공식 리콜 <strong className="num crimson">{displayCampaigns.length}건</strong> (치명 안전결함{" "}
              <strong className="num crimson">{criticalCount}건</strong>) · GenRank AI 자동차 답변{" "}
              <span className="num">{snap.stats.totalAnswersAudited}편</span> 중 리콜 언급{" "}
              <strong className="num crimson">{snap.stats.recallMentionAnswers}편</strong>
            </p>
          </div>
          <div className="detail-actions">
            <CopyButton label="이 전표 공유 링크 복사" textToCopy={shareUrl} variant="primary" />
            <CopyButton label="딜러 확인 문자 복사" textToCopy={dealerSms} variant="dark" />
          </div>
        </header>

        <div className="paper-panel">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, paddingBottom: 10, borderBottom: "1px solid var(--rule)" }}>
            <strong style={{ fontFamily: "var(--font-serif)", fontSize: 18 }}>등록된 공식 리콜 캠페인 ({displayCampaigns.length}건)</strong>
            <div style={{ display: "flex", gap: 10 }}>
              <a href={vehicle.carGoKrUrl} target="_blank" rel="noopener noreferrer" className="inline-link" style={{ fontSize: 13 }}>
                국토부 car.go.kr 공식 조회 ↗
              </a>
              <a href={vehicle.serviceCenterUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                {vehicle.serviceCenterName} ↗
              </a>
            </div>
          </div>

          {displayCampaigns.length === 0 ? (
            <div className="empty-box" style={{ marginTop: 12 }}>
              해당 연식·VIN으로 등록된 NHTSA 리콜이 없습니다. 국내 국토부 자동차리콜센터에서 번호판으로 최종 확인하세요.
            </div>
          ) : (
            <ul className="campaign-list" style={{ borderBottom: "none" }}>
              {displayCampaigns.map((c) => (
                <li key={`${c.campaignNumber}-${c.modelYear}`} className="campaign-item">
                  <div className="campaign-top">
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className={`sev-tag sev-${c.severity}`}>{c.severityKo}</span>
                      <strong>{c.componentKo}</strong>
                    </div>
                    <span className="num" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                      {c.modelYear} · {c.campaignNumber}
                    </span>
                  </div>
                  <p className="campaign-desc">
                    <strong style={{ color: "var(--ink)" }}>{c.consequenceKo}</strong>
                    <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
                      NHTSA 원문: {c.consequence || c.summary}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <SiteFooter weekLabel={snap.weekLabel} runId={snap.run.id} />
    </>
  );
}
