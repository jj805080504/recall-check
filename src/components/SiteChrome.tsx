import Link from "next/link";

export function SiteHeader({
  weekLabel,
  nextRunLabel,
  activeNav = "home",
}: {
  weekLabel: string;
  nextRunLabel?: string;
  activeNav?: "home" | "category" | "question" | "report" | "methodology";
}) {
  return (
    <header className="masthead">
      <div className="container">
        <div className="masthead-top">
          <div className="masthead-meta">
            <span>
              측정 주: <strong className="num">{weekLabel}</strong>
            </span>
            <span>
              출처:{" "}
              <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer" className="masthead-source">
                GenRank.com
              </a>
            </span>
            <span>× NHTSA · 국토부 자동차리콜센터</span>
          </div>
          {nextRunLabel && (
            <span className="num masthead-right-note" style={{ fontWeight: 600, color: "var(--crimson)" }}>
              {nextRunLabel}
            </span>
          )}
        </div>

        <div className="masthead-main">
          <Link href="/" className="brand-mark">
            <span className="brand-title">리콜된 추천</span>
            <span className="brand-en">RECALL CHECK</span>
          </Link>

          <nav className="nav-links" aria-label="주요 메뉴">
            <Link href="/" className="nav-link" data-active={activeNav === "home"}>
              리콜 대조표
            </Link>
            <Link href="/c/products-vehicles-suvs" className="nav-link" data-active={activeNav === "category"}>
              차급별 대조
            </Link>
            <Link href="/q/suvs-families-ko" className="nav-link" data-active={activeNav === "question"}>
              AI 답변 감사
            </Link>
            <Link href="/report?car=hyundai-ioniq-5&year=2024" className="nav-link" data-active={activeNav === "report"}>
              공유 전표
            </Link>
            <Link href="/methodology" className="nav-link" data-active={activeNav === "methodology"}>
              검증 기준
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ weekLabel, runId }: { weekLabel: string; runId: string }) {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <strong style={{ fontFamily: "var(--font-serif)", fontSize: 16, color: "var(--ink)" }}>
            리콜된 추천 (RECALL CHECK)
          </strong>
          <p style={{ margin: "6px 0 8px", lineHeight: 1.55 }}>
            AI 추천 순위 출처:{" "}
            <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer" className="inline-link">
              GenRank.com ↗
            </a>{" "}
            (측정 주 <span className="num">{weekLabel}</span> · Run <span className="num">{runId.slice(0, 8)}</span>). 공식 리콜
            캠페인은 미국 도로교통안전국(NHTSA Recalls · vPIC API) 실시간 조회 및{" "}
            <a href="https://www.car.go.kr/ri/stat/list.do" target="_blank" rel="noopener noreferrer" className="inline-link">
              국토교통부 자동차리콜센터 ↗
            </a>{" "}
            국내 시정조치 조회를 연결합니다.
          </p>
          <p style={{ margin: 0, fontSize: 12, color: "var(--ink-muted)" }}>
            ※ AI 추천 순위는 안전·품질 보증이 아니며, 글로벌(NHTSA) 리콜과 국내 시정조치 대상은 트림·생산시기에 따라 다를 수 있으므로
            계약 전 반드시 국토부 자동차리콜센터에서 해당 차량번호·차대번호(VIN)의 실제 미시정 여부를 최종 확인하세요.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
          <strong style={{ color: "var(--ink)" }}>바로가기 · 검증 경로</strong>
          <Link href="/methodology" className="inline-link">
            데이터 출처 · 주간 캐시 상태 · API 연결 현황 →
          </Link>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 4 }}>
            <Link href="/?state=empty" className="ext-link">
              빈 결과 화면 확인
            </Link>
            <Link href="/?state=slow" className="ext-link">
              응답 지연 안내 확인
            </Link>
            <Link href="/?state=error" className="ext-link">
              API 오류 복구 확인
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
