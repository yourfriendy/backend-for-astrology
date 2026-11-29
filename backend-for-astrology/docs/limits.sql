-- Run once in the Supabase SQL editor. Shared rate-limit counters (works across serverless instances).
create table if not exists api_hits ( k text primary key, n int not null default 0, reset_at timestamptz not null );
alter table api_hits enable row level security;   -- no policies: only the service role can touch it
create or replace function api_hit(k text, window_sec int) returns int language plpgsql security definer as $$
declare r int;
begin
  insert into api_hits (k, n, reset_at) values (k, 1, now() + make_interval(secs => window_sec))
  on conflict (k) do update set n = case when api_hits.reset_at <= now() then 1 else api_hits.n + 1 end,
                                reset_at = case when api_hits.reset_at <= now() then now() + make_interval(secs => window_sec) else api_hits.reset_at end
  returning n into r;
  return r;
end $$;
revoke all on function api_hit(text, int) from public, anon, authenticated;
