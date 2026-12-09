begin;
create table if not exists public.patsy_budgets (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  records jsonb not null check (jsonb_typeof(records) = 'object')
);
alter table public.patsy_budgets enable row level security;
revoke all on public.patsy_budgets from public, anon, authenticated;
grant select,insert,update on public.patsy_budgets to authenticated;
drop policy if exists own_budget on public.patsy_budgets;
create policy own_budget on public.patsy_budgets to authenticated
using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create or replace function public.patsy_save(expected bigint, payload jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if expected = 0 then
    insert into public.patsy_budgets(owner,revision,records)
    values(auth.uid(),1,payload) on conflict (owner) do nothing;
  else
    update public.patsy_budgets set revision=revision+1, records=payload
    where owner=auth.uid() and revision=expected;
  end if;
  return found;
end;
$$;
revoke all on function public.patsy_save(bigint,jsonb) from public, anon;
grant execute on function public.patsy_save(bigint,jsonb) to authenticated;
commit;
