import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getVehicleDetail } from "@/lib/service";
import { buildVehicleMetadata } from "@/lib/seo";
import { genrankQuestionUrl } from "@/lib/genrank";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";
import { CopyButton } from "@/components/CopyButton";

export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getVehicleDetail(slug).catch(() => null);
  return buildVehicleMetadata(
    slug,
    detail
      ? {
          rank: detail.vehicle.rank,
          categoryKo: detail.vehicle.genrankCategoryKo,
          totalRecalls: detail.vehicle.recalls.totalCount,
          criticalRecalls: detail.vehicle.recalls.criticalCount,
          weekLabel: detail.weekLabel,
        }
      : undefined
  );
}

export default async function VehicleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const detail = await getVehicleDetail(slug);
  if (!detail) notFound();

  const { vehicle, overview, relatedVehicles, weekLabel, nextRunLabel, run, omissionSummary } = detail;
  const topParts = vehicle.recalls.campaigns
    .slice(0, 3)
    .map((c) => `${c.componentKo}(${c.campaignNumber})`)
    .join(", ");
  const dealerSms = `안녕하세요. 문의드린 ${vehicle.nameKo} 차량 계약 전 확인 부탁드립니다. 최근 2022~2025년식 공식 리콜 ${vehicle.recalls.totalCount}건(${topParts || "제작결함 시정조치"})이 확인되는데, 해당 차량의 리콜 완료 여부와 국토부 자동차리콜센터 조회·정비이력서 확인 가능하실까요?`;

  return (
    <>
      <SiteHeader weekLabel={weekLabel} nextRunLabel={nextRunLabel} activeNav="home" />
      <main className="container">
        <nav className="breadcrumb" aria-label="경로">
          <Link href="/" className="inline-link">리콜된 추천 1면</Link>
          <span>/</span>
          <Link href={`/c/${vehicle.genrankCategoryKey}`} className="inline-link">{vehicle.genrankCategoryKo}</Link>
          <span>/</span>
          <span>{vehicle.nameKo}</span>
        </nav>

        <header className="detail-header">
          <div>
            <div className="eyebrow">
              {vehicle.brandKo} · {vehicle.genrankCategoryKo} AI #{vehicle.rank}위 · 측정 주 {weekLabel}
            </div>
            <h1 className="detail-title">
              {vehicle.nameKo} — 2022~2025 공식 리콜 {vehicle.recalls.totalCount}건
            </h1>
            <p style={{ margin: 0, color: "var(--ink-secondary)", fontSize: 14 }}>
              GenRank AI 답변 {omissionSummary.totalAnswersAudited}편 중 리콜 언급은{" "}
              <strong className="num crimson">{omissionSummary.recallMentionAnswers}편</strong>이었지만,{" "}
              <strong>{vehicle.nhtsaMake} {vehicle.nhtsaModel}</strong>에는 치명 안전결함{" "}
              <strong className="num crimson">{vehicle.recalls.criticalCount}건</strong>을 포함해 총{" "}
              <strong className="num">{vehicle.recalls.totalCount}건</strong>의 공식 리콜이 등록되어 있습니다.
            </p>
          </div>
          <div className="detail-actions">
            <a href={vehicle.carGoKrUrl} target="_blank" rel="noopener noreferrer" className="btn-primary" style={{ width: "auto" }}>
              국토부 car.go.kr 번호판 조회 ↗
            </a>
            <a href={vehicle.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary" style={{ width: "auto" }}>
              GenRank 차종 원문 ↗
            </a>
          </div>
        </header>

        <div className="detail-grid">
          <section className="paper-panel">
            <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 18, margin: "0 0 10px", paddingBottom: 8, borderBottom: "1px solid var(--rule)" }}>
              공식 제작결함 리콜 캠페인 전체 ({vehicle.recalls.totalCount}건 · NHTSA 실시간 조회)
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12, fontSize: 12 }}>
              {[2025, 2024, 2023, 2022].map((yr) => (
                <span key={yr} className="pill-btn" style={{ cursor: "default" }}>
                  {yr}년식: <strong className="num" style={{ marginLeft: 4 }}>{vehicle.recalls.byYear[yr] ?? 0}건</strong>
                </span>
              ))}
            </div>

            {vehicle.recalls.campaigns.length === 0 ? (
              <div className="empty-box">
                최근 4개 연식(2022~2025) NHTSA 등록 리콜이 없습니다. 국내 내수 전용 사양의 무상수리·리콜 여부는{" "}
                <a href={vehicle.carGoKrUrl} target="_blank" rel="noopener noreferrer" className="inline-link">
                  국토부 자동차리콜센터 ↗
                </a>
                에서 확인하세요.
              </div>
            ) : (
              <ul className="campaign-list" style={{ borderBottom: "none" }}>
                {vehicle.recalls.campaigns.map((c) => (
                  <li key={`${c.campaignNumber}-${c.modelYear}`} className="campaign-item">
                    <div className="campaign-top">
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className={`sev-tag sev-${c.severity}`}>{c.severityKo}</span>
                        <strong>{c.componentKo}</strong>
                      </div>
                      <span className="num" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                        {c.modelYear}년식 · {c.campaignNumber} · {c.reportDate}
                      </span>
                    </div>
                    <p className="campaign-desc">
                      <strong style={{ color: "var(--ink)" }}>위험 결과: {c.consequenceKo}</strong>
                      <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
                        NHTSA 원문: {c.consequence || c.summary}
                      </span>
                    </p>
                    {c.remedy && (
                      <p className="campaign-desc" style={{ color: "var(--forest)" }}>
                        <strong>무상 시정조치:</strong> {c.remedy}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside>
            <div className="paper-panel">
              <div className="eyebrow">CONTRACT CHECK ACTIONS · 계약 전 바로 실행</div>
              <div className="action-stack" style={{ marginTop: 8 }}>
                <CopyButton label="딜러·판매자 리콜 확인 문자 복사" textToCopy={dealerSms} variant="dark" />
                <a href={vehicle.serviceCenterUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                  {vehicle.serviceCenterName} ↗
                </a>
                <Link href={`/report?car=${vehicle.slug}&year=2024`} className="btn-subtle" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  안전검증 전표 공유 리포트 열기 →
                </Link>
              </div>
            </div>

            {overview && (
              <div className="paper-panel">
                <div className="eyebrow">GENRANK.COM 4주 추천 근거 · 원문 연결</div>
                <p style={{ fontSize: 13, color: "var(--ink-secondary)", margin: "4px 0 10px" }}>
                  출처:{" "}
                  <a href={vehicle.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="inline-link">
                    GenRank.com ({vehicle.nameKo}) ↗
                  </a>{" "}
                  · 4주 답변 포함률{" "}
                  <strong className="num">
                    {overview.entity.score_summary?.inclusion_rate_4w != null
                      ? `${Math.round(overview.entity.score_summary.inclusion_rate_4w * 100)}%`
                      : "실측"}
                  </strong>
                </p>
                {overview.questions && overview.questions.length > 0 && (
                  <ul className="dir-list">
                    {overview.questions.slice(0, 5).map((q) => (
                      <li key={q.slug} className="dir-item">
                        <Link href={`/q/${q.slug}`} style={{ fontSize: 13, fontWeight: 600 }}>
                          &ldquo;{q.text}&rdquo;
                        </Link>
                        <a href={genrankQuestionUrl(q.slug)} target="_blank" rel="noopener noreferrer" className="ext-link">
                          원문 ↗
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="paper-panel">
              <div className="eyebrow">같은 차급 다른 AI 추천 모델</div>
              <ul className="dir-list">
                {relatedVehicles.map((rv) => (
                  <li key={rv.slug} className="dir-item">
                    <Link href={`/v/${rv.slug}`} style={{ fontWeight: 600 }}>
                      {rv.nameKo} (AI #{rv.rank})
                    </Link>
                    <strong className="num crimson">리콜 {rv.recalls.totalCount}건</strong>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter weekLabel={weekLabel} runId={run.id} />
    </>
  );
}
