import Link from "next/link";

export function ApiErrorBanner({
  title = "실시간 데이터를 불러오지 못했습니다",
  detail = "GenRank.com API 또는 공식 리콜 서버의 일시적 응답 지연이나 요청 한도 초과로 데이터를 받지 못했습니다.",
}: {
  title?: string;
  detail?: string;
}) {
  return (
    <div className="status-banner" data-tone="error" role="alert">
      <div>
        <strong style={{ color: "var(--crimson)" }}>{title}</strong>
        <div style={{ fontSize: 12.5, color: "var(--ink-secondary)", marginTop: 2 }}>{detail}</div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Link href="/" className="pill-btn" data-active="true">
          다시 불러오기
        </Link>
        <Link href="/methodology" className="pill-btn">
          연결 상태 보기
        </Link>
      </div>
    </div>
  );
}

export function SlowResponseBanner({
  message = "외부 리콜 서버 응답이 평소보다 느립니다. 주간 캐시에 저장된 최신 검증본을 우선 표시합니다.",
  showBackLink = false,
}: {
  message?: string;
  showBackLink?: boolean;
}) {
  return (
    <div className="status-banner" data-tone="slow" role="status">
      <span>
        <strong style={{ color: "var(--amber)" }}>응답 지연 안내:</strong> {message}
      </span>
      {showBackLink && (
        <Link href="/" className="pill-btn">
          정상 화면으로 복귀
        </Link>
      )}
    </div>
  );
}
