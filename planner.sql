begin;
create table if not exists public.planner_items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  scope text not null check(scope in ('daily','weekly')),
  starts_on date not null,
  title text not null check(length(trim(title)) between 1 and 100),
  target integer not null check(target between 1 and 100),
  progress integer not null default 0 check(progress between 0 and target),
  before_tick integer check(before_tick between 0 and target-1),
  created_at timestamptz not null default clock_timestamp(),
  check((scope='daily' and target=1) or (scope='weekly' and extract(isodow from starts_on)=1)),
  check(before_tick is null or progress=target)
);
create index if not exists planner_owner_period on public.planner_items(owner,scope,starts_on,created_at);
alter table public.planner_items add column if not exists reminder_time time
  check(reminder_time is null or (scope='daily' and reminder_time<time '24:00'));
alter table public.planner_items enable row level security;
revoke all on public.planner_items from anon,authenticated;

create or replace function public.planner_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  board text := coalesce(payload->>'scope','daily');
  period_offset integer := coalesce((payload->>'offset')::integer,0);
  item_id uuid := (payload->>'id')::uuid;
  name text;
  zone text;
  today date;
  first_day date;
  last_day date;
  goal integer;
  amount integer;
  delta integer;
  complete boolean;
  reminder time;
  item public.planner_items%rowtype;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to use the planner.';
  end if;
  if operation in ('list','create') then
    if board not in ('daily','weekly') or period_offset not between -520 and 520 then
      raise exception 'Choose a valid day or week.';
    end if;
    select timezone into zone from public.habit_preferences where owner=me;
    if zone is null then
      zone := left(coalesce(payload->>'timezone','UTC'),100);
      if not exists(select from pg_timezone_names tz where tz.name=zone) then zone := 'UTC'; end if;
      if operation='create' then
        insert into public.habit_preferences values(me,zone) on conflict do nothing;
        select timezone into zone from public.habit_preferences where owner=me;
      end if;
    end if;
    today := (statement_timestamp() at time zone zone)::date;
    first_day := case when board='daily' then today+period_offset
      else date_trunc('week',today::timestamp)::date+period_offset*7 end;
    last_day := case when board='daily' then first_day else first_day+6 end;

    if operation='list' then
      return jsonb_build_object('today',today,'from',first_day,'through',last_day,'timezone',zone,'items',coalesce((
        select jsonb_agg(to_jsonb(i)-'owner'-'before_tick' order by i.created_at,i.id)
        from public.planner_items i where i.owner=me and i.scope=board and i.starts_on=first_day
      ),'[]'::jsonb));
    end if;

    if (payload->>'startsOn')::date is distinct from first_day then
      raise exception 'The date has changed. Refresh your planner and try again.';
    end if;
    name := trim(coalesce(payload->>'title',''));
    if length(name) not between 1 and 100 then raise exception 'Enter a task name of 1 to 100 characters.'; end if;
    goal := case when board='daily' then 1 else coalesce((payload->>'target')::integer,1) end;
    if goal not between 1 and 100 then raise exception 'Choose a target from 1 to 100.'; end if;

    if board='daily' then
      reminder := nullif(payload->>'reminderTime','')::time;
    end if;
    insert into public.planner_items(owner,scope,starts_on,title,target,reminder_time)
      values(me,board,first_day,name,goal,reminder) returning * into item;
    return to_jsonb(item)-'owner'-'before_tick';
  end if;

  select * into item from public.planner_items i where i.id=item_id and i.owner=me for update;
  if not found then raise exception 'Planner item unavailable.'; end if;

  if operation='delete' then
    delete from public.planner_items where id=item_id;
    return 'true';
  elsif operation='edit' then
    name := trim(coalesce(payload->>'title',''));
    if length(name) not between 1 and 100 then raise exception 'Enter a task name of 1 to 100 characters.'; end if;
    reminder := case when item.scope='daily' and payload ? 'reminderTime'
      then nullif(payload->>'reminderTime','')::time else item.reminder_time end;
    update public.planner_items set title=name,reminder_time=reminder where id=item_id returning * into item;
  elsif operation='tick' then
    complete := (payload->>'checked')::boolean;
    if complete is null then raise exception 'Choose whether the item is complete.'; end if;
    if complete and item.progress<item.target then
      update public.planner_items set before_tick=progress,progress=target where id=item_id returning * into item;
    elsif not complete and item.progress=item.target then
      update public.planner_items set progress=coalesce(before_tick,target-1),before_tick=null where id=item_id returning * into item;
    end if;
  elsif operation='step' and item.scope='weekly' then
    delta := (payload->>'delta')::integer;
    if delta is null or delta not in (-1,1) then raise exception 'Choose an increase or decrease of one.'; end if;
    amount := greatest(0,least(item.target,item.progress+delta));
    if amount<>item.progress then
      update public.planner_items set progress=amount,before_tick=null where id=item_id returning * into item;
    end if;
  else
    raise exception 'Planner action unavailable.';
  end if;
  return to_jsonb(item)-'owner'-'before_tick';
end
$$;
revoke execute on function public.planner_action(text,jsonb) from public,anon;
grant execute on function public.planner_action(text,jsonb) to authenticated;
commit;
