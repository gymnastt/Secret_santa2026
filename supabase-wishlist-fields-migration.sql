-- Run in Supabase SQL Editor to add structured wish-list fields to an existing project.
alter table public.wishlists
 add column if not exists favorite_color text not null default '' check(length(favorite_color) <= 100),
 add column if not exists favorite_candy text not null default '' check(length(favorite_candy) <= 100),
 add column if not exists item_urls text not null default '' check(length(item_urls) <= 5000),
 add column if not exists items jsonb not null default '[]'::jsonb check(jsonb_typeof(items) = 'array'),
 add column if not exists notes text not null default '' check(length(notes) <= 5000);

update public.wishlists as wishlist
set items = coalesce((
 select jsonb_agg(jsonb_build_object(
  'url', btrim(entry.url),
  'name', '',
  'price', '',
  'image', ''
 ))
 from regexp_split_to_table(wishlist.item_urls, E'\\r?\\n') as entry(url)
 where btrim(entry.url) <> ''
), '[]'::jsonb)
where wishlist.items = '[]'::jsonb and wishlist.item_urls <> '';
