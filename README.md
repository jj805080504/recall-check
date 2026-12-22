# 리콜된 추천 (RECALL CHECK)

> **AI가 추천한 첫 차·가족 SUV·전기차, 계약 전에 공식 리콜부터 대조하세요.**  
> **누가 언제 여는가**: 신차 계약·중고차(엔카·케이카) 결제 10분 전의 **2040 예비 차주**가 차량등록증·차대번호(VIN)·매물 캡처를 **브라우저 로컬 OCR(`tesseract.js`, 서버 전송 0B)**로 스캔하거나 AI 추천 차종을 골라, **AI 답변이 빠뜨린 공식 제작결함 리콜**을 검증하고 딜러 확인 문자·국토부 조회·무상수리 예약까지 바로 이어가는 서비스입니다. (`https://recall-check-kappa.vercel.app`)  
> ※ AI 추천 순위는 안전 보증이 아닙니다. 출처: [GenRank.com](https://www.genrank.com/ko-kr) × NHTSA 공식 API × 국토부 자동차리콜센터(`car.go.kr`)

| 데스크톱 VIN·OCR 스캔 완료 (1440×900) | 모바일 1면 · 스캐너+전표 (375×812) | 모바일 안전검증 전표 (375×812) | 동적 전표 OG (1200×630) |
| :---: | :---: | :---: | :---: |
| ![데스크톱](public/docs/home_desktop.png) | ![모바일 1면](public/docs/home_mobile.png) | ![모바일 전표](public/docs/mobile_sheet_375.png) | ![동적 OG](public/docs/og_sample.png) |

## 1. 로컬 실행 방법

Node.js 20+ · [GenRank.com API 키](https://www.genrank.com/api-key) (`grk_...`) 필요 (NHTSA 공식 리콜·VIN API는 무료·키 불필요):

```bash
git clone https://github.com/jj805080504/recall-check.git && cd recall-check
npm install
cp .env.example .env.local   # GENRANK_API_KEY=grk_... (서버 전용, 절대 미커밋)
npm run dev                  # http://localhost:3000 (배포: npm run build && npm run start)
```

## 2. 실측 맹점 · GenRank API v2 6경로 · 안정성

- **실측 발견**: GenRank 한국어 승용차·SUV·전기차 구매 질문 9개(6개 AI 원문 **54편**) 전수 검사 결과 리콜·결함 언급은 **0편(누락률 100%)**인 반면, 추천 18개 차종에서 최근 3개 연식(2023~2025) 공식 리콜 캠페인이 대거 확인됩니다.
- **GenRank API v2 (`src/lib/genrank.ts`, `server-only`, 키 노출 0건)**:
  - `GET /api/v2/runs?language=ko` (15분 주기 `run.id` 자동 갱신 · `D-N`)
  - `GET /api/v2/categories?language=ko` · `.../rankings?language=ko` · `.../questions?language=ko`
  - `GET /api/v2/questions/{slug}/results?language=ko` (6개 AI 원문 답변 감사) · `GET /api/v2/entities/{id}/overview?language=ko`
- **외부 리콜·VIN API (`src/lib/nhtsa.ts`, `/api/vin`) & 로컬 OCR (`VinOcrScanner.tsx`)**: NHTSA `recallsByVehicle` · `DecodeVinValues`(17자리 VIN 디코딩) · 국토부 `car.go.kr` 연동.
- **빈 결과 · 느린 응답 · 오류 화면 근거**:
  - **빈 결과**: `page.tsx:76`, `InspectionStudio.tsx:271` (`/?state=empty`), `VinOcrScanner.tsx` 미인식·VIN 오류 복구
  - **느린 응답**: `page.tsx:70`, `v/c/q` `loading.tsx`, `/?state=slow`, OCR 24초 타임아웃 폴백
  - **오류**: `src/app/error.tsx` (Edge ISR 1h 보존), `genrank.ts` HTTP 429 백오프 재시도·스냅샷 폴백, `/?state=error`

## 3. 디자인 토큰 · 모바일 375px 반응형 코드 근거

자동차 정기검사표 × 리콜 통지서 디자인 (그라데이션·이모지·유리 상자·색 띠 카드 0건). 모바일 `375×812` 첫 화면에 **VIN/OCR 스캐너 + 안전검증 전표**가 가로 넘침 0px(`scrollWidth <= 375`)로 배치됩니다.

```css
/* src/app/tokens.css:3-22 */
:root { --paper: #f5f2ea; --paper-bright: #fffdf9; --ink: #15171a; --crimson: #b91c1c; --amber: #9a5b13; --forest: #155e42;
  --font-serif: "Noto Serif KR", serif; --font-sans: "Noto Sans KR", sans-serif; --font-mono: "JetBrains Mono", monospace; }
/* src/app/responsive.css:7-55 (모바일 375px 전표 최상단 + 2x2 스캐너 격자) */
@media (max-width: 980px) { .inspection-column { order: -1; } .mobile-car-strip { display: flex; overflow-x: auto; } }
@media (max-width: 720px) { .container { padding: 0 14px; } .scanner-btn-grid { display: grid; grid-template-columns: repeat(2, 1fr); } }
```

## 4. 1초 행동 · 재방문 · 동적 SEO/OG

- **즉각 행동**: ① 국토부 `car.go.kr` 번호판·VIN 조회 ② 리콜 번호 자동 삽입 **딜러 확인 문자 복사** ③ 제조사 공식 무상수리 예약 ④ **내 차고(`localStorage`) 저장** + 월간 리콜 점검 `.ics` 알림.
- **6개 경로 SEO/OG (`src/lib/seo.ts`, `/api/og`)**: `/`, `/v/[slug]`(18종), `/c/[key]`(3종), `/q/[slug]`(9종), `/report`, `/methodology`별 동적 메타·`og:image`·`sitemap.xml`.
