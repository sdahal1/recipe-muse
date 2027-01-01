"use client";

import { use, useEffect, useState } from "react";
import { Header, RequireOwner } from "@/components/auth";
import { RecipeForm } from "@/components/recipe-form";
import { backend } from "@/lib/backend";
import type { Recipe } from "@/lib/types";

export default function EditRecipePage({ params }: PageProps<"/recipes/[id]/edit">) {
  const { id } = use(params);
  return (
    <RequireOwner>
      <Header />
      <EditForm id={id} />
    </RequireOwner>
  );
}

function EditForm({ id }: { id: string }) {
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined);
  useEffect(() => {
    backend()
      .from("recipes")
      .select("*")
      .eq("id", Number(id))
      .maybeSingle()
      .then(({ data }) => setRecipe((data as Recipe) ?? null));
  }, [id]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="mb-6 font-serif text-3xl font-semibold">Edit recipe</h1>
      {recipe === undefined && <p className="text-muted">Loading…</p>}
      {recipe === null && <p>Recipe not found.</p>}
      {recipe && <RecipeForm recipe={recipe} />}
    </main>
  );
}
