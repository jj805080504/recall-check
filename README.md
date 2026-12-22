# 리콜된 추천 — AI 답변 빨간펜 (RECALL CHECK)

> **AI가 추천한 차 답변 원문에 빠진 공식 리콜을 빨간펜으로 긋습니다.**  
> **누가 언제 여는가**: 신차 계약·중고차 결제 10분 전의 **2040 예비 차주**가 **실제 GenRank.com 6개 AI 답변 원문** 위에 공식 제작결함 리콜을 **인라인 빨간펜(`^ AI 미언급 · 리콜 N건`)**으로 교정하고, 전시장에서 **확인한 결함은 취소선 처리 → 남은 미확인 결함만 딜러 문자 복사·국토부 조회·무상수리 예약**까지 바로 실행합니다. (`https://recall-check-kappa.vercel.app`)  
> ※ AI 순위는 안전 보증이 아니며, NHTSA는 미국 판매 차량 참고 데이터로 국내 최종 확인은 국토부 자동차리콜센터(`car.go.kr`)로 연결합니다. 출처: [GenRank.com](https://www.genrank.com/ko-kr)

| 데스크톱 AI 답변 빨간펜 + 현장 확인표 (1440×900) | 모바일 1면 · 현장 확인표 (375×812) | 모바일 AI 원문 빨간펜 (390×844) | 동적 전표 OG (1200×630) |
| :---: | :---: | :---: | :---: |
| ![데스크톱](public/docs/home_desktop.png) | ![모바일 375](public/docs/home_mobile.png) | ![모바일 390](public/docs/mobile_sheet_375.png) | ![동적 OG](public/docs/og_sample.png) |

## 1. 로컬 실행 방법

Node.js 20+ · [GenRank.com API 키](https://www.genrank.com/api-key) (`grk_...`) 필요 (NHTSA 리콜·VIN API 무료·키 불필요):

```bash
git clone https://github.com/jj805080504/recall-check.git && cd recall-check
npm install && cp .env.example .env.local   # GENRANK_API_KEY=grk_... (서버 전용)
npm run dev                                  # http://localhost:3000 (배포: npm run build && npm run start)
```

## 2. GenRank API v2 6경로 · 실측 72편 감사 · 원문 링크 · 안정성

- **GenRank 원문 중심 구조 (`service.ts`, `RedlineStudio.tsx`)**: 순위표 없이 **실제 GenRank API 6개 AI 답변 원문(`responses[].response_text`) 자체**를 원고지에 인쇄하고, 차종마다 공식 리콜 빨간펜 주석을 삽입합니다.
- **실측 발견**: 승용차·SUV·전기차 12개 질문(AI 원문 **72편**) 전수 감사 결과 리콜 언급 **0편(100% 누락)** vs 추천 18종 중 18종 공식 리콜 **138건(치명 110건)**.
- **GenRank API v2 (`src/lib/genrank.ts`, `server-only`, 키 노출 0건)**: `/runs`, `/categories`, `/categories/{key}/rankings`, `/categories/{key}/questions`, `/questions/{slug}/results`, `/entities/{id}/overview` (주간 `run_id` 캐시 + Edge ISR).
- **원문 링크 (SSR 133건)**: 모든 빨간펜 답변·차종·질문 옆에 `genrank.com/ko-kr/q|c|e/...` 직접 링크 배치.
- **빈 결과·느린 응답·오류 (`StatusBanners.tsx`, `error.tsx`, `loading.tsx`)**: `/?state=empty` (미인식 원문 복구), `/?state=slow` (지연 배너+스켈레톤), `/?state=error` (HTTP 429 백오프+복구 UI).

## 3. 교정지 전용 디자인 · 모바일 375px / 390px 실측 근거

교정 원고지 × 정기검사표 디자인 (그라데이션·이모지·유리 상자·순위표 0건). Playwright 실측 `375×812` (`width 360 <= 375`) · `390×844` (`width 375 <= 390`) 가로 넘침 **0px**, 콘솔 오류 **0건**, 여백 `14px`, 버튼 `>=38px`.

```css
/* src/app/tokens.css:3-22 */
:root { --paper: #f5f2ea; --paper-bright: #fffdf9; --ink: #15171a; --crimson: #b91c1c; --crimson-soft: #fae6e6; --forest: #155e42;
  --font-serif: "Noto Serif KR", serif; --font-sans: "Noto Sans KR", sans-serif; --font-mono: "JetBrains Mono", monospace; }
/* src/app/responsive.css:7-58 (375/390px 확인표 최상단 + 교정지 본문 13.5px) */
@media (max-width: 980px) { .inspection-column { order: -1; } }
@media (max-width: 720px) { .container { padding: 0 14px; } .situation-bar { display: grid; grid-template-columns: repeat(2, 1fr); } .manuscript-paper { padding: 12px; font-size: 13.5px; } }
```

## 4. 전시장 행동 · 일요일 재방문 감시 · 6경로 SEO/OG

- **현장 행동**: ① 결함 `딜러에게 확인함` 취소선 ② **미확인 결함만 자동 추출 딜러 문자 복사** ③ 국토부 `car.go.kr` 조회 ④ 공식 무상수리 예약 ⑤ 차량등록증·VIN 로컬 OCR(`tesseract.js`, 서버 전송 0B).
- **재방문**: `내 계약 후보 차고(localStorage)`에 체크리스트 진행률·저장 리콜 수 기록 → 다음 일요일 신규 리콜·AI 추천 유지 감시 + `.ics` 알림.
- **SEO/OG (`seo.ts`, `/api/og`)**: 6개 경로(`/`, `/v/[slug]`, `/c/[key]`, `/q/[slug]`, `/report`, `/methodology`) 동적 메타·OG·`sitemap.xml`.
