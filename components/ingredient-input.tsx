"use client";

import { useState, type KeyboardEvent } from "react";
import { parseIngredientList } from "@/lib/ingredient-match";

/** A chip input: type an ingredient and press Enter or comma, or paste a comma-separated list. */
export function IngredientInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");

  function commit(text: string) {
    const added = parseIngredientList(text).filter((i) => !value.includes(i));
    if (added.length) onChange([...value, ...added]);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if ((e.key === "Enter" || e.key === ",") && draft.trim()) {
      e.preventDefault();
      commit(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-paper px-2 py-1.5 focus-within:border-tomato focus-within:ring-2 focus-within:ring-tomato/20">
      {value.map((item) => (
        <span key={item} className="inline-flex items-center gap-1 rounded-full bg-sage px-2.5 py-0.5 text-sm text-white">
          {item}
          <button
            type="button"
            onClick={() => onChange(value.filter((v) => v !== item))}
            className="text-white/80 hover:text-white"
            aria-label={`Remove ${item}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        className="min-w-[12rem] flex-1 bg-transparent px-1 py-0.5 outline-none placeholder:text-muted/70"
        placeholder={value.length ? "Add another…" : "Ingredients you have: chicken, garlic, lemon…"}
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (/[,;\n]/.test(v)) commit(v);
          else setDraft(v);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => draft.trim() && commit(draft)}
        aria-label="Ingredients you have"
      />
      {value.length > 0 && (
        <button type="button" onClick={() => onChange([])} className="px-1 text-xs text-muted hover:text-tomato">
          Clear
        </button>
      )}
    </div>
  );
}
