export type RecipeSource = "manual" | "instagram" | "facebook" | "other";

export interface Nutrition {
  serving_size?: string | null;
  calories?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  saturated_fat_g?: number | null;
  fiber_g?: number | null;
  sugar_g?: number | null;
  sodium_mg?: number | null;
  cholesterol_mg?: number | null;
  /** true when the numbers were estimated rather than copied from the post. */
  estimated?: boolean | null;
}

export interface Recipe {
  id: number;
  name: string;
  description: string | null;
  source: RecipeSource;
  source_url: string | null;
  author: string | null;
  image_keys: string[];
  ingredients: string[];
  instructions: string[];
  servings: string | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  meal_type: string | null;
  category: string | null;
  cuisine: string | null;
  tags: string[];
  nutrition: Nutrition | null;
  notes: string | null;
  caption: string | null;
  created_at: string;
  updated_at: string;
}

/** The columns a signed-in user may write (owner_id and timestamps are set by the database). */
export type RecipeInput = Omit<Recipe, "id" | "created_at" | "updated_at">;

export const MEAL_TYPES = [
  "breakfast",
  "lunch",
  "dinner",
  "appetizer",
  "side",
  "snack",
  "dessert",
  "drink",
  "sauce",
  "other",
] as const;

export const NUTRITION_FIELDS: { key: keyof Nutrition; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "saturated_fat_g", label: "Saturated fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
  { key: "cholesterol_mg", label: "Cholesterol", unit: "mg" },
];

/** A path like "/recipe-images/soup.jpg" is served by the site; anything else is a storage key. */
export function imageUrl(key: string) {
  return key.startsWith("/") ? key : `/api/images/${encodeURIComponent(key)}`;
}
