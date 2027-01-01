"use client";

import { Header, RequireOwner } from "@/components/auth";
import { RecipeForm } from "@/components/recipe-form";

export default function NewRecipePage() {
  return (
    <RequireOwner>
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-6 font-serif text-3xl font-semibold">Add a recipe</h1>
        <RecipeForm />
      </main>
    </RequireOwner>
  );
}
