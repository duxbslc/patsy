create schema patsy_widget;
revoke all on schema patsy_widget from public, anon, authenticated;
grant usage on schema patsy_widget to anon, authenticated;

create table patsy_widget.keys (
  owner uuid primary key references auth.users(id) on delete cascade,
  digest bytea unique not null
);
alter table patsy_widget.keys enable row level security;
revoke all on patsy_widget.keys from public, anon, authenticated;

create function patsy_widget.configure(secret text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Login required'; end if;
  if secret is null then
    delete from patsy_widget.keys where owner=uid;
  elsif secret ~ '^[0-9a-f]{64}$' then
    insert into patsy_widget.keys(owner,digest) values(uid,sha256(convert_to(secret,'UTF8')))
    on conflict(owner) do update set digest=excluded.digest;
  else raise exception 'Invalid key';
  end if;
  return true;
end $$;

create function patsy_widget.compute(r jsonb, d date) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  weekly boolean := coalesce(r->>'cfg/mode'='week',false);
  m text := case when weekly then 'week' else 'month' end;
  first_day date := date_trunc(m,d::timestamp)::date;
  until_day date := case when weekly then first_day+7 else (first_day+interval '1 month')::date end;
  cap numeric := coalesce((r->>('limit/'||m))::numeric,0);
  spent numeric;
  reserved numeric;
  remaining numeric;
begin
  select coalesce(sum((value->>'amount')::numeric),0) into spent
    from jsonb_each(r) where key like 'tx/%' and value->>'type'='exp'
    and value->>'date'>=to_char(first_day,'YYYY-MM-DD') and value->>'date'<to_char(until_day,'YYYY-MM-DD')
    and (not weekly or value->>'id' not like 'bill-%');
  select coalesce(sum((value->>'amount')::numeric),0) into reserved
    from jsonb_each(r) where not weekly and key like 'payments/%'
    and value->>'start'<=to_char(first_day,'YYYY-MM-DD')
    and coalesce(nullif(value->>'end',''),'9999-12-31')>to_char(first_day,'YYYY-MM-DD')
    and not coalesce((value->'skips') ? to_char(first_day,'YYYY-MM-DD'),false)
    and (r->('tx/bill-'||(value->>'id')||'-'||to_char(first_day,'YYYY-MM-DD'))->>'type') is distinct from 'exp';
  remaining := cap-spent-reserved;
  return jsonb_build_object('today',to_char(d,'YYYY-MM-DD'),
    'daily',case when cap>0 then greatest(0,floor(remaining/(until_day-d))) end,
    'remaining',case when cap>0 then round(remaining) end,
    'percent',case when cap>0 then greatest(0,least(100,round(100*remaining/cap))) end,
    'days',until_day-d);
end $$;

create function patsy_widget.read_summary(secret text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select patsy_widget.compute(b.records,(now() at time zone 'Europe/Moscow')::date)
  from patsy_widget.keys k join public.patsy_budgets b using(owner)
  where k.digest=sha256(convert_to(secret,'UTF8')) and length(secret)=64
$$;

create function public.patsy_widget_configure(secret text) returns boolean
language sql security invoker set search_path = '' as $$ select patsy_widget.configure(secret) $$;
create function public.patsy_widget_read(secret text) returns jsonb
language sql stable security invoker set search_path = '' as $$ select patsy_widget.read_summary(secret) $$;

revoke all on all functions in schema patsy_widget from public,anon,authenticated;
revoke all on function public.patsy_widget_configure(text),public.patsy_widget_read(text) from public,anon,authenticated;
grant execute on function patsy_widget.configure(text),public.patsy_widget_configure(text) to authenticated;
grant execute on function patsy_widget.read_summary(text),public.patsy_widget_read(text) to anon,authenticated;
