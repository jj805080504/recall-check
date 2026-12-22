import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { AUDIT_QUESTIONS, VEHICLE_CATALOG, VEHICLE_CATEGORIES } from "@/lib/vehicles";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/report`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/methodology`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    ...VEHICLE_CATEGORIES.map((c) => ({
      url: `${SITE_URL}/c/${c.key}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    ...AUDIT_QUESTIONS.map((q) => ({
      url: `${SITE_URL}/q/${q.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    })),
    ...VEHICLE_CATALOG.map((v) => ({
      url: `${SITE_URL}/v/${v.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
  ];
}
