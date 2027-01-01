-- track recipe file imports
-- One row per entry of data/recipes.json that has been loaded for an owner, keyed by the
-- entry's own id. It remembers entries the owner deleted (recipe_id goes null), so a later
-- sync doesn't bring them back, and the entry's content hash, so a changed entry can update
-- its recipe. Only server code (service_role) reads or writes it: no grants to app users.
create table public.recipe_imports (
  owner_id     text not null references auth."user"(id) on delete cascade,
  import_id    text not null check (length(import_id) between 1 and 200),
  recipe_id    bigint references public.recipes(id) on delete set null,
  content_hash text not null,
  imported_at  timestamptz not null default now(),
  primary key (owner_id, import_id)
);

create index recipe_imports_recipe_id_idx on public.recipe_imports (recipe_id);

alter table public.recipe_imports enable row level security;

grant select, insert, update, delete on public.recipe_imports to service_role;
