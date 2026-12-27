begin;
alter table public.habit_checkins add column if not exists recorded_at timestamptz not null default clock_timestamp();

create table if not exists public.xp_transactions (
  owner uuid not null references public.profiles on delete cascade,
  award text not null check(award in ('habit','streak','weekly','monthly')),
  source_key text not null,
  earned_on date not null,
  category_key text,
  category_label text,
  points integer not null check(points>=0),
  primary key(owner,award,source_key)
);
create index if not exists xp_owner_period on public.xp_transactions(owner,earned_on,category_key);
alter table public.xp_transactions enable row level security;
revoke all on public.xp_transactions from anon,authenticated;

-- Build a canonical ledger from saved check-ins. Editing progress updates the
-- same source key, so retries or crossing the same target twice cannot add XP.
create or replace function public.sync_habit_xp(member uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if member is null or not exists(select from public.profiles where id=member) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('habits:'||member::text,0));
  with owned_categories as (
    select id,name from public.habit_categories where owner=member
  ), qualifying as (
    select c.habit,c.day,h.category,cat.name,row_number() over(
      partition by c.day order by c.recorded_at,c.habit
    ) as daily_number
    from public.habit_checkins c join public.habits h on h.id=c.habit
    join owned_categories cat on cat.id=h.category
    where c.amount>=h.target and c.day>=h.starts_on
      and (h.ends_before is null or c.day<h.ends_before)
      and extract(isodow from c.day)::smallint=any(h.weekdays)
  ), activity_days as (
    select distinct day from qualifying
  ), goals as (
    select day,date_trunc('week',day::timestamp)::date as week_of,date_trunc('month',day::timestamp)::date as month_of,
      row_number() over(partition by date_trunc('week',day::timestamp) order by day) as week_day,
      row_number() over(partition by date_trunc('month',day::timestamp) order by day) as month_day
    from activity_days
  ), ranges as (
    select q.category,(select min(h.starts_on) from public.habits h where h.category=q.category) as first_day,
      max(q.day) as last_day
    from qualifying q group by q.category
  ), days as (
    select r.category,d.day,(d.restored or d.completed=d.scheduled) as completed
    from ranges r
    cross join lateral public.habit_category_days(r.category,r.first_day,greatest(r.last_day,
      (select max(day) from public.habit_restores where category=r.category))) d
  ), runs as (
    select *,count(*) filter(where not completed) over(partition by category order by day) as segment
    from days
  ), streak_days as (
    select category,day,row_number() over(partition by category,segment order by day) as length
    from runs where completed
  ), milestones as (
    select category,length,min(day) as day from streak_days
    where length in (3,7,14,30,60,100) group by category,length
  ), paid_milestones as (
    select *,row_number() over(partition by day order by length desc,category) as daily_number
    from milestones
  ), rewards(award,source_key,earned_on,category_key,category_label,points) as (
    select 'habit',habit::text||'/'||day::text,day,lower(name),name,
      case when daily_number<=5 then 10 else 0 end from qualifying
    union all
    select 'streak',m.category::text||'/'||m.length::text,m.day,lower(cat.name),cat.name,
      case when m.daily_number<>1 then 0 else
        case m.length when 3 then 15 when 7 then 30 when 14 then 60 when 30 then 100 when 60 then 150 else 200 end
      end from paid_milestones m join owned_categories cat on cat.id=m.category
    union all
    select 'weekly',week_of::text,day,null,null,25 from goals where week_day=5
    union all
    select 'monthly',month_of::text,day,null,null,60 from goals where month_day=15
  ), saved as (
    insert into public.xp_transactions as x(owner,award,source_key,earned_on,category_key,category_label,points)
    select member,award,source_key,earned_on,category_key,category_label,points from rewards
    on conflict(owner,award,source_key) do update set earned_on=excluded.earned_on,
      category_key=excluded.category_key,category_label=excluded.category_label,points=excluded.points
    where (x.earned_on,x.category_key,x.category_label,x.points)
      is distinct from (excluded.earned_on,excluded.category_key,excluded.category_label,excluded.points)
  )
  delete from public.xp_transactions x where x.owner=member and not exists(
    select from rewards r where r.award=x.award and r.source_key=x.source_key
  );
end
$$;

create or replace function public.refresh_habit_xp()
returns trigger language plpgsql security definer set search_path='' as $$
declare member uuid;
begin
  if tg_table_name='habit_checkins' then
    if tg_op='UPDATE' and new.amount=old.amount then return null; end if;
    select c.owner into member from public.habits h join public.habit_categories c on c.id=h.category
      where h.id=case when tg_op='DELETE' then old.habit else new.habit end;
  elsif tg_table_name='habits' then
    select c.owner into member from public.habit_categories c
      where c.id=case when tg_op='DELETE' then old.category else new.category end;
  else
    select c.owner into member from public.habit_categories c
      where c.id=case when tg_op='DELETE' then old.category else new.category end;
  end if;
  perform public.sync_habit_xp(member);
  return null;
end
$$;
revoke execute on function public.sync_habit_xp(uuid),public.refresh_habit_xp() from public,anon,authenticated;

drop trigger if exists sync_checkin_xp on public.habit_checkins;
create trigger sync_checkin_xp after insert or update or delete on public.habit_checkins
  for each row execute function public.refresh_habit_xp();
drop trigger if exists sync_restore_xp on public.habit_restores;
create trigger sync_restore_xp after insert or delete on public.habit_restores
  for each row execute function public.refresh_habit_xp();
drop trigger if exists sync_schedule_xp on public.habits;
create trigger sync_schedule_xp after insert or update or delete on public.habits
  for each row execute function public.refresh_habit_xp();

-- Include habit history from before Phase 6 without creating duplicate awards.
select public.sync_habit_xp(owner) from (select distinct owner from public.habit_categories) members;

create or replace function public.progress_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  period text := coalesce(payload->>'period','week');
  period_offset integer := coalesce((payload->>'offset')::integer,0);
  filter_category text := nullif(lower(trim(left(payload->>'category',45))),'');
  utc_today date := (statement_timestamp() at time zone 'UTC')::date;
  first_day date;
  next_day date;
  page_rows jsonb;
  filters jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to see progress.';
  end if;
  if operation='summary' then
    return (
      with stats as (
        select coalesce(sum(points),0) as xp,
          count(*) filter(where award='habit') as checkins,
          count(distinct category_key) filter(where award='habit') as categories,
          coalesce(max(split_part(source_key,'/',2)::integer) filter(where award='streak'),0) as milestone,
          count(*) filter(where award='weekly') as weekly_goals,
          count(*) filter(where award='monthly') as monthly_goals
        from public.xp_transactions where owner=me
      )
      select to_jsonb(stats)||jsonb_build_object(
        'level',1+xp/100,'progress',xp%100,
        'badges',jsonb_build_object(
          'first_checkin',checkins>=1,'ten_checkins',checkins>=10,
          'three_categories',categories>=3,'three_day_streak',milestone>=3,
          'seven_day_streak',milestone>=7,'thirty_day_streak',milestone>=30,
          'weekly_goal',weekly_goals>=1,'monthly_goal',monthly_goals>=1,
          'level_five',xp>=400
        )
      ) from stats
    );
  end if;

  if operation<>'leaderboard' or period not in ('week','month','all') or period_offset not between 0 and 1200 then
    raise exception 'Choose a valid leaderboard period.';
  end if;
  if period='week' then
    first_day := date_trunc('week',utc_today::timestamp)::date - period_offset*7;
    next_day := first_day + 7;
  elsif period='month' then
    first_day := (date_trunc('month',utc_today::timestamp)-make_interval(months=>period_offset))::date;
    next_day := (first_day+interval '1 month')::date;
  end if;

  with circle as (
    select me as id union all
    select case when f.low_id=me then f.high_id else f.low_id end
    from public.friendships f where me in (f.low_id,f.high_id) and f.accepted
  ), scores as (
    select p.id,p.username,p.display_name,
      coalesce(sum(x.points) filter(where (first_day is null or x.earned_on>=first_day and x.earned_on<next_day)
        and (filter_category is null or x.category_key=filter_category)),0) as xp,
      1+coalesce(sum(x.points),0)/100 as level
    from circle join public.profiles p on p.id=circle.id
    left join public.xp_transactions x on x.owner=p.id
    group by p.id
  ), ranked as (
    select *,case when xp>0 then dense_rank() over(order by xp desc) end as rank from scores
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by r.xp desc,r.username),'[]') into page_rows from ranked r;

  select coalesce(jsonb_agg(to_jsonb(item) order by item.label),'[]') into filters from (
    select x.category_key as key,min(x.category_label) as label
    from public.xp_transactions x
    where (x.owner=me or public.is_chat_friend(x.owner)) and x.category_key is not null
    group by x.category_key
  ) item;
  return jsonb_build_object('rows',page_rows,'categories',filters,'from',first_day,'until',next_day,'period',period);
end
$$;
revoke execute on function public.progress_action(text,jsonb) from public,anon;
grant execute on function public.progress_action(text,jsonb) to authenticated;
commit;
