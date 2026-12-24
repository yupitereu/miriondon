-- Supabase SQL Editor, 각 환경별 실행. jobs_origin/jobs_secret 설정 전에는 월 생성 작업을 등록하지 않는다.
-- PRD 삭제 사건 대조는 deletion_journal_ready, DEV·LOC 삭제 Cron은 ledger_purge_enabled 설정 후 등록한다.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create or replace function app.dispatch_job(route text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare origin text; token text; local_now timestamp := now() at time zone 'Asia/Seoul';
begin
 if route not in ('months','purge','purge/reconcile','demos','prices','prices/retry') then raise exception 'invalid job'; end if;
 if route='months' and not (
   (extract(day from local_now + interval '1 day')=1 and local_now::time >= time '23:50')
   or (extract(day from local_now)=1 and local_now::time < time '00:11')
 ) then return null; end if;
 select decrypted_secret into origin from vault.decrypted_secrets where name='jobs_origin';
 select decrypted_secret into token from vault.decrypted_secrets where name=case when route like 'prices%' then 'price_collect_secret' else 'jobs_secret' end;
 if origin is null or origin !~ '^https://[a-zA-Z0-9.-]+$' or token is null or length(token)<32 then raise exception 'missing job configuration'; end if;
 return net.http_post(url:=origin||'/internal/jobs/'||route,headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=120000);
end $$;
revoke all on function app.dispatch_job(text) from public,anon,authenticated;
do $$
declare
 has_job_config boolean;
 has_journal_config boolean;
 has_purge_config boolean;
begin
 perform cron.schedule('plus-trial-periods','0,5 15 * * *',$trial$select app.advance_trial_periods()$trial$);
 perform cron.unschedule(jobid) from cron.job where jobname in ('ledger-month-end','ledger-month-start','ledger-deletion-journal-reconcile','ledger-purge','demo-purge','daily-prices','retry-prices');
 select count(*)=2 into has_job_config from vault.decrypted_secrets where name in ('jobs_origin','jobs_secret');
 select exists(select 1 from vault.decrypted_secrets where name='deletion_journal_ready') into has_journal_config;
 select exists(select 1 from vault.decrypted_secrets where name='ledger_purge_enabled' and decrypted_secret='true') into has_purge_config;
 if has_job_config then
  perform cron.schedule('ledger-month-end','50,55 14 28-31 * *',$month_end$select app.dispatch_job('months')$month_end$);
  perform cron.schedule('ledger-month-start','0,5,10 15 28-31 * *',$month_start$select app.dispatch_job('months')$month_start$);
  if has_journal_config then
   perform cron.schedule('ledger-deletion-journal-reconcile','20 * * * *',$reconcile$select app.dispatch_job('purge/reconcile')$reconcile$);
  end if;
  if has_journal_config or has_purge_config then
   perform cron.schedule('ledger-purge','0 16 * * *',$purge$select app.dispatch_job('purge')$purge$);
  end if;
  perform cron.schedule('demo-purge','0 * * * *',$demo_purge$select app.dispatch_job('demos')$demo_purge$);
 end if;
 if exists(select 1 from vault.decrypted_secrets where name='price_collect_secret') then
 perform cron.schedule('daily-prices','0 3 * * *',$job$select app.dispatch_job('prices')$job$);
 perform cron.schedule('retry-prices','15,45 3-14 * * *',$job$select app.dispatch_job('prices/retry')$job$);
 end if;
end $$;
commit;
