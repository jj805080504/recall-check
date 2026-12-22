"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AuditedVehicleRow, RedlineSituationBundle } from "@/lib/service";
import type { RecallCampaign } from "@/lib/nhtsa";
import { VinOcrScanner, type LiveVinLookupPayload } from "./VinOcrScanner";
import { CopyButton } from "./CopyButton";
import { ApiErrorBanner, SlowResponseBanner } from "./StatusBanners";

const GARAGE_KEY = "recall_check_redline_garage_v2";

interface SavedCandidate {
  slug: string;
  nameKo: string;
  vin?: string;
  savedRecallCount: number;
  savedAiRank: number;
  savedWeek: string;
  checkedCampaigns: string[];
}

interface TextSegment {
  kind: "text" | "mark";
  text: string;
  vehicle?: AuditedVehicleRow;
}

const SAMPLE_CUSTOM_PASTE = `요즘 가족용 SUV로 현대 싼타페 하이브리드나 기아 쏘렌토를 가장 많이 추천합니다.
전기차까지 고민 중이라면 현대 아이오닉 5나 테슬라 Model Y도 실내 공간과 보조금 혜택이 좋아 만족도가 높습니다.`;

/** Clean markdown noise from raw GenRank AI responses and weave inline crimson redline marks onto every matched car */
function buildRedlineSegments(rawText: string, vehicles: AuditedVehicleRow[]): { segments: TextSegment[]; matchedVehicles: AuditedVehicleRow[] } {
  const cleaned = rawText
    .replace(/\*\*/g, "")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/^\|[\s\-:|]+\|$/gm, "")
    .replace(/^\|(.+)\|$/gm, (_, row: string) =>
      "· " +
      row
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean)
        .join(" / ")
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Collect longest aliases first so "현대 싼타페" matches before "싼타페"
  const aliasEntries: { alias: string; vehicle: AuditedVehicleRow }[] = [];
  for (const v of vehicles) {
    const names = Array.from(new Set([v.nameKo, ...v.genrankNames, ...v.aliases])).filter((a) => a.length >= 2);
    for (const alias of names) {
      aliasEntries.push({ alias, vehicle: v });
    }
  }
  aliasEntries.sort((a, b) => b.alias.length - a.alias.length);

  const escaped = aliasEntries.map((e) => e.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (escaped.length === 0) return { segments: [{ kind: "text", text: cleaned }], matchedVehicles: [] };

  const rx = new RegExp(`(${escaped.join("|")})`, "gi");
  const segments: TextSegment[] = [];
  const seenSlugs = new Set<string>();
  const matchedVehicles: AuditedVehicleRow[] = [];

  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(cleaned)) !== null) {
    const hitStr = m[0];
    const start = m.index;
    const hitLow = hitStr.toLowerCase();
    const found = aliasEntries.find((e) => e.alias.toLowerCase() === hitLow)?.vehicle;
    if (!found) continue;

    if (start > lastIdx) {
      segments.push({ kind: "text", text: cleaned.slice(lastIdx, start) });
    }
    // Annotate first occurrence of each vehicle with full inline crimson caret to keep manuscript super readable!
    if (!seenSlugs.has(found.slug)) {
      seenSlugs.add(found.slug);
      matchedVehicles.push(found);
      segments.push({ kind: "mark", text: hitStr, vehicle: found });
    } else {
      segments.push({ kind: "text", text: hitStr });
    }
    lastIdx = start + hitStr.length;
  }
  if (lastIdx < cleaned.length) {
    segments.push({ kind: "text", text: cleaned.slice(lastIdx) });
  }

  return { segments, matchedVehicles };
}

export function RedlineStudio({
  situations,
  vehicles,
  weekLabel,
  nextRunLabel,
  runId,
  totalAnswersAudited,
  recallMentionAnswers,
}: {
  situations: RedlineSituationBundle[];
  vehicles: AuditedVehicleRow[];
  weekLabel: string;
  nextRunLabel: string;
  runId: string;
  totalAnswersAudited: number;
  recallMentionAnswers: number;
}) {
  const [mode, setMode] = useState<"audit" | "paste" | "vin">("audit");
  const [situationIdx, setSituationIdx] = useState(0);
  const [modelIdx, setModelIdx] = useState(0);
  const [customText, setCustomText] = useState(SAMPLE_CUSTOM_PASTE);
  const [yearFilter, setYearFilter] = useState<"all" | 2025 | 2024 | 2023>("all");
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [liveVin, setLiveVin] = useState<LiveVinLookupPayload | null>(null);
  const [checkedByCar, setCheckedByCar] = useState<Record<string, string[]>>({});
  const [garage, setGarage] = useState<SavedCandidate[]>([]);
  const [diagnosticState, setDiagnosticState] = useState<string | null>(null);

  const activeSituation = situations[situationIdx] || situations[0];
  const activeManuscript = activeSituation?.manuscripts[modelIdx] || activeSituation?.manuscripts[0];

  const redlineData = useMemo(() => {
    const sourceText = mode === "paste" ? customText : activeManuscript?.responseText || "";
    return buildRedlineSegments(sourceText, vehicles);
  }, [mode, customText, activeManuscript, vehicles]);

  // Keep selectedSlug synced to the first car inside the current redlined AI answer if not manually picked
  const effectiveVehicle = useMemo(() => {
    if (selectedSlug) {
      const hit = vehicles.find((v) => v.slug === selectedSlug);
      if (hit) return hit;
    }
    return redlineData.matchedVehicles[0] || vehicles[0];
  }, [selectedSlug, redlineData.matchedVehicles, vehicles]);

  useEffect(() => {
    try {
      const st = new URLSearchParams(window.location.search).get("state");
      if (st) {
        setDiagnosticState(st);
        if (st === "empty") {
          setMode("paste");
          setCustomText("차종 이름이 들어 있지 않은 일반 문장입니다.");
        }
      }
      const raw = localStorage.getItem(GARAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedCandidate[];
        if (Array.isArray(parsed)) {
          setGarage(parsed.slice(0, 5));
          const map: Record<string, string[]> = {};
          for (const g of parsed) {
            map[g.vin || g.slug] = g.checkedCampaigns || [];
          }
          setCheckedByCar(map);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeCarKey = liveVin ? liveVin.vin : effectiveVehicle?.slug || "default";
  const checkedSet = useMemo(() => new Set(checkedByCar[activeCarKey] || []), [checkedByCar, activeCarKey]);

  const activeCampaigns: RecallCampaign[] = useMemo(() => {
    if (liveVin) return liveVin.recalls;
    if (!effectiveVehicle) return [];
    const list = effectiveVehicle.recalls.campaigns;
    return yearFilter === "all"
      ? list
      : list.filter((c) => (c.affectedYears ? c.affectedYears.includes(yearFilter) : c.modelYear === yearFilter));
  }, [liveVin, effectiveVehicle, yearFilter]);

  const unconfirmedCampaigns = activeCampaigns.filter((c) => !checkedSet.has(c.campaignNumber));
  const unconfirmedCritical = unconfirmedCampaigns.filter((c) => c.severity === "critical").length;

  const activeTitle = liveVin
    ? `${liveVin.modelYear} ${liveVin.matchedNameKo || `${liveVin.make} ${liveVin.model}`}`
    : effectiveVehicle?.nameKo || "";
  const activeYearLabel = liveVin
    ? `${liveVin.modelYear}년식 · VIN`
    : yearFilter === "all"
      ? "23~25년식"
      : `${yearFilter}년식`;

  const manuscriptTotalRecalls = redlineData.matchedVehicles.reduce((acc, v) => acc + v.recalls.totalCount, 0);
  const manuscriptCriticalRecalls = redlineData.matchedVehicles.reduce((acc, v) => acc + v.recalls.criticalCount, 0);

  function toggleCampaignChecked(campaignNum: string) {
    setCheckedByCar((prev) => {
      const cur = prev[activeCarKey] || [];
      const nextList = cur.includes(campaignNum) ? cur.filter((x) => x !== campaignNum) : [...cur, campaignNum];
      const nextMap = { ...prev, [activeCarKey]: nextList };
      // Also persist into saved garage if this vehicle is already saved
      setGarage((gPrev) => {
        const updated = gPrev.map((item) =>
          (item.vin || item.slug) === activeCarKey ? { ...item, checkedCampaigns: nextList } : item
        );
        try {
          localStorage.setItem(GARAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      return nextMap;
    });
  }

  const isSavedInGarage = garage.some((g) => (g.vin || g.slug) === activeCarKey);

  function toggleSaveCandidate() {
    if (!effectiveVehicle && !liveVin) return;
    const entry: SavedCandidate = liveVin
      ? {
          slug: liveVin.matchedSlug || effectiveVehicle?.slug || "vin",
          nameKo: activeTitle,
          vin: liveVin.vin,
          savedRecallCount: activeCampaigns.length,
          savedAiRank: effectiveVehicle?.rank ?? 0,
          savedWeek: weekLabel,
          checkedCampaigns: Array.from(checkedSet),
        }
      : {
          slug: effectiveVehicle.slug,
          nameKo: effectiveVehicle.nameKo,
          savedRecallCount: effectiveVehicle.recalls.totalCount,
          savedAiRank: effectiveVehicle.rank,
          savedWeek: weekLabel,
          checkedCampaigns: Array.from(checkedSet),
        };

    setGarage((prev) => {
      const exists = prev.some((x) => (x.vin || x.slug) === activeCarKey);
      const next = exists ? prev.filter((x) => (x.vin || x.slug) !== activeCarKey) : [entry, ...prev].slice(0, 5);
      try {
        localStorage.setItem(GARAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Dynamic Dealer SMS: automatically includes ONLY remaining unchecked defects!
  const dealerSmsText = useMemo(() => {
    const targets = unconfirmedCampaigns.length > 0 ? unconfirmedCampaigns : activeCampaigns;
    const topParts = targets
      .slice(0, 3)
      .map((c) => `${c.componentKo}(${c.campaignNumber})`)
      .join(", ");
    const vinPart = liveVin ? ` [VIN ${liveVin.vin}]` : "";
    if (targets.length === 0) {
      return `안녕하세요. ${activeTitle}(${activeYearLabel})${vinPart} 계약 전 국토교통부 자동차리콜센터 기준 국내 미시정 리콜 및 무상수리 이행 내역 확인 부탁드립니다.`;
    }
    return `안녕하세요. 문의드린 ${activeTitle}(${activeYearLabel})${vinPart} 계약 전 아직 확인되지 않은 공식 리콜 ${targets.length}건(${topParts})의 시정조치 완료 여부와 국토부 자동차리콜센터 조회·정비이력서 확인 부탁드립니다.`;
  }, [activeTitle, activeYearLabel, liveVin, unconfirmedCampaigns, activeCampaigns]);

  const reportHref = liveVin
    ? `/report?vin=${encodeURIComponent(liveVin.vin)}&car=${encodeURIComponent(liveVin.matchedSlug || effectiveVehicle?.slug || "")}&year=${liveVin.modelYear}`
    : `/report?car=${encodeURIComponent(effectiveVehicle?.slug || "")}&year=${yearFilter === "all" ? 2024 : yearFilter}`;

  function downloadSundayWatchIcs() {
    const now = new Date();
    const daysToSun = (7 - now.getDay()) % 7 || 7;
    const target = new Date(now.getTime() + daysToSun * 86400_000);
    const ymd = `${target.getFullYear()}${String(target.getMonth() + 1).padStart(2, "0")}${String(target.getDate()).padStart(2, "0")}`;
    const shareFull = `https://recall-check-kappa.vercel.app${reportHref}`;
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//RECALLCHECK//Sunday Recall Watch//KO",
      "BEGIN:VEVENT",
      `DTSTART;TZID=Asia/Seoul:${ymd}T210000`,
      `DTEND;TZID=Asia/Seoul:${ymd}T211500`,
      `SUMMARY:[리콜된 추천] ${activeTitle} 주간 신규 리콜·AI 추천 변동 점검`,
      `DESCRIPTION:GenRank 일요일 새 측정 반영 및 신규 리콜 확인: ${shareFull}`,
      `URL:${shareFull}`,
      "RRULE:FREQ=WEEKLY;BYDAY=SU",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recall-sunday-watch-${effectiveVehicle?.slug || "car"}-${ymd}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (diagnosticState === "error") {
    return <ApiErrorBanner />;
  }

  return (
    <>
      {diagnosticState === "slow" && (
        <SlowResponseBanner
          message={`외부 리콜 서버(NHTSA) 또는 GenRank API 응답이 평소보다 느립니다. 주간 캐시에 저장된 최신 검증본(${weekLabel})을 우선 표시합니다.`}
          showBackLink
        />
      )}

      {/* TOP SITUATION SWITCHER: Real-life buyer situations (NOT a ranking dashboard!) */}
      <nav className="situation-bar" aria-label="차량 구매 상황 및 대조 방식 선택">
        {situations.map((s, idx) => (
          <button
            key={s.slug}
            type="button"
            className="sit-btn"
            data-active={mode === "audit" && situationIdx === idx}
            onClick={() => {
              setMode("audit");
              setSituationIdx(idx);
              setModelIdx(0);
              setLiveVin(null);
              setSelectedSlug("");
              setDiagnosticState(null);
            }}
          >
            {s.situationLabel}
          </button>
        ))}
        <button
          type="button"
          className="sit-btn sit-btn-accent"
          data-active={mode === "vin"}
          onClick={() => {
            setMode("vin");
            setDiagnosticState(null);
          }}
        >
          차량등록증·VIN 스캔
        </button>
        <button
          type="button"
          className="sit-btn"
          data-active={mode === "paste"}
          onClick={() => {
            setMode("paste");
            setDiagnosticState(null);
          }}
        >
          내 AI 답변·매물 붙여넣기
        </button>
      </nav>

      {/* Optional On-Device VIN/OCR Scanner Tray when user clicks "차량등록증·VIN 스캔" or has active VIN */}
      {(mode === "vin" || liveVin) && (
        <VinOcrScanner
          onVinDecoded={(payload) => {
            setLiveVin(payload);
            if (payload.matchedSlug) setSelectedSlug(payload.matchedSlug);
          }}
          onVehicleMatchedWithoutVin={(slug, yr) => {
            setLiveVin(null);
            setSelectedSlug(slug);
            if (yr === 2023 || yr === 2024 || yr === 2025) setYearFilter(yr);
          }}
          onClearVin={() => setLiveVin(null)}
          activeVinSummary={
            liveVin
              ? {
                  vin: liveVin.vin,
                  label: `${liveVin.modelYear} ${liveVin.make} ${liveVin.model}`,
                  recallCount: liveVin.recalls.length,
                  elapsedMs: liveVin.elapsedMs,
                }
              : null
          }
        />
      )}

      <section className="studio-grid" id="redline-studio" aria-label="AI 답변 빨간펜 원문 대조 및 계약 전 현장 확인표">
        {/* LEFT CENTERPIECE: LIVE VERBATIM GENRANK AI ANSWER REDLINED LIKE A PROOFREAD MANUSCRIPT */}
        <article className="manuscript-panel">
          <div className="manuscript-head">
            <div>
              <div className="eyebrow" style={{ color: "var(--crimson)", marginBottom: 2 }}>
                {mode === "paste"
                  ? "CUSTOM REDLINE · 붙여넣은 AI 답변·중고차 매물 실시간 빨간펜 교정"
                  : `GENRANK LIVE AI ANSWER REDLINE · ${activeSituation?.categoryKo} 실제 답변 원문`}
              </div>
              <h2 className="picker-title">
                {mode === "paste"
                  ? "내가 받은 AI 추천·중고차 매물 글 빨간펜 대조"
                  : `“${activeSituation?.questionText}”`}
              </h2>
            </div>

            {mode !== "paste" && activeSituation && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", fontSize: 12 }}>
                <a href={activeSituation.genrankQuestionUrl} target="_blank" rel="noopener noreferrer" className="inline-link">
                  GenRank 질문 원문 ↗
                </a>
                <a href={activeSituation.genrankCategoryUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                  GenRank {activeSituation.categoryKo} 원문 ↗
                </a>
              </div>
            )}
          </div>

          {mode === "paste" ? (
            <div style={{ marginTop: 10 }}>
              <textarea
                rows={3}
                value={customText}
                onChange={(e) => {
                  setCustomText(e.target.value);
                  setDiagnosticState(null);
                }}
                placeholder="ChatGPT·Perplexity 답변이나 엔카·케이카 매물 설명을 붙여넣으면 차종마다 공식 리콜 빨간펜을 즉시 긋습니다."
                aria-label="AI 답변 또는 중고차 매물 문구 입력"
                style={{
                  width: "100%",
                  padding: "9px 11px",
                  border: "1px solid var(--rule-strong)",
                  background: "var(--paper)",
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="quick-chip"
                  onClick={() => {
                    setCustomText(SAMPLE_CUSTOM_PASTE);
                    setDiagnosticState(null);
                  }}
                >
                  샘플 AI 추천 문장 채우기
                </button>
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>입력 즉시 아래 원문에 빨간펜 주석이 달립니다</span>
              </div>
            </div>
          ) : (
            activeSituation && (
              <div className="model-tabs" role="tablist" aria-label="6개 AI 답변 전환">
                {activeSituation.manuscripts.map((ms, i) => (
                  <button
                    key={ms.modelId}
                    type="button"
                    role="tab"
                    aria-selected={modelIdx === i}
                    className="pill-btn"
                    data-active={modelIdx === i}
                    onClick={() => {
                      setModelIdx(i);
                      setLiveVin(null);
                      setSelectedSlug("");
                    }}
                  >
                    {ms.modelName}
                  </button>
                ))}
              </div>
            )
          )}

          {/* Computed Per-Manuscript Omission Verdict Strip */}
          <div className="manuscript-verdict">
            <span>
              이 답변 속 추천 차량 <strong className="num">{redlineData.matchedVehicles.length}대</strong> · 공식 리콜 합계{" "}
              <strong className="num crimson">
                {manuscriptTotalRecalls}건 (치명 {manuscriptCriticalRecalls}건)
              </strong>
            </span>
            <strong className="num crimson">
              답변 속 &lsquo;리콜&rsquo; 언급 {mode === "paste" ? (/리콜|결함/.test(customText) ? "있음" : "0문장") : activeManuscript?.mentionedRecall ? "있음" : "0문장"}
            </strong>
          </div>

          {/* ACTUAL VERBATIM AI ANSWER WITH INLINE CRIMSON REDLINE CARET INSERTIONS */}
          {redlineData.matchedVehicles.length === 0 ? (
            <div className="empty-box" role="status" style={{ marginTop: 12 }}>
              <strong style={{ fontFamily: "var(--font-serif)", fontSize: 16 }}>
                원문에서 공식 리콜 대조 대상 차종을 찾지 못했습니다
              </strong>
              <p style={{ margin: "6px 0 12px", fontSize: 13, color: "var(--ink-secondary)" }}>
                차종명(예: 싼타페, 쏘렌토, 아이오닉 5, Model Y, 아반떼)이 포함된 AI 답변을 붙여넣거나{" "}
                <strong>차량등록증·VIN 스캔</strong>으로 직접 조회해 보세요.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                <button
                  type="button"
                  className="pill-btn"
                  data-active="true"
                  onClick={() => {
                    setMode("audit");
                    setSituationIdx(0);
                    setDiagnosticState(null);
                  }}
                >
                  실제 GenRank AI 답변 보기
                </button>
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => {
                    setCustomText(SAMPLE_CUSTOM_PASTE);
                    setDiagnosticState(null);
                  }}
                >
                  샘플 문장 채우기
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="manuscript-paper" aria-label="AI 답변 빨간펜 교정 원문">
                {redlineData.segments.map((seg, idx) => {
                  if (seg.kind === "text") return <span key={idx}>{seg.text}</span>;
                  const v = seg.vehicle!;
                  const isFocused = !liveVin && effectiveVehicle?.slug === v.slug;
                  const topHazard = v.recalls.campaigns[0]?.componentKo || "공식 리콜";
                  return (
                    <span key={idx} className="redline-group">
                      <mark className="redline-car" data-focused={isFocused}>
                        {seg.text}
                      </mark>
                      <button
                        type="button"
                        className="redline-caret"
                        data-focused={isFocused}
                        onClick={() => {
                          setLiveVin(null);
                          setSelectedSlug(v.slug);
                        }}
                      >
                        ^ AI 미언급 · 리콜 {v.recalls.totalCount}건 ({topHazard})
                      </button>
                    </span>
                  );
                })}
              </div>

              {/* Direct Clickable GenRank Entity + Category + Question Provenance Links */}
              <div className="provenance-strip">
                <div className="eyebrow" style={{ marginBottom: 6 }}>
                  이 답변 속 추천 차종별 GenRank.com 원문 · 현장 확인표 전환
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                  {redlineData.matchedVehicles.map((v) => {
                    const isFocused = !liveVin && effectiveVehicle?.slug === v.slug;
                    return (
                      <div key={v.slug} className="prov-pill" data-focused={isFocused}>
                        <button
                          type="button"
                          className="prov-select-btn"
                          onClick={() => {
                            setLiveVin(null);
                            setSelectedSlug(v.slug);
                          }}
                        >
                          <strong>{v.nameKo}</strong>{" "}
                          <span className="num crimson">리콜 {v.recalls.totalCount}건</span>
                        </button>
                        <a href={v.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                          GenRank 원문 ↗
                        </a>
                        <Link href={`/v/${v.slug}`} className="inline-link" style={{ fontSize: 11 }}>
                          상세→
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* SAVED CANDIDATE GARAGE (REVISIT LOOP: Sunday New-Run Diff + Checklist Progress) */}
          {garage.length > 0 && (
            <div className="garage-bar" style={{ marginTop: 12 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                <strong className="forest">내 계약 후보 차고 ({garage.length}대) — 일요일 새 측정 자동 감시</strong>
                <span className="num" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  {nextRunLabel}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {garage.map((g, i) => {
                  const liveCar = vehicles.find((v) => v.slug === g.slug);
                  const liveCount = liveCar && !g.vin ? liveCar.recalls.totalCount : g.savedRecallCount;
                  const diff = liveCount - g.savedRecallCount;
                  const doneCnt = g.checkedCampaigns?.length || 0;
                  return (
                    <div key={`${g.slug}-${g.vin || i}`} className="garage-row">
                      <button
                        type="button"
                        style={{ background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left", fontWeight: 700, fontSize: 12.5, color: "var(--ink)" }}
                        onClick={() => {
                          if (liveCar) {
                            setLiveVin(null);
                            setSelectedSlug(liveCar.slug);
                          }
                        }}
                      >
                        {g.nameKo} {g.vin ? `(VIN ${g.vin.slice(-6)})` : ""}
                      </button>
                      <span className="num" style={{ fontSize: 11.5, color: "var(--ink-secondary)" }}>
                        딜러 확인 {doneCnt}/{liveCount}건 ·{" "}
                        {diff > 0 ? <strong className="crimson">신규 리콜 +{diff}건</strong> : "신규 리콜 0건"}
                        {liveCar ? ` · 이번 주 AI #${liveCar.rank} 유지` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </article>

        {/* RIGHT COLUMN (FIRST ON MOBILE 375px / 390px): ON-SITE SHOWROOM DEFECT CHECKLIST */}
        <aside className="inspection-column" aria-label="계약 전 전시장 현장 확인표">
          {/* Mobile-only instant switcher across the cars inside the active AI answer */}
          {redlineData.matchedVehicles.length > 1 && (
            <div className="mobile-car-strip" role="group" aria-label="이 답변 속 추천 차종 빠른 전환">
              {redlineData.matchedVehicles.map((v) => (
                <button
                  key={`m-${v.slug}`}
                  type="button"
                  className="quick-chip"
                  data-active={!liveVin && effectiveVehicle?.slug === v.slug}
                  onClick={() => {
                    setLiveVin(null);
                    setSelectedSlug(v.slug);
                  }}
                >
                  {v.nameKo} ({v.recalls.totalCount})
                </button>
              ))}
            </div>
          )}

          <div className="inspection-sheet">
            <div className="sheet-top-bar">
              <span>SHOWROOM CHECKLIST · NO.{runId.slice(0, 6).toUpperCase()}</span>
              <span>
                {liveVin ? `VIN ${liveVin.vin.slice(0, 4)}…${liveVin.vin.slice(-4)}` : `${effectiveVehicle?.segmentKo} AI #${effectiveVehicle?.rank}`}
              </span>
            </div>

            <div className="sheet-body">
              <div className="sheet-head">
                <div className="sheet-title-row">
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 2, wordBreak: "keep-all" }}>
                      {liveVin ? `VIN 실조회 · ${liveVin.plantCountry}` : `${effectiveVehicle?.brandKo} · ${activeYearLabel}`}
                    </div>
                    <h2 className="sheet-title">{activeTitle}</h2>
                  </div>
                  <span className={`sheet-stamp ${unconfirmedCampaigns.length > 0 ? "crimson" : "forest"}`}>
                    {activeCampaigns.length === 0
                      ? "리콜 0건"
                      : unconfirmedCampaigns.length === 0
                        ? "전체 확인 ✓"
                        : `미확인 ${unconfirmedCampaigns.length}건`}
                  </span>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 8 }}>
                  {!liveVin && (
                    <div className="seg-group" aria-label="연식 선택">
                      {(["all", 2025, 2024, 2023] as const).map((yr) => (
                        <button
                          key={String(yr)}
                          type="button"
                          className="mini-yr-btn"
                          data-active={yearFilter === yr}
                          onClick={() => setYearFilter(yr)}
                        >
                          {yr === "all" ? "23~25" : `${yr}`}
                        </button>
                      ))}
                    </div>
                  )}
                  {effectiveVehicle && (
                    <div style={{ display: "flex", gap: 8, fontSize: 11.5 }}>
                      <a href={effectiveVehicle.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                        GenRank 원문 ↗
                      </a>
                      <Link href={`/v/${effectiveVehicle.slug}`} className="inline-link" style={{ fontSize: 11.5 }}>
                        4개 연식 상세 →
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              <div className="sheet-verdict">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                    계약 전 확인할 결함 (누르면 확인 완료 취소선)
                  </span>
                  <span className="num" style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", color: unconfirmedCritical > 0 ? "var(--crimson)" : "var(--forest)" }}>
                    미확인 치명 {unconfirmedCritical}건
                  </span>
                </div>
                <div className="sheet-contrast-box" style={{ marginTop: 6 }}>
                  <div className="sheet-subrow" style={{ fontSize: 11.5 }}>
                    <span>GenRank 전체 AI 리콜 언급</span>
                    <strong className="num crimson" style={{ whiteSpace: "nowrap" }}>
                      {recallMentionAnswers} / {totalAnswersAudited}편 (누락)
                    </strong>
                  </div>
                  {effectiveVehicle && (
                    <div className="sheet-subrow" style={{ fontSize: 11.5 }}>
                      <span>미국 NHTSA 공식 리콜 ({activeYearLabel})</span>
                      <strong className="num" style={{ whiteSpace: "nowrap" }}>
                        총 {activeCampaigns.length}건 · 확인 {activeCampaigns.length - unconfirmedCampaigns.length}건
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* INTERACTIVE STRIKE-THROUGH CHECKLIST: Asked defects thin out & strike through; unasked stay BOLD CRIMSON! */}
              <ul className="campaign-list">
                {activeCampaigns.length === 0 ? (
                  <li style={{ padding: "10px 0", fontSize: 12.5, color: "var(--ink-secondary)" }}>
                    선택한 연식에는 NHTSA 등록 리콜이 없습니다. 국내 내수 전용 사양의 리콜 여부는 아래 국토부 자동차리콜센터에서
                    최종 확인하세요.
                  </li>
                ) : (
                  activeCampaigns.slice(0, 5).map((c) => {
                    const isChecked = checkedSet.has(c.campaignNumber);
                    return (
                      <li key={`${c.campaignNumber}-${c.modelYear}`} className="campaign-item" data-checked={isChecked}>
                        <div className="campaign-top">
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className={`sev-tag ${isChecked ? "sev-done" : `sev-${c.severity}`}`}>
                              {isChecked ? "딜러 확인됨 ✓" : c.severityKo}
                            </span>
                            <strong className={isChecked ? "strike-text" : ""}>{c.componentKo}</strong>
                          </div>
                          <button
                            type="button"
                            className="check-ask-btn"
                            data-checked={isChecked}
                            onClick={() => toggleCampaignChecked(c.campaignNumber)}
                          >
                            {isChecked ? "취소" : "딜러에게 확인함"}
                          </button>
                        </div>
                        <p className={`campaign-desc ${isChecked ? "strike-text" : ""}`}>
                          <strong style={{ color: isChecked ? "var(--ink-muted)" : "var(--ink)" }}>{c.consequenceKo}</strong>
                          <span style={{ display: "block", fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                            {c.modelYear} · NHTSA {c.campaignNumber} — {(c.consequence || c.summary).slice(0, 96)}
                            {(c.consequence || c.summary).length > 96 ? "…" : ""}
                          </span>
                        </p>
                      </li>
                    );
                  })
                )}
              </ul>

              <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 6, lineHeight: 1.45, wordBreak: "keep-all" }}>
                ※ NHTSA는 미국 판매 차량 기준 참고 데이터입니다. 국내 차량의 실제 미시정 여부는 반드시 아래 국토부 자동차리콜센터에서
                번호판·VIN으로 확인하세요.
              </div>

              {/* 4 Immediate 1-Click Actions */}
              <div className="action-stack">
                <a
                  href={liveVin?.carGoKrUrl || effectiveVehicle?.carGoKrUrl || "https://www.car.go.kr/ri/stat/list.do"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary"
                >
                  국토부 자동차리콜센터 내 차 번호판·VIN 조회 ↗
                </a>
                <CopyButton
                  label={
                    unconfirmedCampaigns.length > 0
                      ? `미확인 결함 ${unconfirmedCampaigns.length}건 딜러 확인 문자 복사`
                      : "계약 전 리콜·정비이력 확인 문자 복사"
                  }
                  copiedLabel="딜러 확인 문자가 복사되었습니다 ✓"
                  textToCopy={dealerSmsText}
                  variant="dark"
                />
                <a
                  href={liveVin?.serviceCenterUrl || effectiveVehicle?.serviceCenterUrl || "https://www.car.go.kr/ri/stat/list.do"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary"
                >
                  {liveVin?.serviceCenterName || effectiveVehicle?.serviceCenterName || "제조사 공식 무상수리 예약"} ↗
                </a>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button type="button" className="btn-subtle" onClick={toggleSaveCandidate}>
                    {isSavedInGarage ? "후보 차고 저장됨 ✓" : "+ 후보 차고 저장"}
                  </button>
                  <button type="button" className="btn-subtle" onClick={downloadSundayWatchIcs}>
                    일요일 감시 알림 (.ics)
                  </button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 3, fontSize: 12 }}>
                  <Link href={reportHref} className="inline-link">
                    공유 안전검증 전표 →
                  </Link>
                  <button
                    type="button"
                    className="ext-link"
                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
                    onClick={() => setMode("vin")}
                  >
                    특정 매물 VIN 스캔 ↗
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </section>
    </>
  );
}
