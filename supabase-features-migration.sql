-- Run in Supabase SQL Editor on an existing project to add wish lists, draws, and exchange details.
create table if not exists public.wishlists (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 wishes text not null default '' check(length(wishes) <= 5000),
 updated_at timestamptz not null default now()
);
create table if not exists public.secret_assignments (
 christmas_year int not null check(christmas_year between 2026 and 2100),
 giver_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 primary key(christmas_year, giver_id),
 unique(christmas_year, recipient_id),
 check(giver_id <> recipient_id)
);
create table if not exists public.exchange_details (
 christmas_year int primary key check(christmas_year between 2026 and 2100),
 event_date date not null,
 min_price numeric(10,2) not null check(min_price >= 0),
 max_price numeric(10,2) not null check(max_price >= min_price),
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now()
);
create or replace function public.create_secret_draw(p_year int) returns int
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_count int; v_offset int; v_index int;
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 perform pg_catalog.pg_advisory_xact_lock(74621,p_year);
 select array_agg(id order by random()) into v_ids
 from public.profiles where status='approved' and requested_year=p_year;
 v_count := coalesce(array_length(v_ids,1),0);
 if v_count < 2 then raise exception 'At least two approved members are required for this year'; end if;
 delete from public.secret_assignments where christmas_year=p_year;
 v_offset := 1 + floor(random() * (v_count - 1))::int;
 for v_index in 1..v_count loop
  insert into public.secret_assignments(christmas_year,giver_id,recipient_id,created_by)
  values(p_year,v_ids[v_index],v_ids[((v_index - 1 + v_offset) % v_count) + 1],auth.uid());
 end loop;
 return v_count;
end $$;
create or replace function public.my_secret_assignment(p_year int) returns text
language plpgsql security definer set search_path = '' as $$
declare v_recipient text;
begin
 if not public.is_approved() then raise exception 'Approval required'; end if;
 select recipient.display_name into v_recipient
 from public.secret_assignments assignment
 join public.profiles recipient on recipient.id=assignment.recipient_id
 where assignment.christmas_year=p_year and assignment.giver_id=auth.uid();
 if v_recipient is null then raise exception 'No draw is available for this year'; end if;
 return v_recipient;
end $$;
create or replace function public.reset_secret_draw(p_year int) returns int
language plpgsql security definer set search_path = '' as $$
declare v_deleted int;
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 delete from public.secret_assignments where christmas_year=p_year;
 get diagnostics v_deleted = row_count;
 return v_deleted;
end $$;
create or replace function public.save_exchange_details(
 p_year int,p_date date,p_min_price numeric,p_max_price numeric
) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 if p_year not between 2026 and 2100 or p_date is null or
    p_min_price is null or p_max_price is null or
    p_min_price < 0 or p_max_price < p_min_price then
  raise exception 'Invalid exchange date or price range';
 end if;
 insert into public.exchange_details(christmas_year,event_date,min_price,max_price,updated_by)
 values(p_year,p_date,p_min_price,p_max_price,auth.uid())
 on conflict(christmas_year) do update set
  event_date=excluded.event_date,
  min_price=excluded.min_price,
  max_price=excluded.max_price,
  updated_by=excluded.updated_by,
  updated_at=now();
end $$;

alter table public.wishlists enable row level security;
alter table public.secret_assignments enable row level security;
alter table public.exchange_details enable row level security;
drop policy if exists "approved members view all wishlists" on public.wishlists;
create policy "approved members view all wishlists" on public.wishlists for select to authenticated
 using(public.is_approved());
drop policy if exists "members create own wishlist" on public.wishlists;
create policy "members create own wishlist" on public.wishlists for insert to authenticated
 with check(public.is_approved() and user_id=auth.uid());
drop policy if exists "members update own wishlist" on public.wishlists;
create policy "members update own wishlist" on public.wishlists for update to authenticated
 using(public.is_approved() and user_id=auth.uid())
 with check(public.is_approved() and user_id=auth.uid());
drop policy if exists "members see only own draw and owner sees all" on public.secret_assignments;
create policy "members see only own draw and owner sees all" on public.secret_assignments for select to authenticated
 using(public.is_approved() and (giver_id=auth.uid() or public.is_owner()));
drop policy if exists "approved members view exchange details" on public.exchange_details;
create policy "approved members view exchange details" on public.exchange_details for select to authenticated
 using(public.is_approved());

revoke all on function public.create_secret_draw(int),public.my_secret_assignment(int),public.reset_secret_draw(int) from public;
grant execute on function public.create_secret_draw(int),public.my_secret_assignment(int),public.reset_secret_draw(int) to authenticated;
revoke all on function public.save_exchange_details(int,date,numeric,numeric) from public;
grant execute on function public.save_exchange_details(int,date,numeric,numeric) to authenticated;
revoke all on public.wishlists from anon,authenticated;
revoke all on public.secret_assignments from anon,authenticated;
revoke all on public.exchange_details from anon,authenticated;
grant select,insert,update on public.wishlists to authenticated;
grant select on public.secret_assignments,public.exchange_details to authenticated;
