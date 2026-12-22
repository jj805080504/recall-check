"use client";

import Link from "next/link";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="container" style={{ padding: "48px 20px" }}>
      <div className="status-banner" data-tone="error" role="alert">
        <div>
          <strong style={{ color: "var(--crimson)", fontSize: 16 }}>
            실시간 GenRank 또는 공식 리콜 서버와 일시적으로 연결하지 못했습니다
          </strong>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--ink-secondary)" }}>
            API 요청 한도 또는 외부 리콜 서버 지연으로 응답이 중단되었습니다. 잠시 후 다시 시도해 주세요.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="pill-btn" data-active="true" onClick={() => reset()}>
            다시 불러오기
          </button>
          <Link href="/methodology" className="pill-btn">
            연결 상태 확인
          </Link>
        </div>
      </div>
    </main>
  );
}
