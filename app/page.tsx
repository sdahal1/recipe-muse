"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Header, RequireOwner } from "@/components/auth";
import { IngredientInput } from "@/components/ingredient-input";
import { matchRecipes, type IngredientMatch } from "@/lib/ingredient-match";
import { backend } from "@/lib/backend";
import { imageUrl, type Recipe } from "@/lib/types";

type GroupBy = "category" | "meal_type" | "cuisine" | "tag" | "source" | "none";

const GROUP_LABELS: Record<GroupBy, string> = {
  category: "Category",
  meal_type: "Meal type",
  cuisine: "Cuisine",
  tag: "Tag",
  source: "Where it came from",
  none: "No grouping",
};

const SOURCE_LABELS: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  manual: "Added by hand",
  other: "Other",
};

const STRIPES = ["#c2410c", "#5f7a61", "#b45309", "#7c5c8a", "#2f6f8f", "#a16207", "#9f1239", "#3f6212"];

/** A steady color per category, so a group's cards share a stripe. */
function stripeColor(key: string) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return STRIPES[h % STRIPES.length];
}

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function Home() {
  return (
    <RequireOwner>
      <Header>
        <Link href="/recipes/new" className="btn">+ Add recipe</Link>
      </Header>
      <RecipeList />
    </RequireOwner>
  );
}

function RecipeList() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [have, setHave] = useState<string[]>([]);

  const [syncNote, setSyncNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      backend()
        .from("recipes")
        .select("*")
        .order("created_at", { ascending: false })
        .then(({ data, error }) => {
          if (cancelled) return;
          if (error) setError("Couldn't load your recipes. Refresh to try again.");
          else setRecipes((data ?? []) as Recipe[]);
        });
    load();
    // Pick up anything new in this deployment's recipes.json, then reload if it changed.
    fetch("/api/sync", { method: "POST" })
      .then((res) => res.json())
      .then((r) => {
        if (cancelled || r.status !== "ok") return;
        const parts = [
          r.added && `${r.added} new`,
          r.updated && `${r.updated} updated`,
          r.removed && `${r.removed} removed`,
        ].filter(Boolean);
        if (parts.length) {
          setSyncNote(`Updated from recipes.json: ${parts.join(", ")}.`);
          load();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes ?? []) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [recipes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (recipes ?? []).filter((r) => {
      if (tagFilter && !r.tags.includes(tagFilter)) return false;
      if (!q) return true;
      const haystack = [r.name, r.description, r.category, r.caption, r.cuisine, r.meal_type, r.author, ...r.tags, ...r.ingredients]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [recipes, search, tagFilter]);

  const matches = useMemo(() => (have.length ? matchRecipes(filtered, have) : []), [filtered, have]);

  const groups = useMemo(() => {
    const map = new Map<string, Recipe[]>();
    const add = (key: string, r: Recipe) => map.set(key, [...(map.get(key) ?? []), r]);
    for (const r of filtered) {
      if (groupBy === "none") add("All recipes", r);
      else if (groupBy === "tag") {
        if (r.tags.length === 0) add("Untagged", r);
        for (const t of r.tags) add(titleCase(t), r);
      } else if (groupBy === "source") add(SOURCE_LABELS[r.source] ?? r.source, r);
      else if (groupBy === "category") add(r.category || "Uncategorized", r);
      else add(r[groupBy] ? titleCase(r[groupBy]!) : "Uncategorized", r);
    }
    return [...map.entries()].sort(([a], [b]) =>
      a === "Uncategorized" || a === "Untagged" ? 1 : b === "Uncategorized" || b === "Untagged" ? -1 : a.localeCompare(b),
    );
  }, [filtered, groupBy]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          className="input sm:max-w-md"
          placeholder="Search recipes, ingredients, tags…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search recipes"
        />
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-muted sm:ml-auto">
          Group by
          <select
            className="input w-auto py-1.5"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as GroupBy)}
          >
            {Object.entries(GROUP_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3">
        <IngredientInput value={have} onChange={setHave} />
      </div>

      {allTags.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {allTags.slice(0, 24).map((t) => (
            <button
              key={t}
              onClick={() => setTagFilter(tagFilter === t ? null : t)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                tagFilter === t ? "border-tomato bg-tomato text-white" : "border-line bg-paper text-muted hover:border-tomato"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {syncNote && <p className="mt-4 rounded-lg bg-sage/10 px-3 py-2 text-sm text-sage">{syncNote}</p>}
      {error && <p className="mt-8 text-tomato">{error}</p>}
      {recipes === null && !error && <p className="mt-8 text-muted">Loading recipes…</p>}
      {recipes?.length === 0 && (
        <div className="mt-16 text-center">
          <p className="font-serif text-2xl">No recipes yet</p>
          <p className="mt-2 text-muted">Add one by hand, or ask Muse to send your saved recipe posts.</p>
          <Link href="/recipes/new" className="btn mt-6">+ Add your first recipe</Link>
        </div>
      )}
      {recipes && recipes.length > 0 && filtered.length === 0 && (
        <p className="mt-8 text-muted">Nothing matches that search.</p>
      )}

      {have.length > 0 && recipes && recipes.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-1 font-serif text-2xl font-semibold">Best matches</h2>
          <p className="mb-4 text-sm text-muted">
            Ranked by how many of your ingredients each recipe uses, then by how little else you&apos;d need.
            Salt, pepper, oil and water aren&apos;t counted as missing. Recipes without an ingredient list are matched on
            their caption and listed after the rest.
          </p>
          {matches.length === 0 ? (
            <p className="text-muted">No recipe uses {have.length === 1 ? "that ingredient" : "any of those ingredients"}.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
              {matches.map((m) => (
                <RecipeCard key={m.recipe.id} recipe={m.recipe} match={m} haveCount={have.length} />
              ))}
            </div>
          )}
        </section>
      )}

      {have.length === 0 && groups.map(([group, items]) => (
        <section key={group} className={groupBy === "none" ? "mt-8" : "mt-10"}>
          {groupBy !== "none" && (
            <h2 className="mb-4 font-serif text-2xl font-semibold">
              {group} <span className="text-base font-normal text-muted">({items.length})</span>
            </h2>
          )}
          <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
            {items.map((r) => (
              <RecipeCard key={`${group}-${r.id}`} recipe={r} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

function RecipeCard({ recipe: r, match, haveCount }: { recipe: Recipe; match?: IngredientMatch; haveCount?: number }) {
  const total = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
  return (
    <Link
      href={`/recipes/${r.id}`}
      className="group overflow-hidden rounded-2xl border border-line bg-paper shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      {r.image_keys[0] ? (
        <div className="aspect-[4/3] bg-line/50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl(r.image_keys[0])} alt="" className="h-full w-full object-cover" loading="lazy" />
        </div>
      ) : (
        <div className="h-1.5" style={{ background: stripeColor(r.category ?? r.meal_type ?? "") }} />
      )}
      <div className="p-4">
        {r.category && (
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">{r.category}</p>
        )}
        <h3 className="font-serif text-lg font-semibold leading-snug group-hover:text-tomato">{r.name}</h3>
        <p className="mt-1 text-xs text-muted">
          {[SOURCE_LABELS[r.source], r.author, total ? `${total} min` : null].filter(Boolean).join(" · ")}
        </p>
        {!match && r.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{r.description}</p>}
        {!match && r.ingredients.length === 0 && (
          <p className="mt-2 text-[11px] uppercase tracking-wide text-muted/70">Caption only</p>
        )}
        {match && <MatchSummary match={match} haveCount={haveCount ?? 0} />}
        {!match && r.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {r.tags.slice(0, 4).map((t) => (
              <span key={t} className="rounded-full bg-cream px-2 py-0.5 text-[11px] text-muted">{t}</span>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}

function MatchSummary({ match: m, haveCount }: { match: IngredientMatch; haveCount: number }) {
  const pct = m.coverage === null ? null : Math.round(m.coverage * 100);
  return (
    <div className="mt-3 space-y-2 text-xs">
      {pct !== null && (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-sage" style={{ width: `${pct}%` }} />
          </div>
          <span className="shrink-0 text-muted">{pct}% on hand</span>
        </div>
      )}
      <p>
        <span className="font-medium text-sage">
          Uses {m.matched.length} of your {haveCount}:
        </span>{" "}
        {m.matched.join(", ")}
      </p>
      {m.coverage === null ? (
        <p className="text-muted">Found in the post&apos;s caption; ingredients aren&apos;t listed yet.</p>
      ) : m.missing.length === 0 ? (
        <p className="font-medium text-sage">You have everything else.</p>
      ) : (
        <p className="text-muted" title={m.missing.join("\n")}>
          Still need {m.missing.length}: {m.missing.slice(0, 3).join("; ")}
          {m.missing.length > 3 ? "…" : ""}
        </p>
      )}
    </div>
  );
}
