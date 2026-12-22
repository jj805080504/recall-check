import Link from "next/link";
import type { Metadata } from "next";
import { getCategoryDetail } from "@/lib/service";
import { buildCategoryMetadata } from "@/lib/seo";
import { genrankEntityUrl, genrankQuestionUrl } from "@/lib/genrank";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const { key } = await params;
  const d = await getCategoryDetail(key).catch(() => null);
  return buildCategoryMetadata(
    key,
    d
      ? {
          labelKo: d.category?.name_ko,
          count: d.matchedVehicles.length,
          totalRecalls: d.matchedVehicles.reduce((a, v) => a + v.recalls.totalCount, 0),
          weekLabel: d.weekLabel,
        }
      : undefined
  );
}

export default async function CategoryDetailPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { category, rankings, questions, matchedVehicles, genrankUrl, weekLabel, run } = await getCategoryDetail(key);
  const totalRecalls = matchedVehicles.reduce((a, v) => a + v.recalls.totalCount, 0);

  return (
    <>
      <SiteHeader weekLabel={weekLabel} activeNav="category" />
      <main className="container">
        <nav className="breadcrumb" aria-label="경로">
          <Link href="/" className="inline-link">리콜된 추천 1면</Link>
          <span>/</span>
          <span>차급별 대조: {category?.name_ko || key}</span>
        </nav>

        <header className="detail-header">
          <div>
            <div className="eyebrow">CATEGORY RECALL AUDIT · 측정 주 {weekLabel} · 출처: GenRank.com</div>
            <h1 className="detail-title">{category?.name_ko || key} — AI 추천 순위 × 공식 리콜</h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-secondary)" }}>
              이 카테고리에서 추적 중인 글로벌 판매 모델 {matchedVehicles.length}종에서 최근 3개 연식(2023~2025) 공식 리콜{" "}
              <strong className="num crimson">{totalRecalls}건</strong>이 확인되었습니다.
            </p>
          </div>
          <div className="detail-actions">
            <a href={genrankUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary" style={{ width: "auto" }}>
              GenRank 카테고리 원문 ↗
            </a>
          </div>
        </header>

        <section className="paper-panel" style={{ padding: 0, overflow: "hidden" }}>
          <div className="ledger-wrap" style={{ border: "none" }}>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>AI 순위</th>
                  <th>추천 차종 (GenRank.com)</th>
                  <th className="right">AI 점수</th>
                  <th className="right">공식 리콜 (23~25)</th>
                  <th className="right">치명 결함</th>
                  <th className="right">상세 · 원문</th>
                </tr>
              </thead>
              <tbody>
                {rankings.slice(0, 15).map((r) => {
                  const matched = matchedVehicles.find(
                    (v) => v.genrankEntityId === r.id || v.genrankEntitySlug === r.slug || v.genrankNames.includes(r.name)
                  );
                  return (
                    <tr key={r.id}>
                      <td className="num" style={{ fontWeight: 700 }}>#{r.rank}</td>
                      <td>
                        {matched ? (
                          <Link href={`/v/${matched.slug}`} style={{ fontWeight: 700 }}>{matched.nameKo}</Link>
                        ) : (
                          <strong>{r.name}</strong>
                        )}
                      </td>
                      <td className="right num">{Number(r.score).toFixed(1)}</td>
                      <td className="right num">
                        {matched ? (
                          <strong className={matched.recalls.totalCount > 0 ? "crimson" : "forest"}>
                            {matched.recalls.totalCount}건
                          </strong>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>국토부 조회</span>
                        )}
                      </td>
                      <td className="right num">
                        {matched ? `${matched.recalls.criticalCount}건` : "—"}
                      </td>
                      <td className="right" style={{ whiteSpace: "nowrap" }}>
                        {matched ? (
                          <Link href={`/v/${matched.slug}`} className="inline-link" style={{ fontSize: 12, marginRight: 10 }}>
                            전표 보기 →
                          </Link>
                        ) : (
                          <a href="https://www.car.go.kr/ri/stat/list.do" target="_blank" rel="noopener noreferrer" className="ext-link" style={{ marginRight: 10 }}>
                            car.go.kr ↗
                          </a>
                        )}
                        <a href={genrankEntityUrl(r.slug)} target="_blank" rel="noopener noreferrer" className="ext-link">
                          GenRank ↗
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="dir-box">
          <div className="eyebrow">이 카테고리의 실제 GenRank 측정 질문 ({questions.length})</div>
          <ul className="dir-list">
            {questions.map((q) => (
              <li key={q.slug} className="dir-item">
                <Link href={`/q/${q.slug}`} style={{ fontWeight: 600 }}>&ldquo;{q.text}&rdquo;</Link>
                <a href={genrankQuestionUrl(q.slug)} target="_blank" rel="noopener noreferrer" className="ext-link">
                  GenRank 질문 원문 ↗
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter weekLabel={weekLabel} runId={run.id} />
    </>
  );
}
