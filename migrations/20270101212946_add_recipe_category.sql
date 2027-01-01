-- add recipe category
-- category: a cook-facing group such as "Chicken mains" or "Soups & stews".
-- caption:  the recipe text as it appeared in the post, kept as-is when it hasn't been split
--           into ingredients and instructions yet.
alter table public.recipes add column category text;
alter table public.recipes add column caption text;

create index recipes_owner_category_idx on public.recipes (owner_id, category);

grant insert (category, caption), update (category, caption) on public.recipes to authenticated;
