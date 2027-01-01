import { z } from "zod";

// The JSON body POST /api/recipes accepts. Lenient where an agent's output tends to vary
// (numbers as strings, a list sent as one newline-separated string), strict on sizes.

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const number = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/)
    .transform(Number),
]);

const optionalNumber = number.pipe(z.number().nonnegative().max(1_000_000)).nullish().transform((v) => v ?? null);
const optionalMinutes = number
  .pipe(z.number().int().nonnegative().max(100_000))
  .nullish()
  .transform((v) => v ?? null);

/** A list of lines, sent either as an array or as one string with a line per item. */
const lines = (maxItems: number, maxLength: number) =>
  z
    .union([z.array(z.string()), z.string()])
    .default([])
    .transform((v) =>
      (Array.isArray(v) ? v : v.split(/\r?\n/))
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(maxLength)).max(maxItems));

const nutrition = z
  .object({
    serving_size: optionalText(100),
    calories: optionalNumber,
    protein_g: optionalNumber,
    carbs_g: optionalNumber,
    fat_g: optionalNumber,
    saturated_fat_g: optionalNumber,
    fiber_g: optionalNumber,
    sugar_g: optionalNumber,
    sodium_mg: optionalNumber,
    cholesterol_mg: optionalNumber,
    estimated: z.boolean().nullish().transform((v) => v ?? null),
  })
  .nullish()
  .transform((v) => (v ? v : null));

const image = z.union([
  z.object({ url: z.url({ protocol: /^https$/ }).max(4000) }),
  z.object({
    data: z.string().min(1).max(12_000_000), // base64, at most 8 MB decoded
    content_type: z.string().max(100).optional(),
  }),
]);

export const ingestSchema = z.object({
  name: z.string().trim().min(1).max(300),
  description: optionalText(5000),
  source: z.enum(["manual", "instagram", "facebook", "other"]).default("other"),
  source_url: z.url({ protocol: /^https?$/ }).max(2000).nullish().transform((v) => v ?? null),
  author: optionalText(200),
  images: z.array(image).max(10).default([]),
  image_urls: z.array(z.url({ protocol: /^https$/ }).max(4000)).max(10).default([]),
  ingredients: lines(200, 500),
  instructions: lines(200, 5000),
  servings: z
    .union([z.string().trim().max(100), z.number()])
    .nullish()
    .transform((v) => (v === null || v === undefined || v === "" ? null : String(v))),
  prep_minutes: optionalMinutes,
  cook_minutes: optionalMinutes,
  meal_type: optionalText(50).transform((v) => v?.toLowerCase() ?? null),
  category: optionalText(100),
  cuisine: optionalText(100),
  tags: z
    .array(z.string().trim().max(50))
    .max(30)
    .default([])
    .transform((tags) => [...new Set(tags.map((t) => t.toLowerCase()).filter(Boolean))]),
  nutrition,
  notes: optionalText(10_000),
  caption: optionalText(20_000),
});

export type IngestPayload = z.infer<typeof ingestSchema>;

/**
 * Drops tracking query strings from Instagram and Facebook links
 * (?igsh=..., ?utm_source=...), so the same post saved twice matches.
 */
export function normalizeSourceUrl(raw: string | null): string | null {
  if (!raw) return null;
  const url = new URL(raw);
  const host = url.hostname.replace(/^(www|m|web)\./, "");
  if (["instagram.com", "facebook.com", "fb.com", "fb.watch"].includes(host)) {
    const keep = new URLSearchParams();
    // Facebook uses query parameters to identify some posts; keep those.
    for (const k of ["story_fbid", "id", "v", "fbid"]) {
      const v = url.searchParams.get(k);
      if (v) keep.set(k, v);
    }
    url.search = keep.toString();
    url.hash = "";
    url.hostname = host === "fb.watch" ? host : `www.${host === "fb.com" ? "facebook.com" : host}`;
    url.protocol = "https:";
  }
  return url.toString().replace(/\/$/, "");
}
