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
 sender_id uuid not null references auth.users(id),
body text not null check(length(body) between 1 and 2000), created_at timestamptz not null default now()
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
revoke all on function public.make_chat(text,int,uuid[]) from public;
revoke all on function public.review_account(uuid,boolean) from public;
revoke all on function public.mark_chat_read(uuid) from public;
grant execute on function public.make_chat(text,int,uuid[]),public.review_account(uuid,boolean),public.mark_chat_read(uuid) to authenticated;
alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;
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
-- No client insert/update/delete policies for profiles, chats, or chat_members.
-- Signups use trusted trigger; reviews, chat creation, and read receipts use checked functions.
-- Enable Realtime for messages in Dashboard > Database > Publications > supabase_realtime.
