begin;
create table if not exists public.planner_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_owner on public.planner_push_subscriptions(owner);
create table if not exists public.planner_push_deliveries (
  item_id uuid references public.planner_alerts(item_id) on delete cascade,
  subscription_id uuid references public.planner_push_subscriptions on delete cascade,
  attempts integer not null default 1,
  leased_until timestamptz not null,
  sent boolean not null default false,
  primary key(item_id,subscription_id)
);
alter table public.planner_push_subscriptions enable row level security;
alter table public.planner_push_deliveries enable row level security;
revoke all on public.planner_push_subscriptions,public.planner_push_deliveries from anon,authenticated;

create or replace function public.push_action(operation text,payload jsonb default '{}')
returns boolean language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  address text := payload->>'endpoint';
  public_key text := payload->'keys'->>'p256dh';
  auth_secret text := payload->'keys'->>'auth';
begin
  if me is null or not exists(select from public.profiles where id=me) then raise exception 'Sign in to manage push reminders.'; end if;
  if operation='unsubscribe' then
    delete from public.planner_push_subscriptions where owner=me and endpoint=address;
    return true;
  end if;
  if operation<>'subscribe' then raise exception 'Push action unavailable.'; end if;
  if address is null or length(address)>2048 or address !~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com)/[A-Za-z0-9._~%!$&()*+,;=:@/?-]+$'
    or public_key is null or public_key !~ '^[A-Za-z0-9_-]{87}$'
    or auth_secret is null or auth_secret !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'This browser push subscription is unsupported.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('push:'||me::text,0));
  if not exists(select from public.planner_push_subscriptions where owner=me and endpoint=address)
    and (select count(*) from public.planner_push_subscriptions where owner=me)>=10 then
    raise exception 'This account has too many push subscriptions.';
  end if;
  insert into public.planner_push_subscriptions as s(owner,endpoint,p256dh,auth_key)
    values(me,address,public_key,auth_secret)
    on conflict(endpoint) do update set owner=excluded.owner,p256dh=excluded.p256dh,auth_key=excluded.auth_key;
  return true;
end
$$;
revoke execute on function public.push_action(text,jsonb) from public,anon;
grant execute on function public.push_action(text,jsonb) to authenticated;

create or replace function public.claim_planner_push()
returns table(item_id uuid,subscription_id uuid,endpoint text,p256dh text,auth_key text)
language plpgsql security definer set search_path='' as $$
declare
  member uuid;
  moment timestamptz := statement_timestamp();
begin
  for member in (select distinct owner from public.planner_push_subscriptions) loop
    perform public.sync_planner_alerts(member,moment);
  end loop;
  return query
  with candidates as (
    select a.item_id,s.id as subscription_id
    from public.planner_alerts a join public.planner_items i on i.id=a.item_id
    join public.planner_push_subscriptions s on s.owner=i.owner
    left join public.planner_push_deliveries d on d.item_id=a.item_id and d.subscription_id=s.id
    where not a.seen and i.progress<i.target and a.due_at>=moment-interval '1 day'
      and (d.item_id is null or (not d.sent and d.attempts<3 and d.leased_until<=moment))
    order by a.due_at,a.item_id,s.id limit 50
  ), leased as (
    insert into public.planner_push_deliveries as d(item_id,subscription_id,leased_until)
      select c.item_id,c.subscription_id,moment+interval '5 minutes' from candidates c
    on conflict on constraint planner_push_deliveries_pkey do update
      set attempts=d.attempts+1,leased_until=excluded.leased_until
      where not d.sent and d.attempts<3 and d.leased_until<=moment
    returning d.item_id,d.subscription_id
  )
  select l.item_id,s.id,s.endpoint,s.p256dh,s.auth_key
  from leased l join public.planner_push_subscriptions s on s.id=l.subscription_id;
end
$$;

create or replace function public.finish_planner_push(item uuid,subscription uuid,outcome text)
returns void language sql security definer set search_path='' as $$
  delete from public.planner_push_subscriptions where id=subscription and outcome='expired';
  update public.planner_push_deliveries set sent=true
    where item_id=item and subscription_id=subscription and outcome='sent';
$$;
revoke execute on function public.claim_planner_push(),public.finish_planner_push(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_planner_push(),public.finish_planner_push(uuid,uuid,text) to service_role;
commit;
