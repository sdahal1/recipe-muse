"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";
import { imageUrl, MEAL_TYPES, NUTRITION_FIELDS, type Nutrition, type Recipe, type RecipeInput } from "@/lib/types";

/** Shrinks a photo to at most 2000px and re-encodes it as JPEG, to stay under the 6 MB request cap. */
async function shrink(file: File): Promise<Blob> {
  if (file.size < 1.5 * 1024 * 1024 || file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

const lines = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;
const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : Number(s);
};

export function RecipeForm({ recipe }: { recipe?: Recipe }) {
  const router = useRouter();
  const [imageKeys, setImageKeys] = useState<string[]>(recipe?.image_keys ?? []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState<string[]>([]);

  useEffect(() => {
    backend()
      .from("recipes")
      .select("category")
      .not("category", "is", null)
      .then(({ data }) =>
        setCategories([...new Set((data ?? []).map((r: { category: string }) => r.category))].sort()),
      );
  }, []);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setError("");
    for (const file of [...files].slice(0, 10 - imageKeys.length)) {
      const body = new FormData();
      body.append("file", await shrink(file), file.name);
      const res = await fetch("/api/uploads", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (res.ok) setImageKeys((keys) => [...keys, json.key]);
      else setError(json.message ?? "An image didn't upload.");
    }
    setUploading(false);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const nutrition: Nutrition = { serving_size: text(f.get("serving_size")), estimated: f.get("estimated") === "on" };
    for (const { key } of NUTRITION_FIELDS) (nutrition as Record<string, unknown>)[key] = num(f.get(key));
    const hasNutrition = NUTRITION_FIELDS.some(({ key }) => nutrition[key] !== null) || nutrition.serving_size;

    const row: RecipeInput = {
      name: String(f.get("name")).trim(),
      description: text(f.get("description")),
      source: (recipe?.source ?? "manual") as RecipeInput["source"],
      source_url: text(f.get("source_url")),
      author: text(f.get("author")),
      image_keys: imageKeys,
      ingredients: lines(f.get("ingredients")),
      instructions: lines(f.get("instructions")),
      servings: text(f.get("servings")),
      prep_minutes: num(f.get("prep_minutes")),
      cook_minutes: num(f.get("cook_minutes")),
      meal_type: text(f.get("meal_type")),
      category: text(f.get("category")),
      cuisine: text(f.get("cuisine")),
      tags: [...new Set(String(f.get("tags") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))],
      nutrition: hasNutrition ? nutrition : null,
      notes: text(f.get("notes")),
      caption: text(f.get("caption")),
    };

    setSaving(true);
    setError("");
    const db = backend().from("recipes");
    const { data, error } = recipe
      ? await db.update({ ...row, updated_at: new Date().toISOString() }).eq("id", recipe.id).select("id").single()
      : await db.insert(row).select("id").single();
    setSaving(false);
    if (error) {
      setError(error.code === "WRITE_CONFLICT" ? "A recipe with that source link is already saved." : "Couldn't save the recipe. Try again.");
      return;
    }
    router.replace(`/recipes/${(data as { id: number }).id}`);
  }

  const n = recipe?.nutrition ?? {};

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="name">Name *</label>
          <input className="input" id="name" name="name" required maxLength={300} defaultValue={recipe?.name} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="description">Description</label>
          <textarea className="input" id="description" name="description" rows={2} defaultValue={recipe?.description ?? ""} />
        </div>
        <div>
          <label className="label" htmlFor="meal_type">Meal type</label>
          <select className="input" id="meal_type" name="meal_type" defaultValue={recipe?.meal_type ?? ""}>
            <option value="">—</option>
            {MEAL_TYPES.map((m) => (
              <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cuisine">Cuisine</label>
          <input className="input" id="cuisine" name="cuisine" placeholder="Italian, Thai…" defaultValue={recipe?.cuisine ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="category">Category</label>
          <input className="input" id="category" name="category" list="category-options" placeholder="Chicken mains, Soups & stews…" defaultValue={recipe?.category ?? ""} />
          <datalist id="category-options">
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="tags">Tags</label>
          <input className="input" id="tags" name="tags" placeholder="chicken, quick, air fryer" defaultValue={recipe?.tags.join(", ")} />
        </div>
        <div className="grid grid-cols-3 gap-3 sm:col-span-2">
          <div>
            <label className="label" htmlFor="servings">Servings</label>
            <input className="input" id="servings" name="servings" defaultValue={recipe?.servings ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="prep_minutes">Prep (min)</label>
            <input className="input" id="prep_minutes" name="prep_minutes" type="number" min={0} defaultValue={recipe?.prep_minutes ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="cook_minutes">Cook (min)</label>
            <input className="input" id="cook_minutes" name="cook_minutes" type="number" min={0} defaultValue={recipe?.cook_minutes ?? ""} />
          </div>
        </div>
      </section>

      <section>
        <p className="label">Photos</p>
        <div className="flex flex-wrap gap-3">
          {imageKeys.map((k) => (
            <div key={k} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(k)} alt="" className="h-24 w-24 rounded-lg border border-line object-cover" />
              <button
                type="button"
                onClick={() => setImageKeys(imageKeys.filter((x) => x !== k))}
                className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-ink text-xs text-white"
                aria-label="Remove photo"
              >
                ×
              </button>
            </div>
          ))}
          {imageKeys.length < 10 && (
            <label className="flex h-24 w-24 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-line text-center text-xs text-muted hover:border-tomato">
              {uploading ? "Uploading…" : "+ Add photos"}
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} disabled={uploading} />
            </label>
          )}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="ingredients">Ingredients <span className="font-normal text-muted">(one per line)</span></label>
          <textarea className="input font-mono text-sm" id="ingredients" name="ingredients" rows={10} defaultValue={recipe?.ingredients.join("\n")} />
        </div>
        <div>
          <label className="label" htmlFor="instructions">Instructions <span className="font-normal text-muted">(one step per line)</span></label>
          <textarea className="input text-sm" id="instructions" name="instructions" rows={10} defaultValue={recipe?.instructions.join("\n")} />
        </div>
      </section>

      <section>
        <p className="label">Nutrition facts <span className="font-normal text-muted">(per serving, optional)</span></p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="col-span-2">
            <label className="text-xs text-muted" htmlFor="serving_size">Serving size</label>
            <input className="input" id="serving_size" name="serving_size" defaultValue={n.serving_size ?? ""} />
          </div>
          {NUTRITION_FIELDS.map((field) => (
            <div key={field.key}>
              <label className="text-xs text-muted" htmlFor={field.key}>{field.label}{field.unit ? ` (${field.unit})` : ""}</label>
              <input className="input" id={field.key} name={field.key} type="number" min={0} step="any" defaultValue={(n[field.key] as number | null) ?? ""} />
            </div>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" name="estimated" className="accent-tomato" defaultChecked={!!n.estimated} /> These numbers are estimates
        </label>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="source_url">Link to the original</label>
          <input className="input" id="source_url" name="source_url" type="url" defaultValue={recipe?.source_url ?? ""} />
        </div>
        <div>
          <label className="label" htmlFor="author">Creator</label>
          <input className="input" id="author" name="author" placeholder="@handle" defaultValue={recipe?.author ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="notes">Notes</label>
          <textarea className="input" id="notes" name="notes" rows={3} defaultValue={recipe?.notes ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="caption">Original caption</label>
          <textarea className="input text-sm" id="caption" name="caption" rows={3} defaultValue={recipe?.caption ?? ""} />
        </div>
      </section>

      {error && <p className="text-tomato">{error}</p>}
      <div className="flex gap-3">
        <button className="btn" disabled={saving || uploading}>{saving ? "Saving…" : recipe ? "Save changes" : "Add recipe"}</button>
        <button type="button" className="btn-ghost" onClick={() => router.back()}>Cancel</button>
      </div>
    </form>
  );
}
