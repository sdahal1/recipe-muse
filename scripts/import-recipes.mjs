#!/usr/bin/env node
// Imports a Muse recipe export (data/recipes.json) through the app's own API, POST /api/recipes.
// The app also loads data/recipes.json by itself on every deploy (see lib/server/recipe-sync.ts);
// this script is for sending a file to a deployment without committing it.
// The API validates each recipe, copies images, files it under the owner account (OWNER_EMAIL),
// and skips any post already saved, so running this again only adds what's new.
//
//   node scripts/import-recipes.mjs [file] [--url https://...] [--dry-run]
//
// The key is read from RECIPE_INGEST_KEY, else .secrets/recipe_ingest_key.

import { readFileSync, writeFileSync } from "node:fs";
import { fileEntries, toApiRecipe } from "../lib/server/recipe-file.ts";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args.splice(i, i + 1 < args.length && !args[i + 1].startsWith("--") ? 2 : 1)[1] ?? true;
};
const dryRun = Boolean(flag("--dry-run"));
const baseUrl = (flag("--url") ?? "https://preview-mlrg--recipe-box.amplify.app").replace(/\/$/, "");
const file = args[0] ?? "data/recipes.json";

const exportData = JSON.parse(readFileSync(file, "utf8"));
const recipes = fileEntries(exportData);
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
