-- create recipes
-- One row per recipe. Each row belongs to one signed-in owner; RLS keeps it private to them.
-- Rows from Muse are written by the server-side ingest route (service_role), which sets owner_id itself.
create table public.recipes (
  id            bigint generated always as identity primary key,
  owner_id      text not null default auth.uid() references auth."user"(id) on delete cascade,
  name          text not null check (length(name) between 1 and 300),
  description   text,
  source        text not null default 'manual' check (source in ('manual', 'instagram', 'facebook', 'other')),
  source_url    text,
  author        text,                                   -- creator handle or page name from the post
  image_keys    text[] not null default '{}',           -- S3 object keys, served through /api/images
  ingredients   text[] not null default '{}',           -- one line each, e.g. "2 cups flour"
  instructions  text[] not null default '{}',           -- one step each
  servings      text,
  prep_minutes  integer check (prep_minutes >= 0),
  cook_minutes  integer check (cook_minutes >= 0),
  meal_type     text,                                   -- breakfast, lunch, dinner, dessert, snack, drink, side...
  cuisine       text,
  tags          text[] not null default '{}',
  nutrition     jsonb,                                  -- { calories, protein_g, carbs_g, fat_g, ..., estimated }
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- The same saved post can't be added twice for one owner. NULL source_url (manual recipes) never conflicts.
  constraint recipes_owner_source_url_key unique (owner_id, source_url)
);

create index recipes_owner_id_idx on public.recipes (owner_id);
create index recipes_tags_idx on public.recipes using gin (tags);

alter table public.recipes enable row level security;

create policy "recipes_select_own" on public.recipes for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "recipes_insert_own" on public.recipes for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "recipes_update_own" on public.recipes for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "recipes_delete_own" on public.recipes for delete
  to authenticated using ((select auth.uid()) = owner_id);

-- owner_id is left out of the column grants so a signed-in user can't reassign a row.
grant select, delete on public.recipes to authenticated;
grant insert (name, description, source, source_url, author, image_keys, ingredients, instructions,
              servings, prep_minutes, cook_minutes, meal_type, cuisine, tags, nutrition, notes)
  on public.recipes to authenticated;
grant update (name, description, source, source_url, author, image_keys, ingredients, instructions,
              servings, prep_minutes, cook_minutes, meal_type, cuisine, tags, nutrition, notes, updated_at)
  on public.recipes to authenticated;

-- The ingest route writes as service_role (server code only).
grant select, insert, update, delete on public.recipes to service_role;
