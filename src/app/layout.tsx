import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/seo";
import "./tokens.css";
import "./globals.css";
import "./responsive.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "리콜된 추천 — AI가 추천한 첫 차·SUV·전기차, 계약 전 공식 리콜 대조표",
    template: "%s | 리콜된 추천",
  },
  description:
    "AI가 추천한 승용차·SUV·전기차 답변에서 빠진 공식 제작결함 리콜을 NHTSA·국토부 자동차리콜센터와 실시간 대조하고 차량등록증·차대번호(VIN) 로컬 OCR로 검증합니다.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f2ea",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
