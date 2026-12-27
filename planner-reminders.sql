begin;
create table if not exists public.planner_alerts (
  item_id uuid primary key references public.planner_items on delete cascade,
  due_at timestamptz not null,
  seen boolean not null default false,
  browser_shown_at timestamptz
);
alter table public.planner_alerts enable row level security;
revoke all on public.planner_alerts from anon,authenticated;

create table if not exists public.planner_reminder_preferences (
  owner uuid primary key references public.profiles on delete cascade,
  weekly_day smallint not null check(weekly_day between 1 and 7),
  weekly_time time not null check(weekly_time<time '24:00')
);
alter table public.planner_reminder_preferences enable row level security;
revoke all on public.planner_reminder_preferences from anon,authenticated;

create or replace function public.reset_planner_alert()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.reminder_time is distinct from old.reminder_time then
    delete from public.planner_alerts where item_id=new.id;
  end if;
  return null;
end
$$;
revoke execute on function public.reset_planner_alert() from public,anon,authenticated;
drop trigger if exists planner_alert_schedule on public.planner_items;
create trigger planner_alert_schedule after update of reminder_time on public.planner_items
  for each row execute function public.reset_planner_alert();

create or replace function public.sync_planner_alerts(member uuid,moment timestamptz)
returns void language sql security definer set search_path='' as $$
  with settings as (
    select coalesce(h.timezone,'UTC') as zone,coalesce(p.weekly_day,7) as weekly_day,
      coalesce(p.weekly_time,time '18:00') as weekly_time
    from (select member as id) m
    left join public.habit_preferences h on h.owner=m.id
    left join public.planner_reminder_preferences p on p.owner=m.id
  ), due as (
    select i.id,(case when i.scope='daily' then i.starts_on+i.reminder_time
      else (i.starts_on+(s.weekly_day-1))+s.weekly_time end at time zone s.zone) as due_at
    from public.planner_items i cross join settings s
    where i.owner=member and i.progress<i.target and i.starts_on<=(moment at time zone s.zone)::date
      and (i.scope='weekly' or i.reminder_time is not null)
      and not exists(select from public.planner_alerts a where a.item_id=i.id)
    for no key update of i
  )
  insert into public.planner_alerts(item_id,due_at)
  select id,due_at from due where due_at<=moment
  on conflict(item_id) do nothing
$$;
revoke execute on function public.sync_planner_alerts(uuid,timestamptz) from public,anon,authenticated;

create or replace function public.reminder_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  moment timestamptz := statement_timestamp();
  zone text;
  today date;
  monday date;
  weekly_day smallint;
  weekly_time time;
  result jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to receive reminders.';
  end if;
  if operation not in ('inbox','claim','seen','settings','save_settings') then raise exception 'Reminder action unavailable.'; end if;
  select p.timezone into zone from public.habit_preferences p where p.owner=me;
  zone := coalesce(zone,'UTC');
  today := (moment at time zone zone)::date;
  monday := date_trunc('week',today::timestamp)::date;
  if operation='save_settings' then
    weekly_day := (payload->>'weeklyDay')::smallint;
    weekly_time := (payload->>'weeklyTime')::time;
    if weekly_day is null or weekly_day not between 1 and 7 or weekly_time is null or weekly_time>=time '24:00' then
      raise exception 'Choose a weekday and time.';
    end if;
    insert into public.planner_reminder_preferences values(me,weekly_day,weekly_time)
      on conflict(owner) do update set weekly_day=excluded.weekly_day,weekly_time=excluded.weekly_time;
  end if;
  if operation in ('settings','save_settings') then
    return jsonb_build_object('weekly_day',coalesce((select p.weekly_day from public.planner_reminder_preferences p where p.owner=me),7),
      'weekly_time',coalesce((select p.weekly_time from public.planner_reminder_preferences p where p.owner=me),time '18:00'),'timezone',zone);
  end if;
  if operation='inbox' then
    perform public.sync_planner_alerts(me,moment);
  end if;

  if operation='seen' then
    update public.planner_alerts a set seen=true
    from public.planner_items i where i.id=a.item_id and i.owner=me and not a.seen and i.progress<i.target;
    return 'true';
  end if;

  if operation='claim' then
    with claimed as (
      update public.planner_alerts a set browser_shown_at=moment
      from public.planner_items i where i.id=a.item_id and i.owner=me and i.progress<i.target
        and not a.seen and a.browser_shown_at is null and a.due_at>=moment-interval '1 day'
      returning i.id,i.title,i.scope,a.due_at
    )
    select coalesce(jsonb_agg(to_jsonb(c) order by c.due_at desc),'[]') into result from claimed c;
    return result;
  end if;

  return jsonb_build_object(
    'unread',(select count(*) from public.planner_alerts a join public.planner_items i on i.id=a.item_id
      where i.owner=me and i.progress<i.target and not a.seen),
    'alerts',coalesce((
      select jsonb_agg(to_jsonb(item) order by item.due_at desc,item.id) from (
        select i.id,i.title,i.scope,i.progress,i.target,i.starts_on,a.due_at,a.seen,
          case when i.scope='daily' then i.starts_on-today else (i.starts_on-monday)/7 end as period_offset
        from public.planner_alerts a join public.planner_items i on i.id=a.item_id
        where i.owner=me and i.progress<i.target
        order by a.due_at desc,i.id limit 50
      ) item
    ),'[]'::jsonb)
  );
end
$$;
revoke execute on function public.reminder_action(text,jsonb) from public,anon;
grant execute on function public.reminder_action(text,jsonb) to authenticated;
commit;
