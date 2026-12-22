"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AuditedVehicleRow } from "@/lib/service";
import type { RecallCampaign } from "@/lib/nhtsa";
import { VinOcrScanner, type LiveVinLookupPayload } from "./VinOcrScanner";
import { CopyButton } from "./CopyButton";
import { ApiErrorBanner, SlowResponseBanner } from "./StatusBanners";

const GARAGE_KEY = "recall_check_garage_v1";

interface SavedGarageEntry {
  slug: string;
  nameKo: string;
  year: number | "all";
  vin?: string;
  savedRecallCount: number;
  savedWeek: string;
}

export function InspectionStudio({
  vehicles,
  weekLabel,
  nextRunLabel,
  runId,
  totalAnswersAudited,
  recallMentionAnswers,
}: {
  vehicles: AuditedVehicleRow[];
  weekLabel: string;
  nextRunLabel: string;
  runId: string;
  totalAnswersAudited: number;
  recallMentionAnswers: number;
}) {
  const defaultVehicle =
    vehicles.find((v) => v.slug === "hyundai-santa-fe") ||
    vehicles.find((v) => v.slug === "hyundai-ioniq-5") ||
    vehicles[0];

  const [segmentFilter, setSegmentFilter] = useState<"all" | "suv" | "ev" | "sedan">("all");
  const [yearFilter, setYearFilter] = useState<"all" | 2025 | 2024 | 2023>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string>(defaultVehicle?.slug || "");
  const [liveVin, setLiveVin] = useState<LiveVinLookupPayload | null>(null);
  const [garage, setGarage] = useState<SavedGarageEntry[]>([]);
  const [diagnosticState, setDiagnosticState] = useState<string | null>(null);

  useEffect(() => {
    try {
      const st = new URLSearchParams(window.location.search).get("state");
      if (st) {
        setDiagnosticState(st);
        if (st === "empty") setSearchQuery("존재하지않는차종XYZ");
      }
      const raw = localStorage.getItem(GARAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedGarageEntry[];
        if (Array.isArray(parsed)) setGarage(parsed.slice(0, 6));
      }
    } catch {
      // ignore storage error
    }
  }, []);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (segmentFilter !== "all" && v.segment !== segmentFilter) return false;
      if (!q) return true;
      return (
        v.nameKo.toLowerCase().includes(q) ||
        v.brandKo.toLowerCase().includes(q) ||
        v.nhtsaModel.toLowerCase().includes(q) ||
        v.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [vehicles, segmentFilter, searchQuery]);

  const activeVehicle = useMemo(
    () => vehicles.find((v) => v.slug === selectedSlug) || vehicles[0],
    [vehicles, selectedSlug]
  );

  // Active inspection campaigns (either LIVE decoded VIN recalls or selected AI vehicle's recalls filtered by year)
  const activeCampaigns: RecallCampaign[] = useMemo(() => {
    if (liveVin) return liveVin.recalls;
    if (!activeVehicle) return [];
    const list = activeVehicle.recalls.campaigns;
    return yearFilter === "all"
      ? list
      : list.filter((c) => (c.affectedYears ? c.affectedYears.includes(yearFilter) : c.modelYear === yearFilter));
  }, [liveVin, activeVehicle, yearFilter]);

  const criticalCount = activeCampaigns.filter((c) => c.severity === "critical").length;
  const activeTitle = liveVin
    ? `${liveVin.modelYear} ${liveVin.matchedNameKo || `${liveVin.make} ${liveVin.model}`}`
    : activeVehicle?.nameKo || "";
  const activeYearLabel = liveVin
    ? `${liveVin.modelYear}년식 · VIN`
    : yearFilter === "all"
      ? "23~25년식"
      : `${yearFilter}년식`;

  const dealerSmsText = useMemo(() => {
    const topParts = activeCampaigns
      .slice(0, 3)
      .map((c) => `${c.componentKo}(${c.campaignNumber})`)
      .join(", ");
    const vinPart = liveVin ? ` [차대번호 ${liveVin.vin}]` : "";
    if (activeCampaigns.length === 0) {
      return `안녕하세요. 문의드린 ${activeTitle}(${activeYearLabel})${vinPart} 차량 계약 전 확인 부탁드립니다. 국토교통부 자동차리콜센터 기준 국내 미시정 리콜 및 무상수리 이행 여부와 최근 정비이력서 확인 가능하실까요?`;
    }
    return `안녕하세요. 문의드린 ${activeTitle}(${activeYearLabel})${vinPart} 차량 계약 전 확인 부탁드립니다. 공식 리콜 이력 ${activeCampaigns.length}건(${topParts})이 확인되는데, 해당 차량의 리콜 시정조치 완료 여부와 국토부 자동차리콜센터 조회·정비이력서를 확인하고 싶습니다.`;
  }, [activeTitle, activeYearLabel, liveVin, activeCampaigns]);

  const reportHref = liveVin
    ? `/report?vin=${encodeURIComponent(liveVin.vin)}&car=${encodeURIComponent(liveVin.matchedSlug || activeVehicle?.slug || "")}&year=${liveVin.modelYear}`
    : `/report?car=${encodeURIComponent(activeVehicle?.slug || "")}&year=${yearFilter === "all" ? 2024 : yearFilter}`;

  const ogPngUrl = `/api/og?${new URLSearchParams({
    kicker: liveVin ? `VIN ${liveVin.vin}` : `AI #${activeVehicle?.rank ?? 1} · ${weekLabel}`,
    title: `${activeTitle} 안전검증 전표`,
    sub: `AI 자동차 답변 ${totalAnswersAudited}편 중 리콜 언급 ${recallMentionAnswers}편 · 공식 리콜 ${activeCampaigns.length}건(치명 ${criticalCount}건)`,
    badge: activeCampaigns.length > 0 ? `공식 리콜 ${activeCampaigns.length}건` : "리콜 0건",
    tone: criticalCount > 0 ? "crimson" : "forest",
  }).toString()}`;

  const isSavedInGarage = garage.some((g) => (liveVin ? g.vin === liveVin.vin : g.slug === activeVehicle?.slug && !g.vin));

  function toggleGarageSave() {
    if (!activeVehicle && !liveVin) return;
    const entry: SavedGarageEntry = liveVin
      ? {
          slug: liveVin.matchedSlug || activeVehicle?.slug || "vin-custom",
          nameKo: activeTitle,
          year: liveVin.modelYear,
          vin: liveVin.vin,
          savedRecallCount: activeCampaigns.length,
          savedWeek: weekLabel,
        }
      : {
          slug: activeVehicle.slug,
          nameKo: activeVehicle.nameKo,
          year: yearFilter,
          savedRecallCount: activeCampaigns.length,
          savedWeek: weekLabel,
        };

    setGarage((prev) => {
      const exists = prev.some((x) => (entry.vin ? x.vin === entry.vin : x.slug === entry.slug && !x.vin));
      const next = exists
        ? prev.filter((x) => !(entry.vin ? x.vin === entry.vin : x.slug === entry.slug && !x.vin))
        : [entry, ...prev].slice(0, 6);
      try {
        localStorage.setItem(GARAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function downloadRecallCheckIcs() {
    const now = new Date();
    const target = new Date(now.getTime() + 7 * 86400_000);
    const ymd = `${target.getFullYear()}${String(target.getMonth() + 1).padStart(2, "0")}${String(target.getDate()).padStart(2, "0")}`;
    const shareFull = `https://recall-check-kappa.vercel.app${reportHref}`;
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//RECALLCHECK//Vehicle Safety Check//KO",
      "BEGIN:VEVENT",
      `DTSTART;TZID=Asia/Seoul:${ymd}T090000`,
      `DTEND;TZID=Asia/Seoul:${ymd}T091500`,
      `SUMMARY:[리콜된 추천] ${activeTitle} 신규 리콜·AI 추천 주간 점검`,
      `DESCRIPTION:국토부 자동차리콜센터 및 NHTSA 신규 리콜 여부 확인: ${shareFull}`,
      `URL:${shareFull}`,
      "RRULE:FREQ=MONTHLY;COUNT=12",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recall-check-${activeVehicle?.slug || "vehicle"}-${ymd}.ics`;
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
          message={`외부 리콜 서버(NHTSA) 또는 GenRank API 응답이 지연되고 있습니다. 주간 캐시 최신본(${weekLabel})을 우선 표시합니다.`}
          showBackLink
        />
      )}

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

      <section className="studio-grid" id="inspection-studio" aria-label="차량 안전검증 리콜 대조표">
        {/* LEFT COLUMN: 18 AI-Recommended Vehicles Picker */}
        <div className="picker-panel">
          <div className="picker-head">
            <h2 className="picker-title">1. AI 추천 상위 차종 선택 ({filteredVehicles.length}종)</h2>
            <span className="num" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              누르면 오른쪽 안전검증 전표가 즉시 갱신됩니다
            </span>
          </div>

          <div className="control-strip">
            <div className="seg-group" role="tablist" aria-label="차급 필터">
              {(
                [
                  ["all", "전체 18종"],
                  ["suv", "SUV"],
                  ["ev", "전기차"],
                  ["sedan", "승용차"],
                ] as const
              ).map(([seg, label]) => (
                <button
                  key={seg}
                  type="button"
                  role="tab"
                  aria-selected={segmentFilter === seg}
                  className="pill-btn"
                  data-active={segmentFilter === seg}
                  onClick={() => setSegmentFilter(seg)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="seg-group" aria-label="조회 연식">
              <span className="control-label">연식</span>
              {(["all", 2025, 2024, 2023] as const).map((yr) => (
                <button
                  key={String(yr)}
                  type="button"
                  className="pill-btn"
                  data-active={yearFilter === yr && !liveVin}
                  onClick={() => {
                    setLiveVin(null);
                    setYearFilter(yr);
                  }}
                >
                  {yr === "all" ? "23~25년" : `${yr}년`}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="차종명 검색 (예: 싼타페, 아이오닉 5, 쏘렌토, Model Y, 아반떼)"
              aria-label="차종명 검색"
              style={{
                flex: 1,
                minHeight: 38,
                padding: "6px 11px",
                border: "1px solid var(--rule)",
                background: "var(--paper)",
                fontSize: 13,
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="pill-btn"
                onClick={() => {
                  setSearchQuery("");
                  setSegmentFilter("all");
                  setDiagnosticState(null);
                }}
              >
                초기화
              </button>
            )}
          </div>

          {filteredVehicles.length === 0 ? (
            <div className="empty-box" role="status" style={{ marginTop: 12 }}>
              <strong style={{ fontFamily: "var(--font-serif)", fontSize: 16 }}>
                검색 조건에 맞는 AI 추천 차종이 없습니다
              </strong>
              <p style={{ margin: "6px 0 12px", fontSize: 13, color: "var(--ink-secondary)" }}>
                &ldquo;{searchQuery}&rdquo;에 해당하는 모델이 목록에 없습니다. 위 <strong>17자리 VIN 직접 입력</strong>으로
                국내외 모든 제조사 차량을 조회하거나 검색어를 초기화해 보세요.
              </p>
              <button
                type="button"
                className="pill-btn"
                data-active="true"
                onClick={() => {
                  setSearchQuery("");
                  setSegmentFilter("all");
                  setDiagnosticState(null);
                }}
              >
                전체 18개 차종 다시 보기
              </button>
            </div>
          ) : (
            <div className="car-grid">
              {filteredVehicles.map((v) => {
                const isSelected = !liveVin && v.slug === activeVehicle?.slug;
                const yrCount = yearFilter === "all" ? v.recalls.totalCount : v.recalls.byYear[yearFilter] ?? 0;
                return (
                  <button
                    key={v.slug}
                    type="button"
                    className="car-card"
                    data-selected={isSelected}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setLiveVin(null);
                      setSelectedSlug(v.slug);
                    }}
                  >
                    <div className="car-card-top">
                      <span className="car-name">{v.nameKo}</span>
                      <span className="car-rank">AI #{v.rank}</span>
                    </div>
                    <div className="car-meta">
                      <span>{v.segmentKo}</span>
                      <strong className={`num ${yrCount > 0 ? "crimson" : "forest"}`}>
                        리콜 {yrCount}건
                      </strong>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {garage.length > 0 && (
            <div className="garage-bar" style={{ marginTop: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <strong className="forest">내 차고 저장 목록 ({garage.length}대) — 매주 신규 리콜·순위 변동 추적</strong>
                <span className="num" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  {nextRunLabel}
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                {garage.map((g, i) => {
                  const liveCar = vehicles.find((v) => v.slug === g.slug);
                  const diff = liveCar && !g.vin ? liveCar.recalls.totalCount - g.savedRecallCount : 0;
                  return (
                    <button
                      key={`${g.slug}-${g.vin || i}`}
                      type="button"
                      className="quick-chip"
                      onClick={() => {
                        if (liveCar) {
                          setLiveVin(null);
                          setSelectedSlug(liveCar.slug);
                        }
                      }}
                    >
                      {g.nameKo} {g.vin ? `(${g.vin.slice(-6)})` : `· 리콜 ${liveCar?.recalls.totalCount ?? g.savedRecallCount}건`}
                      {diff > 0 ? ` (+${diff} 신규)` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (FIRST ON MOBILE 375px): Iconic Automotive Safety Inspection Sheet */}
        <aside className="inspection-column" aria-label="차량 안전검증 리콜 전표">
          {/* Mobile-only instant 1-tap car strip right above the Inspection Sheet */}
          <div className="mobile-car-strip" role="group" aria-label="모바일 빠른 차종 전환">
            {vehicles.slice(0, 6).map((v) => (
              <button
                key={`m-${v.slug}`}
                type="button"
                className="quick-chip"
                data-active={!liveVin && activeVehicle?.slug === v.slug}
                onClick={() => {
                  setLiveVin(null);
                  setSelectedSlug(v.slug);
                }}
              >
                {v.nameKo} ({v.recalls.totalCount})
              </button>
            ))}
          </div>

          <div className="inspection-sheet">
            <div className="sheet-top-bar">
              <span>INSPECTION · NO.{runId.slice(0, 6).toUpperCase()}</span>
              <span>{liveVin ? `VIN ${liveVin.vin.slice(0, 4)}…${liveVin.vin.slice(-4)}` : `${activeVehicle?.segmentKo} AI #${activeVehicle?.rank}`}</span>
            </div>

            <div className="sheet-body">
              <div className="sheet-head">
                <div className="sheet-title-row">
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 2, wordBreak: "keep-all" }}>
                      {liveVin ? `VIN 실조회 · ${liveVin.plantCountry}` : `${activeVehicle?.brandKo} · ${activeYearLabel}`}
                    </div>
                    <h2 className="sheet-title">{activeTitle}</h2>
                  </div>
                  <span className={`sheet-stamp ${activeCampaigns.length > 0 ? "crimson" : "forest"}`}>
                    {activeCampaigns.length > 0 ? `공식 리콜 ${activeCampaigns.length}건` : "리콜 0건"}
                  </span>
                </div>

                {activeVehicle && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", marginTop: 6, fontSize: 11.5 }}>
                    <a href={activeVehicle.genrankEntityUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                      GenRank 차종 원문 ↗
                    </a>
                    <a href={activeVehicle.genrankCategoryUrl} target="_blank" rel="noopener noreferrer" className="ext-link">
                      GenRank {activeVehicle.genrankCategoryKo} ↗
                    </a>
                    <Link href={`/v/${activeVehicle.slug}`} className="inline-link" style={{ fontSize: 11.5 }}>
                      4개 연식 상세 대조 →
                    </Link>
                  </div>
                )}
              </div>

              <div className="sheet-verdict">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, wordBreak: "keep-all" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-secondary)" }}>공식 리콜 ({activeYearLabel})</span>
                  <span className="num" style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", color: criticalCount > 0 ? "var(--crimson)" : "var(--forest)" }}>
                    치명 결함 {criticalCount}건
                  </span>
                </div>
                <div className={`sheet-big-num ${activeCampaigns.length > 0 ? "crimson" : "forest"}`}>
                  {activeCampaigns.length > 0
                    ? `리콜 ${activeCampaigns.length}건 확인`
                    : "선택 연식 리콜 없음"}
                </div>

                <div className="sheet-contrast-box">
                  <div className="sheet-subrow" style={{ fontSize: 11.5 }}>
                    <span>AI 답변 리콜 언급</span>
                    <strong className="num crimson" style={{ whiteSpace: "nowrap" }}>
                      {recallMentionAnswers} / {totalAnswersAudited}편 (누락)
                    </strong>
                  </div>
                  {activeVehicle && (
                    <div className="sheet-subrow" style={{ fontSize: 11.5 }}>
                      <span>GenRank 순위</span>
                      <strong className="num" style={{ whiteSpace: "nowrap" }}>
                        {activeVehicle.segmentKo} #{activeVehicle.rank} ({activeVehicle.genrankScore}점)
                      </strong>
                    </div>
                  )}
                  {liveVin && (
                    <div className="sheet-subrow" style={{ fontSize: 11.5 }}>
                      <span>디코딩 VIN</span>
                      <strong className="num" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                        {liveVin.vin}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Official Government Recall Campaigns */}
              <ul className="campaign-list">
                {activeCampaigns.length === 0 ? (
                  <li style={{ padding: "10px 0", fontSize: 12.5, color: "var(--ink-secondary)" }}>
                    선택하신 연식에는 등록된 NHTSA 리콜 캠페인이 없습니다. 국내 전용 트림의 무상수리·리콜 여부는 아래{" "}
                    <strong>국토부 자동차리콜센터</strong>에서 번호판으로 최종 확인하세요.
                  </li>
                ) : (
                  activeCampaigns.slice(0, 4).map((c) => (
                    <li key={`${c.campaignNumber}-${c.modelYear}`} className="campaign-item">
                      <div className="campaign-top">
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span className={`sev-tag sev-${c.severity}`}>{c.severityKo}</span>
                          <strong>{c.componentKo}</strong>
                        </div>
                        <span className="num" style={{ fontSize: 11, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
                          {c.modelYear} · {c.campaignNumber}
                        </span>
                      </div>
                      <p className="campaign-desc">
                        <strong style={{ color: "var(--ink)" }}>{c.consequenceKo}</strong>
                        <span style={{ display: "block", fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                          NHTSA 원문: {(c.consequence || c.summary).slice(0, 120)}
                          {(c.consequence || c.summary).length > 120 ? "…" : ""}
                        </span>
                      </p>
                    </li>
                  ))
                )}
                {activeCampaigns.length > 4 && activeVehicle && (
                  <li style={{ paddingTop: 8, textAlign: "center" }}>
                    <Link href={`/v/${activeVehicle.slug}`} className="inline-link" style={{ fontSize: 12.5 }}>
                      나머지 {activeCampaigns.length - 4}건 공식 캠페인·시정방법 전체 보기 →
                    </Link>
                  </li>
                )}
              </ul>

              {/* 4 Immediate Real-World Next Actions right inside the Inspection Sheet */}
              <div className="action-stack">
                <a
                  href={liveVin?.carGoKrUrl || activeVehicle?.carGoKrUrl || "https://www.car.go.kr/ri/stat/list.do"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary"
                >
                  국토부 자동차리콜센터 내 차 번호판·VIN 조회 ↗
                </a>
                <CopyButton
                  label="딜러·중고차 판매자에게 보낼 리콜 확인 문자 복사"
                  copiedLabel="확인 문자가 복사되었습니다 ✓"
                  textToCopy={dealerSmsText}
                  variant="dark"
                />
                <a
                  href={liveVin?.serviceCenterUrl || activeVehicle?.serviceCenterUrl || "https://www.car.go.kr/ri/stat/list.do"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary"
                >
                  {liveVin?.serviceCenterName || activeVehicle?.serviceCenterName || "제조사 공식 무상수리 예약"} ↗
                </a>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button type="button" className="btn-subtle" onClick={toggleGarageSave}>
                    {isSavedInGarage ? "내 차고 저장됨 ✓" : "+ 내 차고에 저장"}
                  </button>
                  <button type="button" className="btn-subtle" onClick={downloadRecallCheckIcs}>
                    월간 리콜 알림 (.ics)
                  </button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 4, fontSize: 12 }}>
                  <Link href={reportHref} className="inline-link">
                    공유 가능한 안전검증 리포트 열기 →
                  </Link>
                  <a href={ogPngUrl} download={`recall-check-${activeVehicle?.slug || "vin"}.png`} target="_blank" rel="noopener noreferrer" className="ext-link">
                    전표 PNG 저장 ↗
                  </a>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </section>
    </>
  );
}
