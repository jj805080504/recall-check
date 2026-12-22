"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RecallCampaign } from "@/lib/nhtsa";
import { parseVehicleOcrText, SAMPLE_VEHICLE_CARD } from "@/lib/vinParser";

export interface LiveVinLookupPayload {
  vin: string;
  make: string;
  model: string;
  modelYear: number;
  plantCountry: string;
  bodyClass: string;
  fuelType: string;
  recalls: RecallCampaign[];
  matchedSlug: string | null;
  matchedNameKo: string | null;
  serviceCenterName: string;
  serviceCenterUrl: string;
  carGoKrUrl: string;
  source: "sample-ocr" | "ocr" | "manual-vin";
  elapsedMs: number;
  ocrText?: string;
}

interface VinOcrScannerProps {
  onVinDecoded: (payload: LiveVinLookupPayload) => void;
  onVehicleMatchedWithoutVin: (slug: string, year: number | null, sourceLabel: string) => void;
  onClearVin: () => void;
  activeVinSummary: { vin: string; label: string; recallCount: number; elapsedMs: number } | null;
}

/** Render a crisp, ultra-high-contrast Vehicle Registration Card onto canvas for 100% reliable local OCR */
function renderSampleCardDataUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 760;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#15171a";
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

  ctx.fillStyle = "#15171a";
  ctx.fillRect(12, 12, canvas.width - 24, 56);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px Arial, Helvetica, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(SAMPLE_VEHICLE_CARD.header, 32, 48);

  ctx.fillStyle = "#000000";
  ctx.font = "600 21px Arial, Helvetica, sans-serif";
  ctx.fillText(SAMPLE_VEHICLE_CARD.subHeader, 36, 114);

  ctx.font = "700 28px Arial, Helvetica, sans-serif";
  ctx.fillText(SAMPLE_VEHICLE_CARD.modelLine, 36, 174);

  // Pure black-on-white clean sans-serif VIN line for 100% exact 17-char Tesseract OCR
  ctx.font = "700 34px Arial, Helvetica, sans-serif";
  ctx.fillText(SAMPLE_VEHICLE_CARD.vinLine, 36, 246);

  ctx.font = "600 20px Arial, Helvetica, sans-serif";
  ctx.fillStyle = "#222222";
  ctx.fillText(SAMPLE_VEHICLE_CARD.fuelLine, 36, 316);
  ctx.fillText(SAMPLE_VEHICLE_CARD.plateLine, 36, 358);

  return canvas.toDataURL("image/png");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error("TIMEOUT")), ms);
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      }
    );
  });
}

export function VinOcrScanner({
  onVinDecoded,
  onVehicleMatchedWithoutVin,
  onClearVin,
  activeVinSummary,
}: VinOcrScannerProps) {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [progress, setProgress] = useState(0);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [rawOcr, setRawOcr] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [vinDrawerOpen, setVinDrawerOpen] = useState(false);
  const [vinInput, setVinInput] = useState("");

  const lookupVinViaApi = useCallback(
    async (vin: string, source: "sample-ocr" | "ocr" | "manual-vin", startedAt: number, ocrText?: string) => {
      setStatusMsg(`공식 NHTSA vPIC 차대번호(${vin}) 디코딩 · 리콜 조회 중...`);
      setProgress(92);
      const res = await fetch(`/api/vin?vin=${encodeURIComponent(vin)}`);
      const data = (await res.json()) as Partial<LiveVinLookupPayload> & { valid?: boolean; errorText?: string };
      if (!res.ok || !data.valid) {
        setErrorMsg(data.errorText || "차대번호(VIN) 공식 조회에 실패했습니다. 17자리를 다시 확인해 주세요.");
        return;
      }
      const elapsedMs = Math.round(performance.now() - startedAt);
      setProgress(100);
      setErrorMsg(null);
      setVinDrawerOpen(false);
      onVinDecoded({
        vin: data.vin || vin,
        make: data.make || "",
        model: data.model || "",
        modelYear: data.modelYear || 2024,
        plantCountry: data.plantCountry || "",
        bodyClass: data.bodyClass || "",
        fuelType: data.fuelType || "",
        recalls: data.recalls || [],
        matchedSlug: data.matchedSlug ?? null,
        matchedNameKo: data.matchedNameKo ?? null,
        serviceCenterName: data.serviceCenterName || "공식 서비스센터 리콜 조회",
        serviceCenterUrl: data.serviceCenterUrl || "https://www.car.go.kr/ri/stat/list.do",
        carGoKrUrl: data.carGoKrUrl || "https://www.car.go.kr/ri/stat/list.do",
        source,
        elapsedMs,
        ocrText,
      });
    },
    [onVinDecoded]
  );

  const runOcr = useCallback(
    async (imageSource: string | File, mode: "ocr" | "sample-ocr") => {
      setBusy(true);
      setErrorMsg(null);
      setShowRaw(false);
      setProgress(10);
      setStatusMsg(mode === "sample-ocr" ? "샘플 차량등록증 로컬 OCR 실행 중" : "브라우저 로컬 OCR(tesseract.js) 준비 중");

      if (typeof imageSource === "string") {
        setThumbUrl(imageSource);
      } else {
        setThumbUrl(URL.createObjectURL(imageSource));
      }

      const startedAt = performance.now();
      let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | null = null;
      try {
        const { createWorker } = await import("tesseract.js");
        const lang = mode === "sample-ocr" ? "eng" : "kor+eng";
        worker = await withTimeout(
          createWorker(lang, 1, {
            logger: (m) => {
              if (typeof m.progress === "number") {
                const pct = Math.max(12, Math.min(86, Math.round(m.progress * 85)));
                setProgress(pct);
                if (m.status === "recognizing text") setStatusMsg(`차대번호(VIN)·차종 글자 읽는 중 (${pct}%)`);
              }
            },
          }),
          24000
        );
        const rec = await withTimeout(worker.recognize(imageSource), 24000);
        const text = (rec.data.text || "").trim();
        setRawOcr(text);
        const parsed = parseVehicleOcrText(text);

        if (parsed.vin) {
          await lookupVinViaApi(parsed.vin, mode, startedAt, text);
        } else if (parsed.matchedVehicle) {
          setProgress(100);
          onVehicleMatchedWithoutVin(parsed.matchedVehicle.slug, parsed.detectedYear, "사진 OCR 차종 인식");
        } else {
          setErrorMsg(
            "이미지에서 17자리 차대번호(VIN)나 차종명을 찾지 못했습니다. 앞유리 VIN 스티커를 가까이 찍거나 아래에서 17자리를 직접 입력해 보세요."
          );
        }
      } catch (err) {
        const isTimeout = err instanceof Error && err.message === "TIMEOUT";
        setErrorMsg(
          isTimeout
            ? "로컬 OCR 모델 응답이 지연되었습니다. '17자리 VIN 직접 입력' 또는 아래 차종 선택으로 즉시 조회할 수 있습니다."
            : "이미지 스캔 중 오류가 발생했습니다. 다른 사진을 올리거나 VIN 17자리를 직접 입력해 주세요."
        );
      } finally {
        if (worker) await worker.terminate().catch(() => {});
        setBusy(false);
      }
    },
    [lookupVinViaApi, onVehicleMatchedWithoutVin]
  );

  const handleSampleScan = useCallback(() => {
    const dataUrl = renderSampleCardDataUrl();
    if (dataUrl) void runOcr(dataUrl, "sample-ocr");
  }, [runOcr]);

  const handleFile = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        setErrorMsg("JPG·PNG 등 차량등록증·매물 캡처 이미지만 스캔할 수 있습니다.");
        return;
      }
      void runOcr(file, "ocr");
    },
    [runOcr]
  );

  const handleManualVinSubmit = async (explicitVin?: string) => {
    const target = (explicitVin ?? vinInput).trim().toUpperCase();
    if (!target) {
      setErrorMsg("17자리 차대번호(VIN)를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setThumbUrl(null);
    setRawOcr("");
    setErrorMsg(null);
    try {
      await lookupVinViaApi(target, "manual-vin", performance.now());
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of Array.from(items)) {
        if (it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) {
            e.preventDefault();
            void runOcr(f, "ocr");
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [runOcr]);

  return (
    <section
      className="scanner-panel"
      data-dragging={dragging}
      aria-label="차량등록증·차대번호 로컬 OCR 스캐너"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFile(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        aria-label="카메라로 차량등록증 또는 VIN 스티커 촬영"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        aria-label="중고차 매물 캡처 또는 차량등록증 사진 업로드"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div className="scanner-head-row">
        <div className="scanner-copy">
          <div className="scanner-kicker">
            <span>ON-DEVICE VIN &amp; REGISTRATION OCR</span>
            <span className="privacy-pill">브라우저 로컬 OCR · 사진 서버 전송 0B</span>
          </div>
          <div className="scanner-headline">
            <strong>차량등록증·앞유리 차대번호(VIN)·중고차 매물 캡처(Ctrl+V)</strong>를 스캔하면 공식 정부 리콜을 1초 만에 대조합니다
          </div>
        </div>

        <div className="scanner-btn-grid">
          <button type="button" className="scan-btn scan-btn-crimson" disabled={busy} onClick={handleSampleScan}>
            {busy ? "로컬 OCR · VIN 조회 중..." : "샘플 차량등록증 1초 스캔"}
          </button>
          <button type="button" className="scan-btn scan-btn-dark" disabled={busy} onClick={() => cameraRef.current?.click()}>
            카메라 찍기
          </button>
          <button type="button" className="scan-btn scan-btn-outline" disabled={busy} onClick={() => fileRef.current?.click()}>
            매물·사진 올리기
          </button>
          <button
            type="button"
            className="scan-btn scan-btn-dashed"
            disabled={busy}
            aria-expanded={vinDrawerOpen}
            onClick={() => setVinDrawerOpen((v) => !v)}
          >
            {vinDrawerOpen ? "VIN 입력 닫기 ▲" : "17자리 VIN 직접 입력 ▾"}
          </button>
        </div>
      </div>

      {vinDrawerOpen && (
        <div className="vin-drawer">
          <div className="vin-form-row">
            <input
              type="text"
              className="vin-input"
              maxLength={17}
              value={vinInput}
              onChange={(e) => setVinInput(e.target.value.toUpperCase())}
              placeholder="차대번호 17자리 입력 (예: KM8KRDAF8RU254321)"
              aria-label="17자리 차대번호 입력"
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleManualVinSubmit();
              }}
            />
            <button type="button" className="scan-btn scan-btn-crimson" disabled={busy} onClick={() => void handleManualVinSubmit()}>
              공식 VIN 디코딩 · 리콜 조회
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 7, fontSize: 11.5, color: "var(--ink-muted)" }}>
            <span>실제 VIN 빠른 테스트:</span>
            <button
              type="button"
              className="quick-chip"
              onClick={() => {
                setVinInput("KM8KRDAF8RU254321");
                void handleManualVinSubmit("KM8KRDAF8RU254321");
              }}
            >
              2024 아이오닉 5 (KM8KRDAF8RU254321)
            </button>
            <button
              type="button"
              className="quick-chip"
              onClick={() => {
                setVinInput("5NMS3DAJ5RH012345");
                void handleManualVinSubmit("5NMS3DAJ5RH012345");
              }}
            >
              2024 싼타페 (5NMS3DAJ5RH012345)
            </button>
          </div>
        </div>
      )}

      {(busy || activeVinSummary) && (
        <div className="scan-tray" role="status" aria-live="polite">
          {thumbUrl && (
            <div className="scan-thumb-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl} alt="스캔한 차량등록증 미리보기" className="scan-thumb-img" />
              {busy && <div className="scan-laser" aria-hidden="true" />}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            {busy ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <strong className="crimson">{statusMsg}</strong>
                  <span className="num">{progress}%</span>
                </div>
                <div className="scan-progress-track">
                  <div className="scan-progress-fill" style={{ width: `${progress}%` }} />
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 5 }}>
                  차량등록증 이미지는 서버로 전송되지 않으며, 추출된 17자리 차대번호만 공식 NHTSA vPIC API로 조회합니다.
                </div>
              </>
            ) : (
              activeVinSummary && (
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8, fontSize: 12.5 }}>
                    <div>
                      <strong className="forest">로컬 OCR · 공식 VIN 검증 완료</strong>{" "}
                      <span className="num" style={{ color: "var(--ink-secondary)" }}>
                        · {activeVinSummary.label} · VIN {activeVinSummary.vin} · 공식 리콜{" "}
                        <strong className="crimson">{activeVinSummary.recallCount}건</strong> (
                        {(activeVinSummary.elapsedMs / 1000).toFixed(2)}s)
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      {rawOcr && (
                        <button
                          type="button"
                          className="inline-link"
                          style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 11.5 }}
                          onClick={() => setShowRaw((v) => !v)}
                        >
                          {showRaw ? "OCR 원문 닫기" : "OCR 원문 보기"}
                        </button>
                      )}
                      <button
                        type="button"
                        style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 11.5, color: "var(--ink-muted)", textDecoration: "underline" }}
                        onClick={() => {
                          setThumbUrl(null);
                          setRawOcr("");
                          onClearVin();
                        }}
                      >
                        VIN 해제
                      </button>
                    </div>
                  </div>
                  {showRaw && rawOcr && (
                    <pre
                      style={{
                        margin: "7px 0 0",
                        padding: "7px 9px",
                        background: "var(--paper)",
                        border: "1px solid var(--rule)",
                        fontFamily: "var(--font-mono)",
                        fontSize: 11,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {rawOcr}
                    </pre>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {errorMsg && !busy && (
        <div className="scan-error-bar" role="alert">
          <span>{errorMsg}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="button" className="quick-chip" onClick={() => setVinDrawerOpen(true)}>
              17자리 VIN 직접 입력
            </button>
            <button type="button" className="quick-chip" onClick={handleSampleScan}>
              샘플 등록증 스캔
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
