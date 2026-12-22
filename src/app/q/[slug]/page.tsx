import Link from "next/link";
import type { Metadata } from "next";
import { getQuestionDetail } from "@/lib/service";
import { buildQuestionMetadata } from "@/lib/seo";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";

export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = await getQuestionDetail(slug).catch(() => null);
  return buildQuestionMetadata(
    slug,
    d
      ? {
          text: d.question?.text,
          totalResponses: d.totalResponses,
          recallMentionCount: d.recallMentionCount,
          weekLabel: d.weekLabel,
        }
      : undefined
  );
}

export default async function QuestionDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { question, responses, recallMentionCount, totalResponses, genrankUrl, weekLabel, run } = await getQuestionDetail(slug);

  return (
    <>
      <SiteHeader weekLabel={weekLabel} activeNav="question" />
      <main className="container">
        <nav className="breadcrumb" aria-label="경로">
          <Link href="/" className="inline-link">리콜된 추천 1면</Link>
          <span>/</span>
          <span>6개 AI 답변 원문 감사</span>
        </nav>

        <header className="detail-header">
          <div>
            <div className="eyebrow">6 AI ANSWER OMISSION AUDIT · 측정 주 {weekLabel} · 출처: GenRank.com</div>
            <h1 className="detail-title">&ldquo;{question?.text || slug}&rdquo;</h1>
            <p style={{ margin: 0, fontSize: 14.5, color: "var(--ink-secondary)" }}>
              6개 AI 답변 <strong className="num">{totalResponses}편</strong> 중 리콜·제작결함을 언급한 답변은{" "}
              <strong className="num crimson">{recallMentionCount}편</strong>입니다. 아래에서 각 AI가 추천한 차량의 실제 공식 리콜
              현황을 원문과 나란히 대조합니다.
            </p>
          </div>
          <div className="detail-actions">
            <a href={genrankUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary" style={{ width: "auto" }}>
              GenRank 질문 원문 ↗
            </a>
          </div>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14 }}>
          {responses.map((r) => (
            <article key={r.model_id} className="paper-panel" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8, paddingBottom: 8, borderBottom: "1px solid var(--rule)" }}>
                <strong style={{ fontSize: 16 }}>{r.modelName}</strong>
                <span className={`sev-tag ${r.mentionedRecall ? "forest" : "sev-critical"}`}>
                  {r.mentionedRecall ? "리콜·결함 언급 포함" : "리콜·결함 언급 0건 (누락)"}
                </span>
              </div>

              {r.matchedVehicles.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  {r.matchedVehicles.map((mv) => (
                    <Link key={mv.slug} href={`/v/${mv.slug}`} className="quick-chip">
                      {mv.nameKo} · <strong className="num crimson">공식 리콜 {mv.recallCount}건</strong>
                    </Link>
                  ))}
                </div>
              )}

              <p style={{ margin: "10px 0 0", fontSize: 13.5, color: "var(--ink-secondary)", lineHeight: 1.6, whiteSpace: "pre-line" }}>
                {(r.response_text || "원문 답변이 제공되지 않았습니다.").slice(0, 560)}
                {(r.response_text || "").length > 560 ? "…" : ""}
              </p>
            </article>
          ))}
        </div>
      </main>
      <SiteFooter weekLabel={weekLabel} runId={run.id} />
    </>
  );
}
