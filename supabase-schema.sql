-- Run once in Supabase SQL Editor. Owner is assigned manually afterward.
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (length(display_name) between 1 and 60),
 email text not null,
 requested_year int not null default 2027 check (requested_year between 2026 and 2100),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 is_owner boolean not null default false,
 created_at timestamptz not null default now()
);
create or replace function public.create_signup_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles(id,display_name,email,requested_year)
 values(new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Member'),60),
 new.email, coalesce(nullif(new.raw_user_meta_data->>'requested_year','')::int,2027));
 return new;
end $$;
drop trigger if exists on_secret_santa_signup on auth.users;
create trigger on_secret_santa_signup after insert on auth.users
for each row execute function public.create_signup_profile();
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and is_owner=true and status='approved');
$$;
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and status='approved');
$$;
create table if not exists public.chats (
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 80),
 christmas_year int not null check(christmas_year between 2026 and 2100),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table if not exists public.chat_members (
 chat_id uuid not null references public.chats(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 last_read_at timestamptz not null default now(), primary key(chat_id,user_id)
);
create table if not exists public.messages (
 id bigint generated always as identity primary key,
 chat_id uuid not null references public.chats(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
body text not null check(length(body) between 1 and 2000), created_at timestamptz not null default now()
);
create table if not exists public.wishlists (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 wishes text not null default '' check(length(wishes) <= 5000),
 favorite_color text not null default '' check(length(favorite_color) <= 100),
 favorite_candy text not null default '' check(length(favorite_candy) <= 100),
 item_urls text not null default '' check(length(item_urls) <= 5000),
 items jsonb not null default '[]'::jsonb check(jsonb_typeof(items) = 'array'),
 notes text not null default '' check(length(notes) <= 5000),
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
create table if not exists public.secret_preassignments (
 christmas_year int not null check(christmas_year between 2026 and 2100),
 giver_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 submitted_at timestamptz not null default now(),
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
create or replace function public.in_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.chat_members where chat_id=p_chat and user_id=(select auth.uid()));
$$;
-- Atomic chat creation; checks every invited person is approved.
create or replace function public.make_chat(p_title text,p_year int,p_members uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_chat uuid; v_ids uuid[];
begin
 if not public.is_approved() then raise exception 'Approval required'; end if;
 if length(trim(p_title)) not between 1 and 80 or p_year not between 2026 and 2100 then raise exception 'Invalid chat'; end if;
 select array_agg(distinct x) into v_ids from unnest(array_append(p_members,auth.uid())) x;
 if coalesce(array_length(v_ids,1),0)<2 or array_length(v_ids,1)>100 then raise exception 'Choose 1 to 99 other members'; end if;
 if (select count(*) from public.profiles where id=any(v_ids) and status='approved') <> array_length(v_ids,1) then raise exception 'All members must be approved'; end if;
 insert into public.chats(title,christmas_year,created_by) values(trim(p_title),p_year,auth.uid()) returning id into v_chat;
 insert into public.chat_members(chat_id,user_id) select v_chat,unnest(v_ids);
 return v_chat;
end $$;
create or replace function public.review_account(p_user uuid,p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 update public.profiles set status=case when p_approve then 'approved' else 'rejected' end
 where id=p_user and status='pending' and is_owner=false;
end $$;
create or replace function public.mark_chat_read(p_chat uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_approved() then raise exception 'Approval required'; end if;
 update public.chat_members set last_read_at=now() where chat_id=p_chat and user_id=auth.uid();
end $$;
create or replace function public.save_my_preassignment(p_year int,p_recipient uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_approved() then raise exception 'Approval required'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 perform pg_catalog.pg_advisory_xact_lock(74621,p_year);
 if exists(select 1 from public.secret_assignments where christmas_year=p_year) then
  raise exception 'The draw has already been finalized';
 end if;
 if not exists(select 1 from public.profiles where id=auth.uid() and status='approved' and requested_year=p_year) then
  raise exception 'You are not participating in this Christmas year';
 end if;
 if p_recipient=auth.uid() or not exists(
  select 1 from public.profiles where id=p_recipient and status='approved' and requested_year=p_year
 ) then raise exception 'Choose another approved member in your Christmas group'; end if;
 insert into public.secret_preassignments(christmas_year,giver_id,recipient_id)
 values(p_year,auth.uid(),p_recipient)
 on conflict(christmas_year,giver_id) do update set
  recipient_id=excluded.recipient_id,
  submitted_at=now();
end $$;
create or replace function public.clear_my_preassignment(p_year int) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_approved() then raise exception 'Approval required'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 perform pg_catalog.pg_advisory_xact_lock(74621,p_year);
 if exists(select 1 from public.secret_assignments where christmas_year=p_year) then
  raise exception 'The draw has already been finalized';
 end if;
 delete from public.secret_preassignments where christmas_year=p_year and giver_id=auth.uid();
end $$;
create or replace function public.create_secret_draw(p_year int) returns int
language plpgsql security definer set search_path = '' as $$
declare
 v_members uuid[];
 v_givers uuid[];
 v_recipients uuid[];
 v_bad int[];
 v_count int;
 v_remaining int;
 v_index int;
 v_i int;
 v_j int;
 v_candidate int;
 v_temp uuid;
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 perform pg_catalog.pg_advisory_xact_lock(74621,p_year);
 if exists(select 1 from public.secret_assignments where christmas_year=p_year) then
  raise exception 'A draw already exists; clear it before creating another';
 end if;
 select array_agg(id order by random()) into v_members
 from public.profiles where status='approved' and requested_year=p_year;
 v_count := coalesce(array_length(v_members,1),0);
 if v_count < 2 then raise exception 'At least two approved members are required for this year'; end if;
 if exists(
  select 1 from public.secret_preassignments pre
  where pre.christmas_year=p_year and (
   not exists(select 1 from public.profiles g where g.id=pre.giver_id and g.status='approved' and g.requested_year=p_year)
   or not exists(select 1 from public.profiles r where r.id=pre.recipient_id and r.status='approved' and r.requested_year=p_year)
  )
 ) then raise exception 'A pre-drawn match is no longer valid; ask the participant to update it'; end if;
 insert into public.secret_assignments(christmas_year,giver_id,recipient_id,created_by)
 select p_year,giver_id,recipient_id,auth.uid()
 from public.secret_preassignments where christmas_year=p_year;
 select array_agg(g.id order by random()) into v_givers
 from public.profiles g
 where g.status='approved' and g.requested_year=p_year
  and not exists(select 1 from public.secret_preassignments pre where pre.christmas_year=p_year and pre.giver_id=g.id);
 select array_agg(r.id order by random()) into v_recipients
 from public.profiles r
 where r.status='approved' and r.requested_year=p_year
  and not exists(select 1 from public.secret_preassignments pre where pre.christmas_year=p_year and pre.recipient_id=r.id);
 v_remaining := coalesce(array_length(v_givers,1),0);
 if v_remaining <> coalesce(array_length(v_recipients,1),0) then
  raise exception 'Pre-drawn matches are inconsistent; review them before finalizing';
 end if;
 loop
  v_bad := array[]::int[];
  for v_index in 1..v_remaining loop
   if v_givers[v_index]=v_recipients[v_index] then
    v_bad := array_append(v_bad,v_index);
   end if;
  end loop;
  if coalesce(array_length(v_bad,1),0)=0 then exit; end if;
  v_i := v_bad[1];
  if array_length(v_bad,1) >= 2 then
   v_j := v_bad[2];
  else
   v_j := null;
   for v_candidate in 1..v_remaining loop
    if v_candidate <> v_i
       and v_recipients[v_candidate] <> v_givers[v_i]
       and v_recipients[v_i] <> v_givers[v_candidate] then
     v_j := v_candidate;
     exit;
    end if;
   end loop;
   if v_j is null then raise exception 'No valid draw is possible with these pre-drawn matches'; end if;
  end if;
  v_temp := v_recipients[v_i];
  v_recipients[v_i] := v_recipients[v_j];
  v_recipients[v_j] := v_temp;
 end loop;
 for v_index in 1..v_remaining loop
  insert into public.secret_assignments(christmas_year,giver_id,recipient_id,created_by)
  values(p_year,v_givers[v_index],v_recipients[v_index],auth.uid());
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
declare v_deleted int; v_pre_deleted int;
begin
 if not public.is_owner() then raise exception 'Owner only'; end if;
 if p_year not between 2026 and 2100 then raise exception 'Invalid Christmas year'; end if;
 perform pg_catalog.pg_advisory_xact_lock(74621,p_year);
 delete from public.secret_assignments where christmas_year=p_year;
 get diagnostics v_deleted = row_count;
 delete from public.secret_preassignments where christmas_year=p_year;
 get diagnostics v_pre_deleted = row_count;
 return v_deleted + v_pre_deleted;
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
create or replace function public.prepare_account_for_deletion(p_target uuid,p_owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if p_target=p_owner then raise exception 'Organizer accounts cannot be deleted here'; end if;
 if not exists(select 1 from public.profiles where id=p_owner and status='approved' and is_owner) then
  raise exception 'Approved organizer access required';
 end if;
 if not exists(select 1 from public.profiles where id=p_target and not is_owner) then
  raise exception 'Account does not exist or is an organizer';
 end if;
 update public.chats set created_by=p_owner where created_by=p_target;
 update public.secret_assignments set created_by=p_owner where created_by=p_target;
 update public.exchange_details set updated_by=p_owner where updated_by=p_target;
end $$;
revoke all on function public.make_chat(text,int,uuid[]) from public;
revoke all on function public.review_account(uuid,boolean) from public;
revoke all on function public.mark_chat_read(uuid) from public;
revoke all on function public.create_secret_draw(int),public.my_secret_assignment(int),public.reset_secret_draw(int) from public;
revoke all on function public.save_my_preassignment(int,uuid),public.clear_my_preassignment(int) from public;
revoke all on function public.save_exchange_details(int,date,numeric,numeric) from public;
revoke all on function public.prepare_account_for_deletion(uuid,uuid) from public,anon,authenticated;
grant execute on function public.make_chat(text,int,uuid[]),public.review_account(uuid,boolean),public.mark_chat_read(uuid),public.create_secret_draw(int),public.my_secret_assignment(int),public.reset_secret_draw(int),public.save_my_preassignment(int,uuid),public.clear_my_preassignment(int),public.save_exchange_details(int,date,numeric,numeric) to authenticated;
grant execute on function public.prepare_account_for_deletion(uuid,uuid) to service_role;
alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;
alter table public.wishlists enable row level security;
alter table public.secret_assignments enable row level security;
alter table public.secret_preassignments enable row level security;
alter table public.exchange_details enable row level security;
create policy "profile self owner or approved directory" on public.profiles for select to authenticated
 using(id=auth.uid() or public.is_owner() or (public.is_approved() and status='approved'));
create policy "chat members see chats" on public.chats for select to authenticated
 using(public.is_approved() and public.in_chat(id));
create policy "chat members see participants" on public.chat_members for select to authenticated
 using(public.is_approved() and public.in_chat(chat_id));
create policy "chat members see messages" on public.messages for select to authenticated
 using(public.is_approved() and public.in_chat(chat_id));
create policy "chat members send messages" on public.messages for insert to authenticated
 with check(public.is_approved() and sender_id=auth.uid() and public.in_chat(chat_id));
create policy "approved members view all wishlists" on public.wishlists for select to authenticated
 using(public.is_approved());
create policy "members create own wishlist" on public.wishlists for insert to authenticated
 with check(public.is_approved() and user_id=auth.uid());
create policy "members update own wishlist" on public.wishlists for update to authenticated
 using(public.is_approved() and user_id=auth.uid())
 with check(public.is_approved() and user_id=auth.uid());
create policy "members see only own draw and owner sees all" on public.secret_assignments for select to authenticated
 using(public.is_approved() and (giver_id=auth.uid() or public.is_owner()));
create policy "members see own pre-draw and owner sees all" on public.secret_preassignments for select to authenticated
 using(public.is_approved() and (giver_id=auth.uid() or public.is_owner()));
create policy "approved members view exchange details" on public.exchange_details for select to authenticated
 using(public.is_approved());
-- No client insert/update/delete policies for profiles, chats, or chat_members.
-- Signups use trusted trigger; reviews, chat creation, read receipts, and draws use checked functions.
-- Enable Realtime for messages in Dashboard > Database > Publications > supabase_realtime.
revoke all on public.wishlists from anon,authenticated;
revoke all on public.secret_assignments from anon,authenticated;
revoke all on public.secret_preassignments from anon,authenticated;
revoke all on public.exchange_details from anon,authenticated;
grant select,insert,update on public.wishlists to authenticated;
grant select on public.secret_assignments,public.secret_preassignments,public.exchange_details to authenticated;
