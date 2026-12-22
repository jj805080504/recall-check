import Link from "next/link";
import type { Metadata } from "next";
import { getHomeAuditSnapshot } from "@/lib/service";
import { genrankCategoryUrl } from "@/lib/genrank";
import { buildHomeMetadata, SITE_URL } from "@/lib/seo";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";
import { InspectionStudio } from "@/components/InspectionStudio";
import { SlowResponseBanner } from "@/components/StatusBanners";

// Edge ISR (1h) + weekly run_id cache: genuine upstream failures propagate to Next.js ISR / error.tsx
// so Edge CDN NEVER bakes an error banner over valid prerendered HTML!
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const snap = await getHomeAuditSnapshot().catch(() => null);
  return buildHomeMetadata(
    snap
      ? {
          weekLabel: snap.weekLabel,
          totalAnswers: snap.stats.totalAnswersAudited,
          recallMentions: snap.stats.recallMentionAnswers,
          totalCampaigns: snap.stats.totalCampaigns,
          vehiclesWithRecalls: snap.stats.vehiclesWithRecalls,
          vehiclesTracked: snap.stats.vehiclesTracked,
        }
      : undefined
  );
}

export default async function HomePage() {
  const snap = await getHomeAuditSnapshot();
  const { stats, vehicles, questionAudits, categories, weekLabel, nextRunLabel, run } = snap;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "리콜된 추천 (RECALL CHECK)",
    url: SITE_URL,
    applicationCategory: "UtilitiesApplication",
    inLanguage: "ko-KR",
    description: `GenRank.com 한국어 자동차 AI 답변 ${stats.totalAnswersAudited}편 중 리콜 언급 ${stats.recallMentionAnswers}편. 반면 추천 주요 ${stats.vehiclesTracked}종 중 ${stats.vehiclesWithRecalls}종에서 공식 리콜 ${stats.totalCampaigns}건 확인. 차량등록증·차대번호(VIN) 로컬 OCR로 계약 직전 리콜을 검증하는 웹 서비스.`,
  };

  const recallRatioPct = Math.round((stats.vehiclesWithRecalls / Math.max(1, stats.vehiclesTracked)) * 100);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SiteHeader weekLabel={weekLabel} nextRunLabel={nextRunLabel} activeNav="home" />

      <main className="container">
        <section className="hero-block">
          <h1 className="hero-headline">AI가 추천한 차, 계약 전에 공식 리콜부터 대조하세요</h1>
          <p className="hero-deck">
            <strong>신차 계약·중고차(엔카·케이카) 결제 10분 전</strong> —{" "}
            <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer" className="inline-link">
              GenRank.com
            </a>{" "}
            한국어 AI 답변이 빠뜨린 <strong>공식 제작결함 리콜</strong>을 차량등록증·차대번호(VIN) 로컬 OCR로 즉시 검증합니다.
          </p>

          <div className="omission-ribbon" role="status">
            <span>
              실측 감사({weekLabel}): AI 자동차 추천 답변{" "}
              <strong className="num crimson">
                {stats.totalAnswersAudited}편 중 &lsquo;리콜·결함&rsquo; 언급 {stats.recallMentionAnswers}편 (누락률{" "}
                {stats.omissionRatePct}%)
              </strong>
            </span>
            <span className="num" style={{ fontWeight: 700 }}>
              반면 추천 {stats.vehiclesTracked}종 중{" "}
              <strong className="crimson">
                {stats.vehiclesWithRecalls}종({recallRatioPct}%) 공식 리콜 {stats.totalCampaigns}건
              </strong>{" "}
              (치명 {stats.totalCriticalCampaigns}건)
            </span>
          </div>
        </section>

        {stats.degradedRecallSources > 0 && (
          <SlowResponseBanner
            message={`일부 차종(${stats.degradedRecallSources}종)의 NHTSA 공식 리콜 응답이 지연되어 최신 캐시 및 나머지 차종 데이터를 우선 표시합니다.`}
          />
        )}

        {vehicles.length === 0 ? (
          <div className="empty-box" role="status">
            <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 18, margin: "0 0 6px" }}>
              표시할 차량 리콜 대조 데이터가 비어 있습니다
            </h2>
            <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "var(--ink-secondary)" }}>
              이번 주 GenRank 주간 측정 데이터를 불러오는 중이거나 추적 대상이 없습니다.
            </p>
            <Link href="/methodology" className="btn-primary" style={{ width: "auto", padding: "0 18px" }}>
              연결 상태 및 캐시 확인
            </Link>
          </div>
        ) : (
          <InspectionStudio
            vehicles={vehicles}
            weekLabel={weekLabel}
            nextRunLabel={nextRunLabel}
            runId={run.id}
            totalAnswersAudited={stats.totalAnswersAudited}
            recallMentionAnswers={stats.recallMentionAnswers}
          />
        )}

        {/* 3-COLUMN LIVE DATA DISCOVERY FINDINGS */}
        <section className="section" aria-label="실측 데이터 핵심 발견">
          <div className="section-head">
            <h2 className="section-title">
              실측 발견: AI 답변 {stats.totalAnswersAudited}편 중 {stats.recallMentionAnswers}편만 리콜을 말했습니다
            </h2>
            <span className="section-sub">
              출처:{" "}
              <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer" className="inline-link">
                GenRank.com ↗
              </a>{" "}
              실제 6개 AI 답변 원문 × NHTSA 공식 Recalls API 전수 대조
            </span>
          </div>

          <div className="audit-strip">
            <article className="audit-col">
              <div>
                <div className="eyebrow">발견 01 · AI 답변 리콜 완전 누락</div>
                <div className="audit-fig crimson">
                  {stats.totalAnswersAudited}편 중 {stats.recallMentionAnswers}편 ({stats.omissionRatePct}% 누락)
                </div>
                <p className="audit-copy">
                  승용차·SUV·전기차 핵심 구매 질문 {questionAudits.length}개에 대한 6개 AI 답변 원문{" "}
                  <strong className="num">{stats.totalAnswersAudited}편</strong>을 전수 검사한 결과, 리콜·제작결함·무상수리를
                  언급한 답변은 단 <strong className="num crimson">{stats.recallMentionAnswers}편</strong>이었습니다. AI는 연비·보조금·옵션만
                  말하고 안전 결함은 말하지 않습니다.
                </p>
              </div>
              {questionAudits[0] && (
                <div className="audit-links">
                  <Link href={`/q/${questionAudits[0].slug}`} className="inline-link">
                    6개 AI 답변 원문 증거 보기 →
                  </Link>
                  <a href={questionAudits[0].genrankUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                    GenRank 질문 원문 ↗
                  </a>
                </div>
              )}
            </article>

            <article className="audit-col">
              <div>
                <div className="eyebrow">발견 02 · AI 추천 상위 차종의 실제 치명 결함</div>
                <div className="audit-fig crimson">
                  {stats.vehiclesTracked}종 중 {stats.vehiclesWithRecalls}종 · 총 {stats.totalCampaigns}건
                </div>
                <p className="audit-copy">
                  최근 3개 연식(2023~2025) 공식 정부 리콜 조회 결과, AI가 상위로 꼽은 {stats.vehiclesTracked}개 모델 중{" "}
                  <strong className="num">{stats.vehiclesWithRecalls}개({recallRatioPct}%)</strong>에 총{" "}
                  <strong className="num">{stats.totalCampaigns}건</strong>의 공식 리콜이 등록돼 있으며, 그중{" "}
                  <strong className="num crimson">{stats.totalCriticalCampaigns}건</strong>이 엔진·조향·안전벨트·ICCU 동력상실·브레이크 등
                  치명 안전 결함입니다.
                </p>
              </div>
              {stats.topHazardVehicle && (
                <div className="audit-links">
                  <Link href={`/v/${stats.topHazardVehicle.slug}`} className="inline-link">
                    최다 리콜 {stats.topHazardVehicle.nameKo} ({stats.topHazardVehicle.recalls.totalCount}건) →
                  </Link>
                  <a href={stats.topHazardVehicle.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                    GenRank 차종 원문 ↗
                  </a>
                </div>
              )}
            </article>

            <article className="audit-col">
              <div>
                <div className="eyebrow">발견 03 · 전기차·가족 SUV 대표 누락 사례</div>
                {stats.topSuvHazard && stats.topEvHazard && (
                  <>
                    <div className="audit-fig amber">
                      {stats.topSuvHazard.nameKo} {stats.topSuvHazard.recalls.totalCount}건 · {stats.topEvHazard.nameKo}{" "}
                      {stats.topEvHazard.recalls.totalCount}건
                    </div>
                    <p className="audit-copy">
                      가족용 SUV 상위 <strong>{stats.topSuvHazard.nameKo}</strong>(AI #{stats.topSuvHazard.rank})에는{" "}
                      <strong>{stats.topSuvHazard.recalls.campaigns[0]?.componentKo || "핵심 부품"}</strong> 포함{" "}
                      <span className="num">{stats.topSuvHazard.recalls.totalCount}건</span>, 전기차 상위{" "}
                      <strong>{stats.topEvHazard.nameKo}</strong>(AI #{stats.topEvHazard.rank})에는{" "}
                      <strong>{stats.topEvHazard.recalls.campaigns[0]?.componentKo || "전력·배터리"}</strong> 포함{" "}
                      <span className="num">{stats.topEvHazard.recalls.totalCount}건</span>의 공식 리콜이 존재합니다.
                    </p>
                  </>
                )}
              </div>
              {stats.topEvHazard && (
                <div className="audit-links">
                  <Link href={`/v/${stats.topEvHazard.slug}`} className="inline-link">
                    {stats.topEvHazard.nameKo} 리콜 전표 →
                  </Link>
                  <a href="https://www.car.go.kr/ri/stat/list.do" target="_blank" rel="noopener noreferrer" className="ext-link">
                    국토부 자동차리콜센터 ↗
                  </a>
                </div>
              )}
            </article>
          </div>
        </section>

        {/* DIRECTORY: CATEGORIES + 9 AUDITED QUESTIONS WITH DIRECT GENRANK LINKS */}
        <section className="section" id="audit-directory">
          <div className="section-head">
            <h2 className="section-title">차급별 · 실제 질문별 AI 답변 리콜 감사 목록</h2>
            <span className="section-sub">
              측정 주 {weekLabel} · 모든 항목에 개별 페이지와 GenRank.com 클릭 가능 원문 링크를 제공합니다
            </span>
          </div>

          <div className="two-col-dir">
            <div className="dir-box">
              <div className="eyebrow">QUESTIONS · 실제 질문별 6개 AI 리콜 누락 감사 ({questionAudits.length})</div>
              <ul className="dir-list">
                {questionAudits.map((q) => (
                  <li key={q.slug} className="dir-item">
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/q/${q.slug}`} style={{ fontWeight: 600 }}>
                        &ldquo;{q.text}&rdquo;
                      </Link>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 2 }}>
                        {q.categoryKo} · 리콜 언급{" "}
                        <strong className="num crimson">
                          {q.recallMentionCount}/{q.totalResponses}편
                        </strong>
                      </div>
                    </div>
                    <a href={q.genrankUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                      GenRank 질문 ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="dir-box">
              <div className="eyebrow">CATEGORIES &amp; MODELS · 차급별 · 주요 차종 개별 대조표</div>
              <ul className="dir-list">
                {categories.map((c) => (
                  <li key={c.key} className="dir-item">
                    <div>
                      <Link href={`/c/${c.key}`} style={{ fontWeight: 700 }}>
                        {c.labelKo}
                      </Link>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{c.descKo}</div>
                    </div>
                    <a href={genrankCategoryUrl(c.key)} target="_blank" rel="noopener noreferrer" className="ext-link">
                      GenRank 카테고리 ↗
                    </a>
                  </li>
                ))}
                {vehicles.slice(0, 6).map((v) => (
                  <li key={`dir-${v.slug}`} className="dir-item">
                    <div>
                      <Link href={`/v/${v.slug}`} style={{ fontWeight: 600 }}>
                        {v.nameKo}
                      </Link>{" "}
                      <span className="num" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                        ({v.segmentKo} #{v.rank} · 리콜 <strong className="crimson">{v.recalls.totalCount}건</strong>)
                      </span>
                    </div>
                    <a href={v.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                      GenRank 차종 ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter weekLabel={weekLabel} runId={run.id} />
    </>
  );
}
