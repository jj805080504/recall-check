import Link from "next/link";
import type { Metadata } from "next";
import { getMethodologySummary } from "@/lib/service";
import { getGenRankCacheStats } from "@/lib/genrank";
import { buildMethodologyMetadata } from "@/lib/seo";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return buildMethodologyMetadata();
}

export default async function MethodologyPage() {
  const { snapshot, totalKoCategories } = await getMethodologySummary();
  const cache = getGenRankCacheStats();

  return (
    <>
      <SiteHeader weekLabel={snapshot.weekLabel} nextRunLabel={snapshot.nextRunLabel} activeNav="methodology" />
      <main className="container">
        <nav className="breadcrumb" aria-label="경로">
          <Link href="/" className="inline-link">리콜된 추천 1면</Link>
          <span>/</span>
          <span>검증 기준 · API 연결 · 주간 캐시 상태</span>
        </nav>

        <header className="detail-header">
          <div>
            <div className="eyebrow">DATA SOURCES &amp; CACHE MONITOR</div>
            <h1 className="detail-title">검증 기준 · 실시간 API · 주간 캐시 상태</h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-secondary)" }}>
              모든 AI 추천 순위와 답변 원문은 서버 전용 <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer" className="inline-link">GenRank.com API v2 ↗</a>에서 실시간 호출하며, 공식 리콜·VIN 디코딩은 NHTSA 공식 API와 국토교통부 자동차리콜센터를 연결합니다.
            </p>
          </div>
        </header>

        <div className="two-col-dir">
          <section className="paper-panel">
            <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 18, margin: "0 0 10px" }}>1. 사용한 GenRank.com API v2 경로 (6종)</h2>
            <ul className="dir-list">
              <li className="dir-item"><code>GET /api/v2/runs?language=ko</code><span>15분 주기 주간 run_id 자동 갱신</span></li>
              <li className="dir-item"><code>GET /api/v2/categories?language=ko</code><span>한국어 {totalKoCategories}개 카테고리 확인</span></li>
              <li className="dir-item"><code>GET /api/v2/categories/{`{key}`}/rankings?language=ko</code><span>승용차·SUV·전기차 순위</span></li>
              <li className="dir-item"><code>GET /api/v2/categories/{`{key}`}/questions?language=ko</code><span>차급별 측정 질문 목록</span></li>
              <li className="dir-item"><code>GET /api/v2/questions/{`{slug}`}/results?language=ko</code><span>6개 AI 답변 원문 누락 감사</span></li>
              <li className="dir-item"><code>GET /api/v2/entities/{`{id}`}/overview?language=ko</code><span>차종별 4주 추이·근거 질문</span></li>
            </ul>
          </section>

          <section className="paper-panel">
            <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 18, margin: "0 0 10px" }}>2. 공식 외부 리콜 API · 로컬 OCR 개인정보 보호</h2>
            <ul className="dir-list">
              <li className="dir-item"><code>api.nhtsa.gov/recalls/recallsByVehicle</code><span>연식·차종별 공식 리콜 캠페인</span></li>
              <li className="dir-item"><code>vpic.nhtsa.dot.gov/.../DecodeVinValues</code><span>17자리 차대번호 실시간 디코딩</span></li>
              <li className="dir-item"><code>car.go.kr (국토교통부 자동차리콜센터)</code><span>국내 번호판·VIN 미시정 조회</span></li>
              <li className="dir-item"><code>tesseract.js (브라우저 로컬 OCR)</code><span>차량등록증 사진 서버 전송 0B</span></li>
            </ul>
          </section>
        </div>

        <section className="paper-panel">
          <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 18, margin: "0 0 10px" }}>3. 실시간 주간 캐시 상태 · 안정성 검증 경로</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 13, marginBottom: 14 }}>
            <span className="pill-btn" style={{ cursor: "default" }}>활성 Run: <strong className="num" style={{ marginLeft: 4 }}>{snapshot.run.id.slice(0, 8)}</strong></span>
            <span className="pill-btn" style={{ cursor: "default" }}>측정 주: <strong className="num" style={{ marginLeft: 4 }}>{snapshot.run.week_start}</strong></span>
            <span className="pill-btn" style={{ cursor: "default" }}>캐시 히트/호출: <strong className="num" style={{ marginLeft: 4 }}>{cache.hits} / {cache.fetches}</strong></span>
            <span className="pill-btn" style={{ cursor: "default" }}>감사 완료 AI 답변: <strong className="num" style={{ marginLeft: 4 }}>{snapshot.stats.totalAnswersAudited}편</strong></span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Link href="/?state=empty" className="pill-btn">빈 검색 결과 화면 테스트 →</Link>
            <Link href="/?state=slow" className="pill-btn">응답 지연 안내 배너 테스트 →</Link>
            <Link href="/?state=error" className="pill-btn">API 오류 복구 화면 테스트 →</Link>
          </div>
        </section>
      </main>
      <SiteFooter weekLabel={snapshot.weekLabel} runId={snapshot.run.id} />
    </>
  );
}
