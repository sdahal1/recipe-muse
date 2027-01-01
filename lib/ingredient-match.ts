// Ranks recipes by how well they match a list of ingredients the user has.
// Matching is by whole words after light normalization, so "egg" matches "2 large eggs"
// but not "eggplant", and "chicken breast" matches "1 lb boneless chicken breasts".

import type { Recipe } from "./types";

/** Different names for the same ingredient. Each group matches any of its members. */
const SYNONYMS: string[][] = [
  ["scallion", "green onion", "spring onion"],
  ["cilantro", "coriander"],
  ["chickpea", "garbanzo"],
  ["bell pepper", "capsicum"],
  ["zucchini", "courgette"],
  ["eggplant", "aubergine"],
  ["shrimp", "prawn"],
  ["ground beef", "minced beef", "beef mince"],
  ["heavy cream", "whipping cream", "double cream"],
  ["powdered sugar", "icing sugar", "confectioners sugar"],
  ["cornstarch", "corn starch", "cornflour"],
];

/** Lines that are only these don't count as "missing": most kitchens have them. */
const STAPLES = new Set(["salt", "pepper", "black pepper", "water", "oil", "olive oil", "vegetable oil", "ice"]);

function stem(word: string) {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y"; // berries -> berry
  if (word.length > 4 && /(oes|ches|shes|sses)$/.test(word)) return word.slice(0, -2); // tomatoes -> tomato
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1); // eggs -> egg
  return word;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // jalapeño -> jalapeno
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(stem);
}

/** True when every word of `phrase` appears, in order and next to each other, in `line`. */
function containsPhrase(line: string[], phrase: string[]) {
  if (phrase.length === 0) return false;
  outer: for (let i = 0; i + phrase.length <= line.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (line[i + j] !== phrase[j]) continue outer;
    return true;
  }
  return false;
}

/** The spellings to try for one thing the user typed: itself plus its synonyms. */
function variants(query: string): string[][] {
  const q = tokens(query).join(" ");
  const group = SYNONYMS.find((g) => g.some((s) => tokens(s).join(" ") === q));
  return (group ?? [query]).map(tokens);
}

/** Words that describe an amount or preparation, ignored when deciding if a line is a staple. */
const FILLER = new Set(
  "a an and or of for to taste pinch dash some cup tbsp tsp tablespoon teaspoon frying cooking extra virgin fresh freshly ground kosher sea cold warm hot as needed more flake flaky cracked coarse coarsely fine finely optional drizzle spray splash season little plenty good quality".split(" ").map(stem),
);
const STAPLE_KEYS = new Set([...STAPLES].map((s) => tokens(s).join(" ")));

/** "Salt and pepper to taste", "2 tbsp olive oil", "1 cup water": lines made only of staples. */
function isStaple(words: string[]) {
  const rest = words.filter((w) => !FILLER.has(w)).join(" ");
  if (!rest) return false;
  return rest.split(" ").every((w, i, all) => STAPLE_KEYS.has(w) || STAPLE_KEYS.has(`${all[i - 1]} ${w}`) || STAPLE_KEYS.has(`${w} ${all[i + 1]}`));
}

export interface IngredientMatch {
  recipe: Recipe;
  /** What the user typed that this recipe uses. */
  matched: string[];
  /** Recipe ingredient lines none of the user's ingredients cover (staples left out). */
  missing: string[];
  /** Share of the recipe's non-staple ingredients the user has, 0..1; null when it has no ingredient list. */
  coverage: number | null;
}

export function parseIngredientList(input: string): string[] {
  return [...new Set(input.split(/[,;\n]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
}

/** Recipes that use at least one of `have`, best match first. */
export function matchRecipes(recipes: Recipe[], have: string[]): IngredientMatch[] {
  const wanted = have.map((h) => ({ label: h, variants: variants(h) })).filter((w) => w.variants.some((v) => v.length));
  if (wanted.length === 0) return [];

  const results: IngredientMatch[] = [];
  for (const recipe of recipes) {
    // A recipe with no ingredient list yet is matched on its caption, as one block of text.
    const captionOnly = recipe.ingredients.length === 0;
    const lines = (captionOnly ? [recipe.caption ?? "", recipe.name] : recipe.ingredients).map((text) => ({
      text,
      words: tokens(text),
    }));
    const matched = new Set<string>();
    const covered = new Set<number>();
    for (const w of wanted) {
      lines.forEach((line, i) => {
        if (w.variants.some((v) => containsPhrase(line.words, v))) {
          matched.add(w.label);
          covered.add(i);
        }
      });
    }
    if (matched.size === 0) continue;

    if (captionOnly) {
      results.push({ recipe, matched: wanted.map((w) => w.label).filter((l) => matched.has(l)), missing: [], coverage: null });
      continue;
    }
    // "Salmon:" or "For the sauce:" is a heading, not an ingredient.
    const isHeading = (text: string) => /:\s*$/.test(text.trim()) || /^for the\b/i.test(text.trim());
    const counted = lines
      .map((l, i) => ({ ...l, i }))
      .filter((l) => covered.has(l.i) || (!isStaple(l.words) && !isHeading(l.text)));
    const missing = counted.filter((l) => !covered.has(l.i)).map((l) => l.text);
    const coverage = counted.length ? (counted.length - missing.length) / counted.length : 0;
    results.push({ recipe, matched: wanted.map((w) => w.label).filter((l) => matched.has(l)), missing, coverage });
  }

  // Most of your ingredients used first; then the recipe you're closest to making; then fewest missing.
  // Recipes with a real ingredient list come before caption-only matches.
  return results.sort(
    (a, b) =>
      b.matched.length - a.matched.length ||
      Number(a.coverage === null) - Number(b.coverage === null) ||
      (b.coverage ?? 0) - (a.coverage ?? 0) ||
      a.missing.length - b.missing.length,
  );
}
