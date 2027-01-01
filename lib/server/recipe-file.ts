// The recipe export format Muse writes (data/recipes.json), and how one entry maps to the
// API's recipe fields. Shared by the in-app sync and scripts/import-recipes.mjs.
// Kept free of imports and non-erasable TypeScript so Node can run it directly.

export interface FileRecipe {
  id?: string;
  slug?: string;
  title: string;
  category?: string | null;
  tags?: string[];
  source?: { platform?: string; creator?: string | null; url?: string | null };
  image?: string | null;
  images?: string[];
  timeMinutes?: number | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  servings?: string | number | null;
  mealType?: string | null;
  cuisine?: string | null;
  nutrition?: Record<string, unknown> | null;
  summary?: string | null;
  ingredientText?: string | null;
  caption?: string | null;
  ingredients?: string[];
  instructions?: string[];
  notes?: string | null;
}

/** The entries of an export file, which is either `{ recipes: [...] }` or a bare array. */
export function fileEntries(data: unknown): FileRecipe[] {
  if (Array.isArray(data)) return data as FileRecipe[];
  const recipes = (data as { recipes?: unknown } | null)?.recipes;
  return Array.isArray(recipes) ? (recipes as FileRecipe[]) : [];
}

/** A stable key for an entry: its own id, else its post link, else its title. */
export function entryId(r: FileRecipe): string {
  return String(r.id || r.source?.url || r.slug || r.title).slice(0, 200);
}

/** The entry's image references: its `image` plus any `images`. */
function imageRefs(r: FileRecipe): string[] {
  return [r.image, ...(r.images ?? [])].filter((u): u is string => typeof u === "string" && u.trim() !== "");
}

/** Images stored next to the file, as paths relative to data/ (e.g. "images/soup.jpg"). */
export function localImagePaths(r: FileRecipe): string[] {
  return imageRefs(r)
    .filter((u) => !/^[a-z]+:/i.test(u))
    .slice(0, 10);
}

/** "images/soup.jpg" -> "/recipe-images/soup.jpg", or null for a path outside data/images. */
export function publicImagePath(relative: string): string | null {
  const rel = relative.replace(/^\.\//, "");
  if (!/^images\/[A-Za-z0-9._\/-]+$/.test(rel) || rel.includes("..")) return null;
  return "/recipe-" + rel;
}

/** Maps one entry to the API's NewRecipe body (validated afterwards by ingestSchema). */
export function toApiRecipe(r: FileRecipe) {
  const platform = r.source?.platform;
  return {
    name: r.title,
    description: r.summary || null,
    source: platform === "instagram" || platform === "facebook" ? platform : "other",
    source_url: r.source?.url || null,
    author: r.source?.creator || null,
    category: r.category || null,
    // "facebook" repeats `source`, so it isn't kept as a tag.
    tags: (r.tags ?? []).filter((t) => t.toLowerCase() !== platform),
    image_urls: imageRefs(r)
      .filter((u) => u.startsWith("https://"))
      .slice(0, 10),
    ingredients: r.ingredients ?? [],
    instructions: r.instructions ?? [],
    servings: r.servings ?? null,
    prep_minutes: r.prepMinutes ?? null,
    // A single total time goes in cook_minutes when prep and cook aren't given separately.
    cook_minutes: r.cookMinutes ?? (r.prepMinutes == null ? (r.timeMinutes ?? null) : null),
    meal_type: r.mealType ?? null,
    cuisine: r.cuisine ?? null,
    nutrition: r.nutrition ?? null,
    caption: r.ingredientText || r.caption || null,
  };
}
