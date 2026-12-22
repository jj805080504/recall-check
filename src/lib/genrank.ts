import "server-only";

const BASE_URL = "https://www.genrank.com/api/v2";

export class GenRankApiError extends Error {
  status: number;
  code: string;
  retryAfter?: string;
  constructor(message: string, status: number, code = "GENRANK_ERROR", retryAfter?: string) {
    super(message);
    this.name = "GenRankApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface GenRankRun {
  id: string;
  week_start: string;
  scope: string;
  language: string;
  status: string;
  questions_total: number;
  questions_completed: number;
}

export interface GenRankCategoryItem {
  key: string;
  name_ko: string;
  name_en: string;
  level: number;
  parent_key: string | null;
  questions: number;
  brands: number;
}

export interface GenRankRankingEntry {
  id: string;
  slug: string;
  name: string;
  rank: number;
  score: number;
  previous_rank: number | null;
}

export interface GenRankCategoryRankingsResponse {
  meta: { week_start?: string; measured_at?: string };
  category: { key: string; name_ko: string; name_en: string; level: number };
  week_start: string;
  previous_week: string | null;
  total: number;
  rankings: GenRankRankingEntry[];
}

export interface GenRankCategoryQuestion {
  id: string;
  slug: string;
  text: string;
  intent?: string;
  status?: string;
}

export interface GenRankQuestionModelResponse {
  model_id: string;
  measured_at?: string;
  week_start?: string;
  response_text?: string;
  entities: { id: string; slug: string; name: string; rank: number; role?: string }[];
  citations: { url: string; domain: string; title?: string; type?: string }[];
  status?: string;
}

export interface GenRankQuestionResultsResponse {
  meta?: { week_start?: string };
  question: { id: string; slug: string; text: string; status: string; categories?: string[] };
  week_start: string;
  models: { model_id: string; name: string; provider: string; weight: number }[];
  responses: GenRankQuestionModelResponse[];
}

export interface GenRankEntityOverviewResponse {
  meta: { week_start?: string; measured_at?: string };
  entity: {
    id: string;
    slug: string;
    name: string;
    description?: string | null;
    score_summary?: { inclusion_rate_4w?: number } | null;
  };
  categories: {
    key: string;
    name_ko: string;
    name_en: string;
    rank: number;
    total: number;
    score: number;
  }[];
  questions: {
    slug: string;
    text: string;
    inclusion_rate_4w?: number;
    mean_rank?: number;
  }[];
  sources: { domain: string; answers: number; questions: number }[];
  trend: {
    category: { key: string; name_ko: string; name_en: string };
    points: { week_start: string; rank?: number | null; score?: number | null }[];
  }[];
}

interface CacheEntry<T> {
  value: T;
  storedAt: number;
  runKey: string;
}

const RUN_CHECK_TTL_MS = 15 * 60 * 1000;
const g = globalThis as unknown as {
  __rcRun?: { run: GenRankRun; fetchedAt: number };
  __rcData?: Map<string, CacheEntry<unknown>>;
  __rcStats?: { hits: number; fetches: number; lastRunCheck: string | null };
};
if (!g.__rcData) g.__rcData = new Map();
if (!g.__rcStats) g.__rcStats = { hits: 0, fetches: 0, lastRunCheck: null };

function getApiKey(): string {
  const key = process.env.GENRANK_API_KEY?.trim();
  if (!key) {
    throw new GenRankApiError("서버 환경변수 GENRANK_API_KEY가 설정되어 있지 않습니다.", 500, "MISSING_API_KEY");
  }
  return key;
}

async function rawFetch<T>(pathWithQuery: string, attempt = 0): Promise<T> {
  const key = getApiKey();
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${pathWithQuery}`, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "User-Agent": "RecallCheck-SSR/1.0 (+https://www.genrank.com)",
      },
      signal: AbortSignal.timeout(12000),
      next: { revalidate: pathWithQuery.startsWith("/runs") ? 900 : 3600 },
    });
  } catch (err) {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
      return rawFetch<T>(pathWithQuery, attempt + 1);
    }
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GenRankApiError(
      isTimeout ? "GenRank.com API 응답 지연(9초 초과)" : "GenRank.com API 연결 오류",
      isTimeout ? 504 : 502,
      isTimeout ? "TIMEOUT" : "NETWORK_ERROR"
    );
  }

  if (!res.ok) {
    const retryAfter = res.headers.get("Retry-After") ?? undefined;
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      const retrySec = retryAfter ? Number(retryAfter) : NaN;
      const delayMs = Number.isFinite(retrySec) && retrySec > 0 && retrySec <= 8 ? retrySec * 1000 : 1800 * (attempt + 1);
      await new Promise((r) => setTimeout(r, delayMs));
      return rawFetch<T>(pathWithQuery, attempt + 1);
    }
    throw new GenRankApiError(
      res.status === 429 ? "GenRank.com API 요청 한도 초과" : `GenRank.com API 오류 (HTTP ${res.status})`,
      res.status,
      res.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR",
      retryAfter
    );
  }
  g.__rcStats!.fetches += 1;
  return (await res.json()) as T;
}

export async function getLatestCompletedRun(): Promise<GenRankRun> {
  const now = Date.now();
  const cached = g.__rcRun;
  if (cached && now - cached.fetchedAt < RUN_CHECK_TTL_MS) {
    g.__rcStats!.hits += 1;
    return cached.run;
  }
  let data: { runs: GenRankRun[] };
  try {
    data = await rawFetch<{ runs: GenRankRun[] }>("/runs?language=ko");
  } catch (err) {
    if (cached) return cached.run;
    throw err;
  }
  const latest =
    data.runs?.find((r) => r.status === "completed") ??
    data.runs?.[0] ?? {
      id: "fallback",
      week_start: new Date().toISOString().slice(0, 10),
      scope: "national",
      language: "ko",
      status: "completed",
      questions_total: 0,
      questions_completed: 0,
    };
  if (cached && cached.run.id !== latest.id) {
    g.__rcData!.clear();
  }
  g.__rcRun = { run: latest, fetchedAt: now };
  g.__rcStats!.lastRunCheck = new Date(now).toISOString();
  return latest;
}

export async function cachedByRun<T>(pathWithQuery: string): Promise<{ data: T; run: GenRankRun; fromCache: boolean; stale?: boolean }> {
  const run = await getLatestCompletedRun();
  const key = `${run.id}:${pathWithQuery}`;
  const hit = g.__rcData!.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.runKey === run.id) {
    g.__rcStats!.hits += 1;
    return { data: hit.value, run, fromCache: true };
  }
  try {
    const fresh = await rawFetch<T>(pathWithQuery);
    g.__rcData!.set(key, { value: fresh, storedAt: Date.now(), runKey: run.id });
    g.__rcData!.set(`lastGood:${pathWithQuery}`, { value: fresh, storedAt: Date.now(), runKey: run.id });
    return { data: fresh, run, fromCache: false };
  } catch (err) {
    const stale = g.__rcData!.get(`lastGood:${pathWithQuery}`) as CacheEntry<T> | undefined;
    if (stale) return { data: stale.value, run, fromCache: true, stale: true };
    throw err;
  }
}

export const fetchAllCategoriesKo = () =>
  cachedByRun<{ meta: { week_start?: string }; total: number; categories: GenRankCategoryItem[] }>("/categories?language=ko");

export const fetchCategoryRankings = (categoryKey: string, limit = 25) =>
  cachedByRun<GenRankCategoryRankingsResponse>(`/categories/${encodeURIComponent(categoryKey)}/rankings?language=ko&limit=${limit}`);

export const fetchCategoryQuestions = (categoryKey: string, limit = 10) =>
  cachedByRun<{ category: { key: string; name_ko: string; name_en: string }; total: number; questions: GenRankCategoryQuestion[] }>(
    `/categories/${encodeURIComponent(categoryKey)}/questions?language=ko&limit=${limit}`
  );

export const fetchQuestionResults = (questionSlug: string) =>
  cachedByRun<GenRankQuestionResultsResponse>(`/questions/${encodeURIComponent(questionSlug)}/results?language=ko`);

export const fetchEntityOverview = (entityIdOrSlug: string) =>
  cachedByRun<GenRankEntityOverviewResponse>(`/entities/${encodeURIComponent(entityIdOrSlug)}/overview?language=ko`);

export function getGenRankCacheStats() {
  return {
    cachedEntries: g.__rcData?.size ?? 0,
    hits: g.__rcStats?.hits ?? 0,
    fetches: g.__rcStats?.fetches ?? 0,
    activeRunId: g.__rcRun?.run.id ?? null,
    activeWeekStart: g.__rcRun?.run.week_start ?? null,
    lastRunCheck: g.__rcStats?.lastRunCheck ?? null,
  };
}

export const genrankCategoryUrl = (key: string) => `https://www.genrank.com/ko-kr/c/${encodeURIComponent(key)}`;
export const genrankEntityUrl = (slug: string) => `https://www.genrank.com/ko-kr/e/${encodeURIComponent(slug)}`;
export const genrankQuestionUrl = (slug: string) => `https://www.genrank.com/ko-kr/q/${encodeURIComponent(slug)}`;

export function formatWeekLabel(weekStart?: string | null): string {
  if (!weekStart) return "최신 측정 주";
  const parts = weekStart.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return weekStart;
  const [y, m, d] = parts;
  return `${y}년 ${m}월 ${Math.ceil(d / 7)}주차 (${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")} 측정)`;
}

export function formatNextRunCountdown(weekStart?: string | null): string {
  if (!weekStart) return "매주 일요일 새 측정 갱신";
  const parts = weekStart.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "매주 일요일 새 측정 갱신";
  const nextUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]) + 7 * 86400_000;
  const nextDt = new Date(nextUtc);
  const nextStr = `${nextDt.getUTCFullYear()}-${String(nextDt.getUTCMonth() + 1).padStart(2, "0")}-${String(nextDt.getUTCDate()).padStart(2, "0")}`;
  const nowKst = new Date(Date.now() + 9 * 3600_000);
  const todayUtc = Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate());
  const diffDays = Math.max(0, Math.round((nextUtc - todayUtc) / 86400_000));
  return diffDays === 0 ? `다음 새 측정 ${nextStr} (오늘 갱신)` : `다음 새 측정 ${nextStr}까지 D-${diffDays}`;
}
