import { createHash } from "node:crypto";
import recipeFile from "@/data/recipes.json";
import { ingestSchema, normalizeSourceUrl, type IngestPayload } from "./ingest-schema";
import { entryId, fileEntries, localImagePaths, toApiRecipe } from "./recipe-file";
import { downloadImage, storeImage } from "./images";
import { publicImagePath } from "./recipe-file";
import { HttpError, serviceDb } from "./service";

// Loads data/recipes.json (bundled into each deployment) into the owner's recipe box.
// - A new entry becomes a recipe, or adopts the owner's recipe with the same post link.
// - A changed entry updates its recipe, unless the owner edited that recipe in the app
//   since it was loaded: the owner's edits win.
// - An entry whose recipe the owner deleted stays deleted.
// - A recipe loaded from an earlier version of the file, whose entry is gone now, is removed:
//   the box shows what the file holds. Recipes added in the app or by Muse's API stay.
// Every run is safe to repeat. Work left when the time budget runs out is done next run.

const TIME_BUDGET_MS = 20_000;
const SLACK_MS = 2_000;

interface ImportRow {
  import_id: string;
  recipe_id: number | null;
  content_hash: string;
  imported_at: string;
}

interface RecipeRow {
  id: number;
  source_url: string | null;
  image_keys: string[];
  created_at: string;
  updated_at: string;
}

export interface SyncResult {
  entries: number;
  added: number;
  updated: number;
  adopted: number;
  kept_owner_edits: number;
  removed: number;
  invalid: { id: string; title: string; problems: string[] }[];
  remaining: number;
}

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** The recipe columns a file entry sets (images are handled separately). */
function columns(p: IngestPayload) {
  return {
    name: p.name,
    description: p.description,
    source: p.source,
    source_url: normalizeSourceUrl(p.source_url),
    author: p.author,
    category: p.category,
    ingredients: p.ingredients,
    instructions: p.instructions,
    servings: p.servings,
    prep_minutes: p.prep_minutes,
    cook_minutes: p.cook_minutes,
    meal_type: p.meal_type,
    cuisine: p.cuisine,
    tags: p.tags,
    nutrition: p.nutrition,
    caption: p.caption,
  };
}

/**
 * An entry's images. Files committed in data/images are served by the deployment itself
 * (scripts/copy-data-images.mjs copies them to public/recipe-images at build), so they're
 * referenced by path. https links are copied into the owner's storage, once.
 */
async function imagesFor(owner: string, localPaths: string[], urls: string[], current: string[]) {
  if (localPaths.length) return localPaths.map(publicImagePath).filter((p): p is string => !!p);
  if (current.length) return current;
  const keys: string[] = [];
  for (const url of urls) {
    try {
      keys.push(await storeImage(owner, await downloadImage(url)));
    } catch (e) {
      console.warn("sync: image skipped", url, e instanceof Error ? e.message : e);
    }
  }
  return keys;
}

/** Was this recipe edited in the app after it was last loaded from the file? */
function editedSince(recipe: RecipeRow, loadedAt: string | null) {
  const updated = Date.parse(recipe.updated_at);
  const since = loadedAt ? Date.parse(loadedAt) : Date.parse(recipe.created_at);
  return updated > since + SLACK_MS;
}

export async function syncRecipeFile(owner: string): Promise<SyncResult> {
  const started = Date.now();
  const db = serviceDb();
  const entries = fileEntries(recipeFile);
  const result: SyncResult = {
    entries: entries.length,
    added: 0,
    updated: 0,
    adopted: 0,
    kept_owner_edits: 0,
    removed: 0,
    invalid: [],
    remaining: 0,
  };

  const [{ data: importData, error: e1 }, { data: recipeData, error: e2 }] = await Promise.all([
    db.from("recipe_imports").select("import_id, recipe_id, content_hash, imported_at").eq("owner_id", owner),
    db.from("recipes").select("id, source_url, image_keys, created_at, updated_at").eq("owner_id", owner),
  ]);
  if (e1 || e2) throw new HttpError(502, "database_error", (e1 ?? e2)!.message);
  const imports = new Map((importData as ImportRow[]).map((r) => [r.import_id, r]));
  const recipes = new Map((recipeData as RecipeRow[]).map((r) => [r.id, r]));
  const bySourceUrl = new Map(
    (recipeData as RecipeRow[]).filter((r) => r.source_url).map((r) => [r.source_url!, r]),
  );

  const seen = new Set<string>();
  const work: { id: string; payload: IngestPayload; localImages: string[]; contentHash: string; prior?: ImportRow }[] = [];
  for (const entry of entries) {
    const id = entryId(entry);
    if (seen.has(id)) continue;
    seen.add(id);
    const parsed = ingestSchema.safeParse(toApiRecipe(entry));
    if (!parsed.success) {
      result.invalid.push({
        id,
        title: String(entry.title ?? ""),
        problems: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      });
      continue;
    }
    const localImages = localImagePaths(entry);
    const contentHash = hash({ recipe: parsed.data, localImages });
    const prior = imports.get(id);
    if (prior?.content_hash === contentHash) continue; // unchanged
    work.push({ id, payload: parsed.data, localImages, contentHash, prior });
  }

  const importWrites: Record<string, unknown>[] = [];
  const queue = [...work];

  async function handle(item: (typeof work)[number]) {
    const now = new Date().toISOString();
    const record = (recipe_id: number | null) =>
      importWrites.push({ owner_id: owner, import_id: item.id, recipe_id, content_hash: item.contentHash, imported_at: now });
    const cols = columns(item.payload);

    // Seen before: update its recipe, unless the owner deleted or edited it.
    if (item.prior) {
      const recipe = item.prior.recipe_id ? recipes.get(item.prior.recipe_id) : undefined;
      if (!recipe) return record(null); // deleted in the app: stays deleted
      if (editedSince(recipe, item.prior.imported_at)) {
        result.kept_owner_edits++;
        return record(recipe.id);
      }
      const image_keys = await imagesFor(owner, item.localImages, item.payload.image_urls, recipe.image_keys);
      const { error } = await db.from("recipes").update({ ...cols, image_keys, updated_at: now }).eq("id", recipe.id);
      if (error) throw new HttpError(502, "database_error", error.message);
      result.updated++;
      return record(recipe.id);
    }

    // New to this owner, but the same post is already in the box (added by Muse or by hand).
    const existing = cols.source_url ? bySourceUrl.get(cols.source_url) : undefined;
    if (existing) {
      if (!editedSince(existing, null)) {
        const image_keys = await imagesFor(owner, item.localImages, item.payload.image_urls, existing.image_keys);
        const { error } = await db.from("recipes").update({ ...cols, image_keys, updated_at: now }).eq("id", existing.id);
        if (error) throw new HttpError(502, "database_error", error.message);
      }
      result.adopted++;
      return record(existing.id);
    }

    // A new recipe.
    const image_keys = await imagesFor(owner, item.localImages, item.payload.image_urls, []);
    const { data, error } = await db
      .from("recipes")
      .insert({ ...cols, owner_id: owner, image_keys, created_at: now, updated_at: now })
      .select("id")
      .single();
    if (error) {
      // Another sync or Muse added the same post a moment ago; the next run adopts it.
      if (error.code === "23505") return;
      throw new HttpError(502, "database_error", error.message);
    }
    result.added++;
    record((data as { id: number }).id);
  }

  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && Date.now() - started < TIME_BUDGET_MS) await handle(queue.shift()!);
    }),
  );
  result.remaining = queue.length;

  // Entries no longer in the file: remove their recipes and forget them.
  const gone = (importData as ImportRow[]).filter((r) => !seen.has(r.import_id));
  for (let i = 0; i < gone.length; i += 100) {
    const batch = gone.slice(i, i + 100);
    const recipeIds = batch.map((r) => r.recipe_id).filter((id): id is number => id !== null);
    if (recipeIds.length) {
      const { data, error } = await db.from("recipes").delete().eq("owner_id", owner).in("id", recipeIds).select("id");
      if (error) throw new HttpError(502, "database_error", error.message);
      result.removed += (data ?? []).length;
    }
    const { error } = await db
      .from("recipe_imports")
      .delete()
      .eq("owner_id", owner)
      .in("import_id", batch.map((r) => r.import_id));
    if (error) throw new HttpError(502, "database_error", error.message);
  }

  for (let i = 0; i < importWrites.length; i += 100) {
    const { error } = await db
      .from("recipe_imports")
      .upsert(importWrites.slice(i, i + 100), { onConflict: "owner_id,import_id" });
    if (error) throw new HttpError(502, "database_error", error.message);
  }
  return result;
}
