-- PLANS, 24-HOUR TRIAL AND ADMIN CONTROLS. Run ONCE in the Supabase SQL editor (after limits.sql). Safe to re-run.
-- ASSUMPTIONS to check against your project before running (the door-site SQL is not in the repo):
--   member_access(user_id uuid, status text, plan text, expires_at timestamptz, features jsonb)
--   payments(user_id uuid, amount_paise int, status text, created_at timestamptz)   -- status values counted as paid: paid, captured, success, activated
--   app_settings(key text primary key, value jsonb|text)   and the existing functions is_admin(), public_settings(), admin_set_setting(), activate_payment()
-- Nothing here changes what the existing door-site functions do.

-- 1) The 24-hour clock. A separate table on purpose: a trial row must never open the old customer app (get-app reads member_access only).
create table if not exists trials ( user_id uuid primary key, started_at timestamptz not null default now(), extended_hours int not null default 0 );
alter table trials enable row level security;           -- no policies: only the service role and the functions below
create or replace function start_trial(p_user uuid) returns timestamptz language plpgsql security definer set search_path = public as $$
declare s timestamptz;
begin
  insert into trials (user_id) values (p_user) on conflict (user_id) do nothing;
  select started_at + make_interval(hours => extended_hours) into s from trials where user_id = p_user;   -- effective start = start + extension, so the backend rule "start + 24 h" stays one rule (it may lie in the future for an extended trial; that is fine)
  return s;
end $$;
revoke all on function start_trial(uuid) from public, anon, authenticated;

-- 2) Audit log: every admin action. Read only for admins.
create table if not exists admin_audit ( id bigserial primary key, at timestamptz not null default now(), admin uuid, action text not null, target text, detail jsonb );
alter table admin_audit enable row level security;
create or replace function _audit(p_action text, p_target text, p_detail jsonb) returns void language sql security definer set search_path = public as $$
  insert into admin_audit (admin, action, target, detail) values (auth.uid(), p_action, p_target, p_detail);
$$;
revoke all on function _audit(text, text, jsonb) from public, anon, authenticated;

-- 3) Plans and flags live in app_settings (key 'plans' = JSON array of the 4 cards, key 'flags' = JSON object).
--    Defaults are in backend-staging/src/plans.js; if the keys are missing the app uses those.
create or replace function public_plans() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value::jsonb from app_settings where key = 'plans'), 'null'::jsonb);
$$;
grant execute on function public_plans() to anon, authenticated;
create or replace function public_flags() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value::jsonb from app_settings where key = 'flags'), '{}'::jsonb) - 'admin_only';
$$;
grant execute on function public_flags() to anon, authenticated;

-- 4) Admin RPCs. Each one re-checks is_admin() on the server and writes the audit row. The browser page is never trusted.
create or replace function _need_admin() returns void language plpgsql security definer set search_path = public as $$
begin if not coalesce(is_admin(), false) then raise exception 'not admin' using errcode = '42501'; end if; end $$;
revoke all on function _need_admin() from public, anon;

create or replace function admin_set_plans(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 4 then raise exception 'need exactly 4 plans'; end if;
  insert into app_settings (key, value) values ('plans', p::text) on conflict (key) do update set value = excluded.value;
  perform _audit('set_plans', 'plans', p);
end $$;

create or replace function admin_set_flags(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();   -- flags: pause_sales, maintenance, premium_off, signups_open, welcome_offer (text)
  insert into app_settings (key, value) values ('flags', p::text) on conflict (key) do update set value = excluded.value;
  perform _audit('set_flags', 'flags', p);
end $$;

create or replace function admin_extend_trial(p_user uuid, p_hours int) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  if p_hours < 1 or p_hours > 24 * 30 then raise exception 'hours 1..720'; end if;
  insert into trials (user_id, started_at, extended_hours) values (p_user, now(), p_hours)
  on conflict (user_id) do update set extended_hours = trials.extended_hours + p_hours;
  perform _audit('extend_trial', p_user::text, jsonb_build_object('hours', p_hours));
end $$;

create or replace function admin_grant_plan(p_user uuid, p_plan text, p_days int) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  if p_plan not in ('pro_monthly', 'pro_yearly', 'lifetime') then raise exception 'bad plan'; end if;
  insert into member_access (user_id, status, plan, expires_at) values (p_user, 'active', p_plan, case when p_plan = 'lifetime' then null else now() + make_interval(days => coalesce(p_days, 30)) end)
  on conflict (user_id) do update set status = 'active', plan = excluded.plan, expires_at = excluded.expires_at;
  perform _audit('grant_plan', p_user::text, jsonb_build_object('plan', p_plan, 'days', p_days));
end $$;

create or replace function admin_funnel(p_days int default 30) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform _need_admin();
  select jsonb_build_object(
    'signups',        (select count(*) from auth.users where created_at >= now() - make_interval(days => p_days)),
    'trials_started', (select count(*) from trials where started_at >= now() - make_interval(days => p_days)),
    'trials_active',  (select count(*) from trials where started_at + make_interval(hours => 24 + extended_hours) > now()),
    'trials_expired_unpaid', (select count(*) from trials t where t.started_at + make_interval(hours => 24 + t.extended_hours) <= now() and not exists (select 1 from member_access m where m.user_id = t.user_id and m.status = 'active' and m.plan not in ('free', 'trial'))),
    'paying_now',     (select count(*) from member_access where status = 'active' and plan not in ('free', 'trial') and (expires_at is null or expires_at > now())),
    'by_plan',        coalesce((select jsonb_object_agg(plan, c) from (select plan, count(*) c from member_access where status = 'active' and plan not in ('free', 'trial') and (expires_at is null or expires_at > now()) group by plan) x), '{}'::jsonb),
    'revenue_paise',  coalesce((select sum(amount_paise) from payments where coalesce(status, '') in ('paid', 'captured', 'success', 'activated') and created_at >= now() - make_interval(days => p_days)), 0),
    'daily',          coalesce((select jsonb_agg(d order by d->>'day') from (select jsonb_build_object('day', to_char(g::date, 'YYYY-MM-DD'),
                         'signups', (select count(*) from auth.users u where u.created_at::date = g::date),
                         'paid', (select count(*) from payments p where coalesce(p.status, '') in ('paid', 'captured', 'success', 'activated') and p.created_at::date = g::date)) d
                       from generate_series(now() - make_interval(days => p_days), now(), interval '1 day') g) y), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function admin_trials(p_kind text default 'ending') returns table (user_id uuid, email text, started_at timestamptz, ends_at timestamptz, paid boolean) language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  return query select t.user_id, u.email::text, t.started_at, t.started_at + make_interval(hours => 24 + t.extended_hours),
         exists (select 1 from member_access m where m.user_id = t.user_id and m.status = 'active' and m.plan not in ('free', 'trial'))
  from trials t join auth.users u on u.id = t.user_id
  where (p_kind = 'ending' and t.started_at + make_interval(hours => 24 + t.extended_hours) between now() and now() + interval '6 hours')
     or (p_kind = 'expired' and t.started_at + make_interval(hours => 24 + t.extended_hours) <= now())
     or (p_kind = 'active' and t.started_at + make_interval(hours => 24 + t.extended_hours) > now())
  order by 3 desc limit 300;
end $$;

create or replace function admin_usage(p_limit int default 100) returns table (who text, kind text, hits int) language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  return query select split_part(k, ':', 3), split_part(k, ':', 1), n from api_hits where k like '%:day:%' and reset_at > now() order by n desc limit least(p_limit, 500);
end $$;

create or replace function admin_audit_list(p_limit int default 100) returns setof admin_audit language plpgsql security definer set search_path = public as $$
begin perform _need_admin(); return query select * from admin_audit order by id desc limit least(p_limit, 500); end $$;

revoke all on function admin_set_plans(jsonb), admin_set_flags(jsonb), admin_extend_trial(uuid, int), admin_grant_plan(uuid, text, int), admin_funnel(int), admin_trials(text), admin_usage(int), admin_audit_list(int) from public, anon;
grant execute on function admin_set_plans(jsonb), admin_set_flags(jsonb), admin_extend_trial(uuid, int), admin_grant_plan(uuid, text, int), admin_funnel(int), admin_trials(text), admin_usage(int), admin_audit_list(int) to authenticated;   -- the function itself checks is_admin()

-- 5) Plan-aware checkout. create-order stores the chosen plan in order_plans; after the EXISTING activate_payment succeeds,
--    apply_plan sets plan and expiry from the server plan list. activate_payment itself is not touched. Idempotent (applied flag).
create table if not exists order_plans ( order_id text primary key, user_id uuid not null, plan text not null, applied boolean not null default false, created_at timestamptz not null default now() );
alter table order_plans enable row level security;
create or replace function apply_plan(p_order text) returns void language plpgsql security definer set search_path = public as $$
declare o order_plans; pl jsonb; d int; cur timestamptz; st text; pn text;
begin
  select * into o from order_plans where order_id = p_order for update;
  if not found or o.applied then return; end if;
  select status, plan, expires_at into st, pn, cur from member_access where user_id = o.user_id;
  if st is null or st = 'blocked' then return; end if;                       -- blocked stays blocked, even if they paid
  if pn = 'lifetime' then update order_plans set applied = true where order_id = p_order; return; end if;   -- lifetime is never downgraded
  select x into pl from jsonb_array_elements(coalesce((select value::jsonb from app_settings where key = 'plans'), '[]'::jsonb)) x where x->>'id' = o.plan;
  if o.plan = 'lifetime' then
    update member_access set status = 'active', plan = 'lifetime', expires_at = null where user_id = o.user_id;
  else
    d := coalesce((pl->>'days')::int, case o.plan when 'pro_yearly' then 365 else 30 end);
    update member_access set status = 'active', plan = o.plan, expires_at = greatest(coalesce(case when st = 'active' then cur end, now()), now()) + make_interval(days => d) where user_id = o.user_id;
  end if;
  update order_plans set applied = true where order_id = p_order;
end $$;
revoke all on function apply_plan(text) from public, anon, authenticated;
