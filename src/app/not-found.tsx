import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container" style={{ padding: "48px 20px" }}>
      <div className="empty-box">
        <h1 style={{ fontFamily: "var(--font-serif)", fontSize: 22, margin: "0 0 8px" }}>
          요청하신 차량 또는 대조 페이지를 찾지 못했습니다
        </h1>
        <p style={{ color: "var(--ink-secondary)", fontSize: 14, margin: "0 0 16px" }}>
          1면에서 17자리 차대번호(VIN)를 입력하거나 AI 추천 인기 차종 18종에서 바로 조회할 수 있습니다.
        </p>
        <Link href="/" className="btn-primary" style={{ width: "auto", padding: "0 20px" }}>
          리콜된 추천 1면으로 돌아가기
        </Link>
      </div>
    </main>
  );
}
