import "server-only";
import {
  fetchAllCategoriesKo,
  fetchCategoryQuestions,
  fetchCategoryRankings,
  fetchEntityOverview,
  fetchQuestionResults,
  formatNextRunCountdown,
  formatWeekLabel,
  genrankCategoryUrl,
  genrankEntityUrl,
  genrankQuestionUrl,
  getLatestCompletedRun,
  type GenRankQuestionModelResponse,
  type GenRankRankingEntry,
  type GenRankRun,
} from "./genrank";
import { fetchVehicleRecallSummary, type RecallCampaign, type VehicleRecallSummary } from "./nhtsa";
import {
  AUDIT_QUESTIONS,
  findVehicleBySlug,
  VEHICLE_CATALOG,
  VEHICLE_CATEGORIES,
  type VehicleMapping,
} from "./vehicles";

export interface AuditedVehicleRow extends VehicleMapping {
  rank: number;
  previousRank: number | null;
  rankDelta: number | null;
  genrankScore: number;
  genrankCategoryKo: string;
  genrankEntityUrl: string;
  genrankCategoryUrl: string;
  recalls: VehicleRecallSummary;
  aiMentionQuestions: { slug: string; text: string; url: string }[];
}

export interface QuestionAuditRow {
  slug: string;
  text: string;
  categoryKey: string;
  categoryKo: string;
  genrankUrl: string;
  totalResponses: number;
  recallMentionCount: number;
  safetyMentionCount: number;
  topEntities: { name: string; slug: string; url: string; matchedSlug?: string }[];
  sampleExcerpt: string;
  sampleModelId: string;
}

export interface RedlineModelManuscript {
  modelId: string;
  modelName: string;
  measuredAt: string;
  responseText: string;
  mentionedRecall: boolean;
  mentionedVehicleSlugs: string[];
  citations: { url: string; domain: string; title?: string }[];
}

export interface RedlineSituationBundle {
  slug: string;
  situationLabel: string;
  questionText: string;
  categoryKey: string;
  categoryKo: string;
  genrankQuestionUrl: string;
  genrankCategoryUrl: string;
  totalResponses: number;
  recallMentionCount: number;
  manuscripts: RedlineModelManuscript[];
}

export interface HomeAuditSnapshot {
  run: GenRankRun;
  weekLabel: string;
  nextRunLabel: string;
  vehicles: AuditedVehicleRow[];
  questionAudits: QuestionAuditRow[];
  redlineSituations: RedlineSituationBundle[];
  stats: {
    totalAnswersAudited: number;
    recallMentionAnswers: number;
    omissionRatePct: number;
    vehiclesTracked: number;
    vehiclesWithRecalls: number;
    totalCampaigns: number;
    totalCriticalCampaigns: number;
    topHazardVehicle: AuditedVehicleRow | null;
    topEvHazard: AuditedVehicleRow | null;
    topSuvHazard: AuditedVehicleRow | null;
    degradedRecallSources: number;
  };
  categories: typeof VEHICLE_CATEGORIES;
}

const RECALL_TERMS = ["리콜", "제작결함", "결함", "무상수리", "시정조치", "iccu", "자동차리콜센터", "car.go.kr"];
const SAFETY_TERMS = ["화재", "급발진", "에어백", "충돌", "안전벨트", "브레이크 결함", "동력 상실"];

function countMatches(text: string, terms: string[]): boolean {
  const low = text.toLowerCase();
  return terms.some((t) => low.includes(t));
}

function cleanExcerpt(text: string): string {
  return text
    .replace(/\*\*/g, "")
    .replace(/#{1,4}\s?/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
}

/** Run promises in small chunks to stay comfortably below GenRank's 30 req/min rate limit */
async function runChunked<T, R>(items: T[], chunkSize: number, delayMs: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const res = await Promise.allSettled(chunk.map(fn));
    out.push(...res);
    if (i + chunkSize < items.length) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return out;
}

const g = globalThis as unknown as {
  __rcHomeSnap?: { runId: string; storedAt: number; snapshot: HomeAuditSnapshot };
  __rcHomeInflight?: Promise<HomeAuditSnapshot>;
};

export async function getHomeAuditSnapshot(): Promise<HomeAuditSnapshot> {
  if (g.__rcHomeInflight) return g.__rcHomeInflight;
  g.__rcHomeInflight = buildHomeAuditSnapshot().finally(() => {
    g.__rcHomeInflight = undefined;
  });
  return g.__rcHomeInflight;
}

async function buildHomeAuditSnapshot(): Promise<HomeAuditSnapshot> {
  // 1) Fetch active weekly run ONCE, then 3 vehicle category rankings
  const run = await getLatestCompletedRun();
  if (g.__rcHomeSnap && g.__rcHomeSnap.runId === run.id && Date.now() - g.__rcHomeSnap.storedAt < 30 * 60 * 1000) {
    return g.__rcHomeSnap.snapshot;
  }
  const rankRes = await Promise.all(VEHICLE_CATEGORIES.map((c) => fetchCategoryRankings(c.key, 25)));

  const rankingsByCat = new Map<string, { labelKo: string; list: GenRankRankingEntry[] }>();
  rankRes.forEach((r, idx) => {
    rankingsByCat.set(VEHICLE_CATEGORIES[idx].key, {
      labelKo: r.data.category?.name_ko || VEHICLE_CATEGORIES[idx].labelKo,
      list: r.data.rankings || [],
    });
  });

  // 2) Fetch live GenRank AI full answers for 12 core Korean vehicle questions (chunked 3-by-3 -> 12 calls!)
  const qSettled = await runChunked(AUDIT_QUESTIONS, 3, 240, (q) => fetchQuestionResults(q.slug));

  const questionAudits: QuestionAuditRow[] = [];
  const redlineSituations: RedlineSituationBundle[] = [];
  const vehicleQuestionsMap = new Map<string, { slug: string; text: string; url: string }[]>();

  let totalAnswersAudited = 0;
  let recallMentionAnswers = 0;

  qSettled.forEach((res, idx) => {
    const metaQ = AUDIT_QUESTIONS[idx];
    if (res.status !== "fulfilled") return;
    const responses = res.value.data.responses || [];
    const modelsMeta = res.value.data.models || [];
    let qRecallMentions = 0;
    let qSafetyMentions = 0;
    const entityCount = new Map<string, { name: string; slug: string; count: number }>();
    const manuscripts: RedlineModelManuscript[] = [];

    for (const r of responses) {
      const txt = r.response_text || "";
      totalAnswersAudited += 1;
      const hasRecall = countMatches(txt, RECALL_TERMS);
      if (hasRecall) {
        recallMentionAnswers += 1;
        qRecallMentions += 1;
      }
      if (countMatches(txt, SAFETY_TERMS)) {
        qSafetyMentions += 1;
      }

      const matchedSlugsForResp: string[] = [];
      for (const e of r.entities || []) {
        const cur = entityCount.get(e.slug) || { name: e.name, slug: e.slug, count: 0 };
        cur.count += 1;
        entityCount.set(e.slug, cur);
        const m = VEHICLE_CATALOG.find(
          (v) =>
            v.genrankEntitySlug === e.slug ||
            v.genrankNames.some((n) => n.toLowerCase() === e.name.toLowerCase())
        );
        if (m && !matchedSlugsForResp.includes(m.slug)) matchedSlugsForResp.push(m.slug);
      }
      // Also detect vehicles referenced by Korean/English alias directly inside response_text
      const lowTxt = txt.toLowerCase();
      for (const v of VEHICLE_CATALOG) {
        if (!matchedSlugsForResp.includes(v.slug) && v.aliases.some((a) => lowTxt.includes(a.toLowerCase()))) {
          matchedSlugsForResp.push(v.slug);
        }
      }

      if (metaQ.situationLabel && txt.trim().length > 40) {
        const mMeta = modelsMeta.find((mm) => mm.model_id === r.model_id);
        manuscripts.push({
          modelId: r.model_id,
          modelName: mMeta?.name || r.model_id,
          measuredAt: r.measured_at || r.week_start || run.week_start,
          responseText: txt.slice(0, 1450),
          mentionedRecall: hasRecall,
          mentionedVehicleSlugs: matchedSlugsForResp,
          citations: (r.citations || []).slice(0, 3).map((c) => ({ url: c.url, domain: c.domain, title: c.title })),
        });
      }
    }

    if (metaQ.situationLabel && manuscripts.length > 0) {
      // Sort manuscripts so answers mentioning the most catalog vehicles appear first!
      manuscripts.sort((a, b) => b.mentionedVehicleSlugs.length - a.mentionedVehicleSlugs.length);
      redlineSituations.push({
        slug: metaQ.slug,
        situationLabel: metaQ.situationLabel,
        questionText: res.value.data.question?.text || metaQ.text,
        categoryKey: metaQ.categoryKey,
        categoryKo: metaQ.categoryKo,
        genrankQuestionUrl: genrankQuestionUrl(metaQ.slug),
        genrankCategoryUrl: genrankCategoryUrl(metaQ.categoryKey),
        totalResponses: responses.length,
        recallMentionCount: qRecallMentions,
        manuscripts,
      });
    }

    const topEntities = Array.from(entityCount.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((e) => {
        const matched = VEHICLE_CATALOG.find(
          (v) =>
            v.genrankEntitySlug === e.slug ||
            v.genrankNames.some((n) => n.toLowerCase() === e.name.toLowerCase())
        );
        if (matched) {
          const arr = vehicleQuestionsMap.get(matched.slug) || [];
          if (!arr.some((x) => x.slug === metaQ.slug)) {
            arr.push({ slug: metaQ.slug, text: metaQ.text, url: genrankQuestionUrl(metaQ.slug) });
            vehicleQuestionsMap.set(matched.slug, arr);
          }
        }
        return {
          name: e.name,
          slug: e.slug,
          url: genrankEntityUrl(e.slug),
          matchedSlug: matched?.slug,
        };
      });

    const sampleResp = responses.find((r) => (r.response_text || "").length > 60) || responses[0];
    questionAudits.push({
      slug: metaQ.slug,
      text: res.value.data.question?.text || metaQ.text,
      categoryKey: metaQ.categoryKey,
      categoryKo: metaQ.categoryKo,
      genrankUrl: genrankQuestionUrl(metaQ.slug),
      totalResponses: responses.length,
      recallMentionCount: qRecallMentions,
      safetyMentionCount: qSafetyMentions,
      topEntities,
      sampleExcerpt: sampleResp?.response_text ? cleanExcerpt(sampleResp.response_text) : "",
      sampleModelId: sampleResp?.model_id || "AI",
    });
  });

  // 3) Fetch LIVE official NHTSA recalls (2023-2025) for all 18 catalog vehicles in gentle 6-at-a-time chunks
  const recallSettled = await runChunked(VEHICLE_CATALOG, 6, 120, (v) =>
    fetchVehicleRecallSummary(v.nhtsaMake, v.nhtsaModel, [2023, 2024, 2025])
  );
  const recallResults: VehicleRecallSummary[] = recallSettled.map((r, idx) =>
    r.status === "fulfilled"
      ? r.value
      : {
          make: VEHICLE_CATALOG[idx].nhtsaMake,
          model: VEHICLE_CATALOG[idx].nhtsaModel,
          yearsChecked: [2023, 2024, 2025],
          totalCount: 0,
          criticalCount: 0,
          campaigns: [],
          byYear: { 2023: 0, 2024: 0, 2025: 0 },
          ok: false,
        }
  );

  let degradedRecallSources = 0;
  const vehicles: AuditedVehicleRow[] = VEHICLE_CATALOG.map((v, idx) => {
    const recalls = recallResults[idx];
    if (!recalls.ok) degradedRecallSources += 1;

    const catInfo = rankingsByCat.get(v.genrankCategoryKey);
    const matchedRank = catInfo?.list.find(
      (r) =>
        r.id === v.genrankEntityId ||
        r.slug === v.genrankEntitySlug ||
        v.genrankNames.some((n) => n.toLowerCase() === r.name.toLowerCase())
    );

    const rank = matchedRank?.rank ?? idx + 1;
    const prev = matchedRank?.previous_rank ?? null;
    const rankDelta = prev != null ? prev - rank : null;

    return {
      ...v,
      rank,
      previousRank: prev,
      rankDelta,
      genrankScore: Number((matchedRank?.score ?? 80).toFixed(1)),
      genrankCategoryKo: catInfo?.labelKo || v.segmentKo,
      genrankEntityUrl: genrankEntityUrl(matchedRank?.slug || v.genrankEntitySlug),
      genrankCategoryUrl: genrankCategoryUrl(v.genrankCategoryKey),
      recalls,
      aiMentionQuestions: vehicleQuestionsMap.get(v.slug) || [],
    };
  });

  // Sort by critical recalls desc, then total recalls desc, then GenRank score desc
  const sortedByHazard = [...vehicles].sort(
    (a, b) =>
      b.recalls.criticalCount - a.recalls.criticalCount ||
      b.recalls.totalCount - a.recalls.totalCount ||
      b.genrankScore - a.genrankScore
  );

  const vehiclesWithRecalls = vehicles.filter((v) => v.recalls.totalCount > 0).length;
  const totalCampaigns = vehicles.reduce((acc, v) => acc + v.recalls.totalCount, 0);
  const totalCriticalCampaigns = vehicles.reduce((acc, v) => acc + v.recalls.criticalCount, 0);
  const omissionRatePct =
    totalAnswersAudited > 0
      ? Number((((totalAnswersAudited - recallMentionAnswers) / totalAnswersAudited) * 100).toFixed(1))
      : 100;

  const snapshot: HomeAuditSnapshot = {
    run,
    weekLabel: formatWeekLabel(run.week_start),
    nextRunLabel: formatNextRunCountdown(run.week_start),
    vehicles,
    questionAudits,
    redlineSituations,
    stats: {
      totalAnswersAudited,
      recallMentionAnswers,
      omissionRatePct,
      vehiclesTracked: vehicles.length,
      vehiclesWithRecalls,
      totalCampaigns,
      totalCriticalCampaigns,
      topHazardVehicle: sortedByHazard[0] ?? null,
      topEvHazard: sortedByHazard.find((v) => v.segment === "ev") ?? null,
      topSuvHazard: sortedByHazard.find((v) => v.segment === "suv") ?? null,
      degradedRecallSources,
    },
    categories: VEHICLE_CATEGORIES,
  };

  g.__rcHomeSnap = { runId: run.id, storedAt: Date.now(), snapshot };
  return snapshot;
}

export async function getVehicleDetail(slug: string) {
  const mapping = findVehicleBySlug(slug);
  if (!mapping) return null;

  const [snapshot, overviewRes, recall4y] = await Promise.all([
    getHomeAuditSnapshot(),
    fetchEntityOverview(mapping.genrankEntityId).catch(() => null),
    fetchVehicleRecallSummary(mapping.nhtsaMake, mapping.nhtsaModel, [2022, 2023, 2024, 2025]),
  ]);

  const row = snapshot.vehicles.find((v) => v.slug === slug);
  if (!row) return null;

  return {
    weekLabel: snapshot.weekLabel,
    nextRunLabel: snapshot.nextRunLabel,
    run: snapshot.run,
    vehicle: { ...row, recalls: recall4y },
    overview: overviewRes?.data ?? null,
    relatedVehicles: snapshot.vehicles.filter((v) => v.segment === row.segment && v.slug !== row.slug).slice(0, 4),
    omissionSummary: snapshot.stats,
  };
}

export async function getCategoryDetail(key: string) {
  const [rankRes, qRes, snapshot] = await Promise.all([
    fetchCategoryRankings(key, 25),
    fetchCategoryQuestions(key, 10),
    getHomeAuditSnapshot(),
  ]);

  const matchedVehicles = snapshot.vehicles.filter((v) => v.genrankCategoryKey === key);
  return {
    weekLabel: formatWeekLabel(rankRes.run.week_start),
    run: rankRes.run,
    category: rankRes.data.category,
    rankings: rankRes.data.rankings || [],
    questions: qRes.data.questions || [],
    matchedVehicles,
    genrankUrl: genrankCategoryUrl(key),
  };
}

export async function getQuestionDetail(slug: string) {
  const [res, snapshot] = await Promise.all([fetchQuestionResults(slug), getHomeAuditSnapshot()]);
  const responses: (GenRankQuestionModelResponse & {
    modelName: string;
    mentionedRecall: boolean;
    mentionedSafety: boolean;
    matchedVehicles: { slug: string; nameKo: string; recallCount: number; criticalCount: number; topCampaign?: RecallCampaign }[];
  })[] = (res.data.responses || []).map((r) => {
    const modelMeta = res.data.models?.find((m) => m.model_id === r.model_id);
    const txt = r.response_text || "";
    const matched: { slug: string; nameKo: string; recallCount: number; criticalCount: number; topCampaign?: RecallCampaign }[] = [];
    for (const e of r.entities || []) {
      const v = snapshot.vehicles.find(
        (x) => x.genrankEntitySlug === e.slug || x.genrankNames.some((n) => n.toLowerCase() === e.name.toLowerCase())
      );
      if (v && !matched.some((m) => m.slug === v.slug)) {
        matched.push({
          slug: v.slug,
          nameKo: v.nameKo,
          recallCount: v.recalls.totalCount,
          criticalCount: v.recalls.criticalCount,
          topCampaign: v.recalls.campaigns[0],
        });
      }
    }
    return {
      ...r,
      modelName: modelMeta?.name || r.model_id,
      mentionedRecall: countMatches(txt, RECALL_TERMS),
      mentionedSafety: countMatches(txt, SAFETY_TERMS),
      matchedVehicles: matched,
    };
  });

  return {
    weekLabel: formatWeekLabel(res.run.week_start),
    run: res.run,
    question: res.data.question,
    genrankUrl: genrankQuestionUrl(slug),
    responses,
    recallMentionCount: responses.filter((r) => r.mentionedRecall).length,
    totalResponses: responses.length,
  };
}

export async function getMethodologySummary() {
  const [snapshot, allCats] = await Promise.all([
    getHomeAuditSnapshot(),
    fetchAllCategoriesKo().catch(() => null),
  ]);
  return {
    snapshot,
    totalKoCategories: allCats?.data.total ?? 622,
  };
}
