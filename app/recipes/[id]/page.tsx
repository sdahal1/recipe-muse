"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { Header, RequireOwner } from "@/components/auth";
import { backend } from "@/lib/backend";
import { imageUrl, NUTRITION_FIELDS, type Recipe } from "@/lib/types";

export default function RecipePage({ params }: PageProps<"/recipes/[id]">) {
  const { id } = use(params);
  return (
    <RequireOwner>
      <RecipeView id={id} />
    </RequireOwner>
  );
}

function RecipeView({ id }: { id: string }) {
  const router = useRouter();
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined);
  const [activeImage, setActiveImage] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());

  useEffect(() => {
    backend()
      .from("recipes")
      .select("*")
      .eq("id", Number(id))
      .maybeSingle()
      .then(({ data }) => setRecipe((data as Recipe) ?? null));
  }, [id]);

  async function remove() {
    if (!recipe || !confirm(`Delete "${recipe.name}"? This can't be undone.`)) return;
    const { error } = await backend().from("recipes").delete().eq("id", recipe.id).select();
    if (error) alert("Couldn't delete it. Try again.");
    else router.replace("/");
  }

  if (recipe === undefined) return <p className="p-10 text-center text-muted">Loading…</p>;
  if (recipe === null) {
    return (
      <>
        <Header />
        <p className="p-10 text-center">
          Recipe not found. <Link href="/" className="text-tomato underline">Back to all recipes</Link>
        </p>
      </>
    );
  }

  const r = recipe;
  const n = r.nutrition;
  const hasNutrition = n && NUTRITION_FIELDS.some((f) => n[f.key] !== null && n[f.key] !== undefined);

  return (
    <>
      <Header>
        <Link href={`/recipes/${r.id}/edit`} className="btn-ghost">Edit</Link>
        <button onClick={remove} className="btn-ghost hover:border-tomato">Delete</button>
      </Header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Link href="/" className="text-sm text-muted hover:text-tomato">← All recipes</Link>
        <div className="mt-4 grid gap-8 md:grid-cols-[1.1fr_1fr]">
          <div>
            {r.image_keys.length > 0 ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl(r.image_keys[activeImage])}
                  alt={r.name}
                  className="aspect-square w-full rounded-2xl border border-line object-cover"
                />
                {r.image_keys.length > 1 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto">
                    {r.image_keys.map((k, i) => (
                      <button key={k} onClick={() => setActiveImage(i)} className={`shrink-0 rounded-lg border-2 ${i === activeImage ? "border-tomato" : "border-transparent"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imageUrl(k)} alt="" className="h-16 w-16 rounded-md object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex aspect-square items-center justify-center rounded-2xl border border-line bg-line/40 font-serif text-7xl text-muted/40">
                {r.name.slice(0, 1)}
              </div>
            )}
          </div>

          <div>
            <h1 className="font-serif text-4xl font-semibold leading-tight">{r.name}</h1>
            {r.description && <p className="mt-3 text-muted">{r.description}</p>}
            <dl className="mt-5 grid grid-cols-3 gap-3 text-sm">
              {[
                ["Servings", r.servings],
                ["Prep", r.prep_minutes != null ? `${r.prep_minutes} min` : null],
                ["Cook", r.cook_minutes != null ? `${r.cook_minutes} min` : null],
                ["Category", r.category],
                ["Meal", r.meal_type],
                ["Cuisine", r.cuisine],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-line bg-paper p-3">
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className={`font-medium ${k === "Meal" || k === "Cuisine" ? "capitalize" : ""}`}>{v}</dd>
                  </div>
                ))}
            </dl>
            {r.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {r.tags.map((t) => (
                  <span key={t} className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-xs text-muted">{t}</span>
                ))}
              </div>
            )}
            {r.source_url && (
              <p className="mt-4 text-sm">
                <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-tomato underline">
                  View the original post{r.author ? ` by ${r.author}` : ""}
                </a>
              </p>
            )}
          </div>
        </div>

        <div className="mt-10 grid gap-10 md:grid-cols-[1fr_1.4fr]">
          <section>
            <h2 className="mb-3 font-serif text-2xl font-semibold">Ingredients</h2>
            {r.ingredients.length === 0 ? (
              <p className="text-muted">None listed.</p>
            ) : (
              <ul className="space-y-2">
                {r.ingredients.map((line, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 accent-tomato"
                        checked={checked.has(i)}
                        onChange={() => {
                          const next = new Set(checked);
                          if (next.has(i)) next.delete(i);
                          else next.add(i);
                          setChecked(next);
                        }}
                      />
                      <span className={checked.has(i) ? "text-muted line-through" : ""}>{line}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-3 font-serif text-2xl font-semibold">Instructions</h2>
            {r.instructions.length === 0 ? (
              <p className="text-muted">None listed.</p>
            ) : (
              <ol className="space-y-4">
                {r.instructions.map((step, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-tomato text-sm font-semibold text-white">{i + 1}</span>
                    <p className="pt-0.5">{step}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {hasNutrition && (
          <section className="mt-10 max-w-md rounded-2xl border border-line bg-paper p-5">
            <h2 className="font-serif text-xl font-semibold">
              Nutrition facts
              {n!.estimated && <span className="ml-2 rounded-full bg-cream px-2 py-0.5 align-middle font-sans text-xs font-normal text-muted">estimated</span>}
            </h2>
            {n!.serving_size && <p className="text-sm text-muted">Per {n!.serving_size}</p>}
            <table className="mt-3 w-full text-sm">
              <tbody>
                {NUTRITION_FIELDS.filter((f) => n![f.key] !== null && n![f.key] !== undefined).map((f) => (
                  <tr key={f.key} className="border-t border-line">
                    <td className="py-1.5">{f.label}</td>
                    <td className="py-1.5 text-right font-medium">{String(n![f.key])}{f.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {r.caption && (
          <section className="mt-10 rounded-2xl border border-line bg-paper p-5">
            <h2 className="mb-2 font-serif text-2xl font-semibold">From the post</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed">{r.caption}</p>
            {r.ingredients.length === 0 && (
              <p className="mt-3 text-xs text-muted">
                Ingredients and steps haven&apos;t been split out of the caption yet. Edit the recipe to add them.
              </p>
            )}
          </section>
        )}

        {r.notes && (
          <section className="mt-10">
            <h2 className="mb-2 font-serif text-2xl font-semibold">Notes</h2>
            <p className="whitespace-pre-line">{r.notes}</p>
          </section>
        )}
      </main>
    </>
  );
}
