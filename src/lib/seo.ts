import type { Metadata } from "next";
import { AUDIT_QUESTIONS, findVehicleBySlug, VEHICLE_CATEGORIES } from "./vehicles";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://recall-check-kappa.vercel.app";

function ogUrl(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v && v.trim()) qs.set(k, v.trim());
  }
  return `/api/og?${qs.toString()}`;
}

/** 1) Home (/) — AI Recall Omission Audit + VIN/OCR Scanner */
export function buildHomeMetadata(live?: {
  weekLabel?: string;
  totalAnswers?: number;
  recallMentions?: number;
  totalCampaigns?: number;
  vehiclesWithRecalls?: number;
  vehiclesTracked?: number;
}): Metadata {
  const title = "리콜된 추천 — AI가 추천한 첫 차·SUV·전기차, 계약 전 공식 리콜 대조표";
  const description = live?.totalAnswers
    ? `${live.weekLabel ?? "이번 주"} GenRank.com 한국어 자동차 AI 답변 ${live.totalAnswers}편 중 리콜 언급은 ${
        live.recallMentions ?? 0
      }편. 반면 AI 추천 주요 ${live.vehiclesTracked ?? 18}종 중 ${live.vehiclesWithRecalls ?? 18}종에서 공식 리콜 ${
        live.totalCampaigns ?? 0
      }건 확인. 차량등록증·차대번호(VIN) 로컬 OCR로 계약 직전 리콜을 즉시 조회합니다.`
    : "AI가 추천한 승용차·SUV·전기차 답변에서 빠진 공식 제작결함 리콜을 NHTSA·국토부 자동차리콜센터와 실시간 대조하고 차대번호(VIN) 로컬 OCR로 검증합니다.";

  const image = ogUrl({
    kicker: `RECALL CHECK · ${live?.weekLabel ?? "GENRANK.COM"}`,
    title: `AI 자동차 답변 ${live?.totalAnswers ?? 54}편 중 리콜 언급 ${live?.recallMentions ?? 0}편`,
    sub: "차량등록증·차대번호(VIN) 로컬 OCR × GenRank 추천 순위 × 공식 정부 리콜 대조표",
    badge: `${live?.totalCampaigns ?? "실시간"}건 공식 리콜`,
    tone: "crimson",
  });

  return {
    title,
    description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      url: "/",
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** 2) Vehicle Detail (/v/[slug]) */
export function buildVehicleMetadata(
  slug: string,
  live?: { rank?: number; categoryKo?: string; totalRecalls?: number; criticalRecalls?: number; weekLabel?: string }
): Metadata {
  const v = findVehicleBySlug(slug);
  if (!v) return { title: "차종을 찾을 수 없습니다", description: "요청하신 차량 리콜 대조 페이지를 찾지 못했습니다." };

  const rankStr = live?.rank ? `${live.categoryKo || v.segmentKo} AI #${live.rank}` : v.segmentKo;
  const recallStr = live?.totalRecalls != null ? `공식 리콜 ${live.totalRecalls}건` : "공식 리콜 대조";
  const title = `${v.nameKo} — ${rankStr} · ${recallStr} (계약 전 확인)`;
  const description = `${v.nameKo}(${v.nhtsaMake} ${v.nhtsaModel})의 ${
    live?.weekLabel ?? "이번 주"
  } GenRank.com 추천 순위(${rankStr})와 2022~2025 공식 리콜 ${live?.totalRecalls ?? ""}건(치명 결함 ${
    live?.criticalRecalls ?? ""
  }건), 딜러 확인 문자 및 국토부 car.go.kr 조회를 제공합니다.`;

  const image = ogUrl({
    kicker: `${v.segmentKo} · ${rankStr}`,
    title: `${v.nameKo} 안전검증 전표`,
    sub: `GenRank AI 추천 순위 vs NHTSA·국토부 공식 제작결함 리콜 캠페인 대조`,
    badge: live?.totalRecalls != null ? `리콜 ${live.totalRecalls}건 (치명 ${live.criticalRecalls ?? 0})` : "LIVE",
    tone: (live?.criticalRecalls ?? 0) > 0 ? "crimson" : "forest",
  });

  const path = `/v/${v.slug}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      locale: "ko_KR",
      url: path,
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** 3) Category Detail (/c/[key]) */
export function buildCategoryMetadata(
  key: string,
  live?: { labelKo?: string; count?: number; totalRecalls?: number; weekLabel?: string }
): Metadata {
  const known = VEHICLE_CATEGORIES.find((c) => c.key === key);
  const label = live?.labelKo || known?.labelKo || key;
  const title = `${label} — GenRank AI 추천 순위 × 공식 리콜 대조`;
  const description = `GenRank.com '${label}' 카테고리의 ${live?.weekLabel ?? "이번 주"} 추천 순위와 추적 차종 공식 리콜 ${
    live?.totalRecalls ?? ""
  }건을 전수 대조합니다.`;

  const image = ogUrl({
    kicker: `CATEGORY AUDIT · ${key.toUpperCase()}`,
    title: `${label} 리콜 대조표`,
    sub: `AI가 상위로 추천한 ${label} 모델의 최근 공식 제작결함 리콜 현황`,
    badge: live?.totalRecalls != null ? `총 ${live.totalRecalls}건 리콜` : "LIVE AUDIT",
    tone: "amber",
  });

  const path = `/c/${encodeURIComponent(key)}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      locale: "ko_KR",
      url: path,
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** 4) Question Detail (/q/[slug]) */
export function buildQuestionMetadata(
  slug: string,
  live?: { text?: string; totalResponses?: number; recallMentionCount?: number; weekLabel?: string }
): Metadata {
  const known = AUDIT_QUESTIONS.find((q) => q.slug === slug);
  const qText = live?.text || known?.text || slug;
  const title = `"${qText}" — 6개 AI 답변 리콜 언급 ${live?.recallMentionCount ?? 0}/${live?.totalResponses ?? 6}편`;
  const description = `GenRank.com 질문 '${qText}'(${live?.weekLabel ?? "주간 측정"})에 대한 6개 AI 답변 원문에서 리콜·결함 경고가 몇 편이나 빠졌는지 실제 정부 리콜 캠페인과 대조합니다.`;

  const image = ogUrl({
    kicker: "QUESTION OMISSION AUDIT · 6 AI MODELS",
    title: `"${qText}"`,
    sub: `6개 AI 답변 원문 중 리콜 언급 ${live?.recallMentionCount ?? 0}편 / ${live?.totalResponses ?? 6}편`,
    badge: `누락률 ${live?.totalResponses ? Math.round(((live.totalResponses - (live.recallMentionCount ?? 0)) / live.totalResponses) * 100) : 100}%`,
    tone: "crimson",
  });

  const path = `/q/${encodeURIComponent(slug)}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      locale: "ko_KR",
      url: path,
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** 5) Shareable Vehicle / VIN Inspection Report (/report) */
export function buildReportMetadata(opts: {
  carName?: string;
  year?: number;
  vin?: string;
  recallCount?: number;
  criticalCount?: number;
  weekLabel?: string;
}): Metadata {
  const label = opts.carName ? `${opts.year ? `${opts.year} ` : ""}${opts.carName}` : "차량 안전검증 전표";
  const title = `${label} — 공식 리콜 ${opts.recallCount ?? 0}건 안전검증 전표`;
  const description = `${label}${opts.vin ? ` (VIN ${opts.vin})` : ""}의 계약 전 공식 리콜 ${opts.recallCount ?? 0}건(치명 ${
    opts.criticalCount ?? 0
  }건) 검증 결과와 딜러 확인 문자·국토부 자동차리콜센터 조회 리포트입니다.`;

  const image = ogUrl({
    kicker: `INSPECTION REPORT · ${opts.vin || opts.weekLabel || "RECALL CHECK"}`,
    title: `${label}`,
    sub: `계약·시승 직전 공식 리콜 안전검증 전표 · GenRank.com × NHTSA × 국토부 car.go.kr`,
    badge: `공식 리콜 ${opts.recallCount ?? 0}건`,
    tone: (opts.criticalCount ?? 0) > 0 ? "crimson" : "forest",
  });

  return {
    title,
    description,
    alternates: { canonical: "/report" },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      url: "/report",
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** 6) Methodology (/methodology) */
export function buildMethodologyMetadata(): Metadata {
  const title = "검증 기준 · API 연결 · 주간 캐시 상태";
  const description =
    "리콜된 추천이 사용하는 GenRank.com API v2 6개 경로, NHTSA 공식 Recalls/vPIC API, 국토부 자동차리콜센터 연동 기준과 오류·지연·빈 결과 처리 방식을 공개합니다.";

  const image = ogUrl({
    kicker: "METHODOLOGY & DATA SOURCES",
    title: "리콜된 추천 검증 기준",
    sub: "GenRank API v2 6경로 · NHTSA 실시간 리콜/VIN API · 브라우저 로컬 OCR(0B 전송)",
    badge: "VERIFIED SOURCES",
    tone: "forest",
  });

  return {
    title,
    description,
    alternates: { canonical: "/methodology" },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      url: "/methodology",
      siteName: "리콜된 추천",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
