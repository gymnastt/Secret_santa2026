-- Allow deleting an account to remove its authored messages while preserving chats.
alter table public.messages
 drop constraint if exists messages_sender_id_fkey;

alter table public.messages
 add constraint messages_sender_id_fkey
 foreign key (sender_id) references auth.users(id) on delete cascade;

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

revoke all on function public.prepare_account_for_deletion(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_account_for_deletion(uuid,uuid) to service_role;
