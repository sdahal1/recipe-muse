"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Header, RequireOwner } from "@/components/auth";
import { backend } from "@/lib/backend";
import { imageUrl, type Recipe } from "@/lib/types";

type GroupBy = "meal_type" | "cuisine" | "tag" | "source" | "none";

const GROUP_LABELS: Record<GroupBy, string> = {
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
  const [groupBy, setGroupBy] = useState<GroupBy>("meal_type");
  const [tagFilter, setTagFilter] = useState<string | null>(null);

  useEffect(() => {
    backend()
      .from("recipes")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) setError("Couldn't load your recipes. Refresh to try again.");
        else setRecipes((data ?? []) as Recipe[]);
      });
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
      const haystack = [r.name, r.description, r.cuisine, r.meal_type, r.author, ...r.tags, ...r.ingredients]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [recipes, search, tagFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, Recipe[]>();
    const add = (key: string, r: Recipe) => map.set(key, [...(map.get(key) ?? []), r]);
    for (const r of filtered) {
      if (groupBy === "none") add("All recipes", r);
      else if (groupBy === "tag") {
        if (r.tags.length === 0) add("Untagged", r);
        for (const t of r.tags) add(titleCase(t), r);
      } else if (groupBy === "source") add(SOURCE_LABELS[r.source] ?? r.source, r);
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
        <label className="flex items-center gap-2 text-sm text-muted sm:ml-auto">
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

      {groups.map(([group, items]) => (
        <section key={group} className="mt-10">
          <h2 className="mb-4 font-serif text-2xl font-semibold">
            {group} <span className="text-base font-normal text-muted">({items.length})</span>
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((r) => (
              <RecipeCard key={`${group}-${r.id}`} recipe={r} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

function RecipeCard({ recipe: r }: { recipe: Recipe }) {
  const total = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
  return (
    <Link
      href={`/recipes/${r.id}`}
      className="group overflow-hidden rounded-2xl border border-line bg-paper shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="aspect-[4/3] bg-line/50">
        {r.image_keys[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(r.image_keys[0])} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center font-serif text-4xl text-muted/40">
            {r.name.slice(0, 1)}
          </div>
        )}
      </div>
      <div className="p-4">
        <h3 className="font-serif text-lg font-semibold leading-snug group-hover:text-tomato">{r.name}</h3>
        <p className="mt-1 text-xs text-muted">
          {[SOURCE_LABELS[r.source], r.author, total ? `${total} min` : null].filter(Boolean).join(" · ")}
        </p>
        {r.tags.length > 0 && (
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
