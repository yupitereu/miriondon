-- 각 환경의 업무 DB와 독립된 Supabase 프로젝트에서 한 번 실행
create schema if not exists journal;
create table journal.events (
  id uuid primary key, target_kind text not null, target_id uuid not null,
  seq bigint not null, action text not null, requested_at timestamptz not null,
  state text not null check (state in ('pending','committed','aborted')),
  constraint valid_order check (seq>0)
);
create unique index journal_live_seq on journal.events(target_kind,target_id,seq) where state <> 'aborted';
create function public.record_deletion(target uuid, kind text, action_name text, event_id uuid, at_time timestamptz, phase text, previous uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare last_event journal.events%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 select * into last_event from journal.events where target_id=target and target_kind=kind and state <> 'aborted' order by seq desc limit 1;
 if phase='committed' and last_event.id=event_id and last_event.action=action_name and last_event.requested_at=at_time then
   update journal.events set state='committed' where id=event_id;
   return last_event.seq;
 end if;
 if phase <> 'pending' or last_event.id is distinct from previous or last_event.state='pending' or last_event.action='ledger_purged' then raise exception 'event conflict'; end if;
 insert into journal.events values(event_id,kind,target,coalesce(last_event.seq,0)+1,action_name,at_time,'pending');
 return coalesce(last_event.seq,0)+1;
end $$;
revoke all on function public.record_deletion(uuid,text,text,uuid,timestamptz,text,uuid) from public, anon, authenticated;
grant execute on function public.record_deletion(uuid,text,text,uuid,timestamptz,text,uuid) to service_role;
