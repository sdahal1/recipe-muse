#!/usr/bin/env node
// Imports a Muse recipe export (data/recipes.json) through the app's own API, POST /api/recipes.
// The API validates each recipe, copies images, files it under the owner account (OWNER_EMAIL),
// and skips any post already saved, so running this again only adds what's new.
//
//   node scripts/import-recipes.mjs [file] [--url https://...] [--dry-run]
//
// The key is read from RECIPE_INGEST_KEY, else .secrets/recipe_ingest_key.

import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args.splice(i, i + 1 < args.length && !args[i + 1].startsWith("--") ? 2 : 1)[1] ?? true;
};
const dryRun = Boolean(flag("--dry-run"));
const baseUrl = (flag("--url") ?? "https://preview-mlrg--recipe-box.amplify.app").replace(/\/$/, "");
const file = args[0] ?? "data/recipes.json";

/** Maps one recipe from Muse's export format to the API's NewRecipe body. */
export function toApiRecipe(r) {
  const platform = r.source?.platform;
  return {
    name: r.title,
    description: r.summary || null,
    source: platform === "instagram" || platform === "facebook" ? platform : "other",
    source_url: r.source?.url || null,
    author: r.source?.creator || null,
    category: r.category || null,
    // "facebook" duplicates `source`, so it isn't kept as a tag.
    tags: (r.tags ?? []).filter((t) => t.toLowerCase() !== platform),
    image_urls: [r.image, ...(r.images ?? [])].filter((u) => typeof u === "string" && u.startsWith("https://")).slice(0, 10),
    ingredients: r.ingredients ?? [],
    instructions: r.instructions ?? [],
    servings: r.servings ?? null,
    prep_minutes: r.prepMinutes ?? null,
    // A single total time goes in cook_minutes when prep and cook aren't given separately.
    cook_minutes: r.cookMinutes ?? (r.prepMinutes == null ? r.timeMinutes ?? null : null),
    meal_type: r.mealType ?? null,
    cuisine: r.cuisine ?? null,
    nutrition: r.nutrition ?? null,
    caption: r.ingredientText || r.caption || null,
  };
}

const exportData = JSON.parse(readFileSync(file, "utf8"));
const recipes = Array.isArray(exportData) ? exportData : exportData.recipes;
console.log(`${recipes.length} recipes in ${file}${dryRun ? " (dry run: nothing is sent)" : ` -> ${baseUrl}`}`);

if (dryRun) {
  const { ingestSchema } = await import("../lib/server/ingest-schema.ts");
  const bad = recipes
    .map((r) => ({ r, res: ingestSchema.safeParse(toApiRecipe(r)) }))
    .filter(({ res }) => !res.success);
  for (const { r, res } of bad) console.log(`INVALID ${r.id} ${r.title}:`, res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  console.log(`${recipes.length - bad.length} valid, ${bad.length} invalid`);
  process.exit(bad.length ? 1 : 0);
}

let key = process.env.RECIPE_INGEST_KEY;
if (!key) key = readFileSync(".secrets/recipe_ingest_key", "utf8").trim();

const tally = { created: 0, duplicate: 0, failed: 0 };
const failures = [];

async function send(r) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`${baseUrl}/api/recipes`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(toApiRecipe(r)),
    });
    const body = await res.json().catch(() => ({ message: `HTTP ${res.status}, not JSON` }));
    if (res.status === 401 || body.error === "no_owner") {
      console.error(`Stopping: ${body.message}`);
      process.exit(1);
    }
    if (res.status >= 500 && attempt < 3) {
      await new Promise((ok) => setTimeout(ok, 1000 * attempt));
      continue;
    }
    if (res.status === 201) tally.created++;
    else if (body.status === "duplicate" || res.status === 409) tally.duplicate++;
    else {
      tally.failed++;
      failures.push({ id: r.id, title: r.title, status: res.status, ...body });
    }
    return;
  }
}

// A few at a time, so the backend isn't flooded.
const queue = [...recipes];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) {
      await send(queue.shift());
      const done = tally.created + tally.duplicate + tally.failed;
      if (done % 25 === 0) console.log(`  ${done}/${recipes.length}`);
    }
  }),
);

console.log(`created ${tally.created}, already there ${tally.duplicate}, failed ${tally.failed}`);
if (failures.length) {
  writeFileSync("data/import-failures.json", JSON.stringify(failures, null, 2));
  console.log("Failures written to data/import-failures.json");
  process.exit(1);
}
