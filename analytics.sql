begin;
create or replace function public.analytics_action(payload jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  chosen_period text := coalesce(payload->>'period','week');
  period_offset integer := coalesce((payload->>'offset')::integer,0);
  chosen_category uuid := nullif(payload->>'category','')::uuid;
  zone text;
  today date;
  first_day date;
  last_day date;
  result jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to view analytics.';
  end if;
  if chosen_period not in ('week','month') or period_offset not between 0 and 1200 then
    raise exception 'Choose a valid time period.';
  end if;
  if chosen_category is not null and not exists(
    select from public.habit_categories where id=chosen_category and owner=me
  ) then raise exception 'Category unavailable.'; end if;

  select timezone into zone from public.habit_preferences where owner=me;
  if zone is null then
    zone := left(coalesce(payload->>'timezone','UTC'),100);
    if not exists(select from pg_timezone_names where name=zone) then zone := 'UTC'; end if;
  end if;
  today := (statement_timestamp() at time zone zone)::date;
  if chosen_period='week' then
    first_day := date_trunc('week',today::timestamp)::date-period_offset*7;
    last_day := first_day+6;
  else
    first_day := (date_trunc('month',today::timestamp)-make_interval(months=>period_offset))::date;
    last_day := (first_day+interval '1 month - 1 day')::date;
  end if;

  with categories as (
    select c.id,c.name,min(h.starts_on) as first_habit_day
    from public.habit_categories c left join public.habits h on h.category=c.id
    where c.owner=me group by c.id
  ), category_days as materialized (
    select c.id,d.day,d.scheduled,d.completed,d.restored,
      (d.completed=d.scheduled or d.restored) as successful
    from categories c
    cross join lateral public.habit_category_days(c.id,c.first_habit_day,today) d
  ), streak_segments as (
    select d.*,count(*) filter(where not d.successful) over(partition by d.id order by d.day) as segment
    from category_days d where d.day<today or d.successful
  ), failed as (
    select id,max(day) filter(where not successful) as last_miss from streak_segments group by id
  ), runs as (
    select s.id,c.name,min(s.day) as started,max(s.day) as ended,count(*) as length,
      count(*) filter(where s.restored) as restored_days,
      max(s.day)>coalesce(f.last_miss,'-infinity'::date) as active
    from streak_segments s join categories c on c.id=s.id
    join failed f on f.id=s.id
    where s.successful
    group by s.id,s.segment,c.name,f.last_miss
  ), category_totals as (
    select c.id,c.name,coalesce(p.planned,0) as planned,coalesce(p.completed,0) as completed,
      coalesce(p.restored,0) as restored,coalesce(r.current_streak,0) as current_streak,coalesce(r.longest_streak,0) as longest_streak
    from categories c
    left join lateral (
      select sum(d.scheduled) as planned,sum(d.completed) as completed,count(*) filter(where d.restored) as restored
      from category_days d where d.id=c.id and d.day between first_day and last_day
    ) p on true
    left join lateral (
      select max(length) filter(where active) as current_streak,max(length) as longest_streak
      from runs r where r.id=c.id
    ) r on true
  ), daily as (
    select dates.day::date as day,dates.day::date>today as future,
      coalesce(sum(d.scheduled),0) as planned,coalesce(sum(d.completed),0) as completed,
      count(*) filter(where d.restored) as restored
    from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') dates(day)
    left join category_days d on d.day=dates.day::date and (chosen_category is null or d.id=chosen_category)
    group by dates.day
  )
  select jsonb_build_object(
    'today',today,'from',first_day,'through',last_day,'timezone',zone,
    'days',(select jsonb_agg(to_jsonb(daily) order by day) from daily),
    'categories',coalesce((select jsonb_agg(to_jsonb(category_totals) order by name) from category_totals),'[]'::jsonb),
    'runs',coalesce((
      select jsonb_agg(to_jsonb(r) order by r.ended desc,r.name,r.started desc)
      from runs r where (chosen_category is null or r.id=chosen_category) and r.started<=last_day and r.ended>=first_day
    ),'[]'::jsonb)
  ) into result;
  return result;
end
$$;
revoke execute on function public.analytics_action(jsonb) from public,anon;
grant execute on function public.analytics_action(jsonb) to authenticated;
commit;
