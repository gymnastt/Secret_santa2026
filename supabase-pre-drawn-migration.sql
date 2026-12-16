-- Run after supabase-features-migration.sql to support existing pre-drawn matches.
create table if not exists public.secret_preassignments (
 christmas_year int not null check(christmas_year between 2026 and 2100),
 giver_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 submitted_at timestamptz not null default now(),
 primary key(christmas_year, giver_id),
 unique(christmas_year, recipient_id),
 check(giver_id <> recipient_id)
);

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

alter table public.secret_preassignments enable row level security;
drop policy if exists "members see own pre-draw and owner sees all" on public.secret_preassignments;
create policy "members see own pre-draw and owner sees all" on public.secret_preassignments for select to authenticated
 using(public.is_approved() and (giver_id=auth.uid() or public.is_owner()));

revoke all on function public.create_secret_draw(int),public.reset_secret_draw(int) from public;
revoke all on function public.save_my_preassignment(int,uuid),public.clear_my_preassignment(int) from public;
grant execute on function public.create_secret_draw(int),public.reset_secret_draw(int),public.save_my_preassignment(int,uuid),public.clear_my_preassignment(int) to authenticated;
revoke all on public.secret_preassignments from anon,authenticated;
grant select on public.secret_preassignments to authenticated;
