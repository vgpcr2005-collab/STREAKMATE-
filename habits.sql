begin;
create table if not exists public.habit_preferences (
  owner uuid primary key references public.profiles on delete cascade,
  timezone text not null
);
create table if not exists public.habit_categories (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  name text not null check(length(name) between 1 and 45)
);
create unique index if not exists habit_category_name on public.habit_categories(owner,lower(name));

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  category uuid not null references public.habit_categories on delete cascade,
  name text not null check(length(name) between 1 and 64),
  target integer not null check(target between 1 and 100000),
  unit text not null check(length(unit) between 1 and 24),
  weekdays smallint[] not null check(cardinality(weekdays) between 1 and 7
    and weekdays <@ array[1,2,3,4,5,6,7]::smallint[] and array_position(weekdays,null) is null),
  starts_on date not null,
  ends_before date check(ends_before>starts_on),
  reminder time
);
create index if not exists habits_by_category on public.habits(category,starts_on);
create table if not exists public.habit_checkins (
  habit uuid references public.habits on delete cascade,
  day date,
  amount integer not null check(amount between 0 and 100000),
  proof bytea check(octet_length(proof) between 12 and 450000),
  primary key(habit,day)
);
create table if not exists public.habit_restores (
  category uuid references public.habit_categories on delete cascade,
  day date,
  primary key(category,day)
);
alter table public.habit_preferences enable row level security;
alter table public.habit_categories enable row level security;
alter table public.habits enable row level security;
alter table public.habit_checkins enable row level security;
alter table public.habit_restores enable row level security;
revoke all on public.habit_preferences,public.habit_categories,public.habits,
  public.habit_checkins,public.habit_restores from anon,authenticated;

-- A category day is complete when every scheduled habit hits its target.
create or replace function public.habit_category_days(category_id uuid, first_day date, last_day date)
returns table(day date, scheduled integer, completed integer, restored boolean)
language sql stable set search_path='' as $$
  select date_series.day::date,count(h.id)::integer,
    count(h.id) filter(where c.amount>=h.target)::integer,
    exists(select from public.habit_restores r where r.category=category_id and r.day=date_series.day::date)
  from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') date_series(day)
  join public.habits h on h.category=category_id and date_series.day::date>=h.starts_on
    and (h.ends_before is null or date_series.day::date<h.ends_before)
    and extract(isodow from date_series.day)::smallint=any(h.weekdays)
  left join public.habit_checkins c on c.habit=h.id and c.day=date_series.day::date
  group by date_series.day
$$;
revoke execute on function public.habit_category_days(uuid,date,date) from public,anon,authenticated;

create or replace function public.habit_action(operation text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  tz text;
  today date;
  current_month date;
  selected_month date;
  selected_day date;
  category_id uuid;
  habit_id uuid;
  category_name text;
  habit_row public.habits%rowtype;
  day_row record;
  chosen_days smallint[];
  amount integer;
  encoded text;
  photo bytea;
  result jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to track habits.';
  end if;

  select timezone into tz from public.habit_preferences where owner=me;
  if tz is null then
    tz := left(coalesce(payload->>'timezone','UTC'),100);
    if not exists(select from pg_timezone_names where name=tz) then tz := 'UTC'; end if;
    insert into public.habit_preferences values(me,tz) on conflict do nothing;
    select timezone into tz from public.habit_preferences where owner=me;
  end if;
  today := (statement_timestamp() at time zone tz)::date;
  current_month := date_trunc('month',today)::date;

  if operation='overview' then
    selected_month := coalesce(date_trunc('month',(payload->>'month')::date)::date,current_month);
    if selected_month<'1900-01-01' or selected_month>current_month then raise exception 'Choose a past or current month.'; end if;
    return jsonb_build_object(
      'today',today,'month',selected_month,'timezone',tz,
      'localTime',to_char(statement_timestamp() at time zone tz,'HH24:MI'),
      'categories',coalesce((
        select jsonb_agg(to_jsonb(item) order by item.name) from (
          select cat.id,cat.name,stats.current_streak,stats.longest_streak,
            3-(select count(*) from public.habit_restores r where r.category=cat.id and r.day>=current_month and r.day<today) as restores_left,
            coalesce(calendar.days,'[]'::jsonb) as days
          from public.habit_categories cat
          left join lateral (
            with days as (
              select d.*,d.restored or d.completed=d.scheduled as successful
              from public.habit_category_days(cat.id,(select min(h.starts_on) from public.habits h where h.category=cat.id),today) d
            ), runs as (
              select day,successful,count(*) filter(where not successful) over(order by day) as segment
              from days where day<today or successful
            ), lengths as (
              select segment,count(*) filter(where successful) as length from runs group by segment
            )
            select coalesce((select length from lengths order by segment desc limit 1),0) as current_streak,
              coalesce(max(length),0) as longest_streak from lengths
          ) stats on true
          left join lateral (
            select jsonb_agg(to_jsonb(d) order by d.day) as days
            from public.habit_category_days(cat.id,selected_month,least(today,(selected_month+interval '1 month - 1 day')::date)) d
          ) calendar on true where cat.owner=me
        ) item
      ),'[]'::jsonb),
      'habits',coalesce((
        select jsonb_agg(to_jsonb(item) order by item.name) from (
          select h.*,cat.name as category_name,extract(isodow from today)::smallint=any(h.weekdays) as scheduled,
            coalesce(c.amount,0) as amount,c.proof is not null as has_proof
          from public.habits h join public.habit_categories cat on cat.id=h.category
          left join public.habit_checkins c on c.habit=h.id and c.day=today
          where cat.owner=me and (h.ends_before is null or h.ends_before>today)
        ) item
      ),'[]'::jsonb)
    );
  end if;

  -- Serialize a member's updates so concurrent restores cannot overspend.
  if operation in ('create','checkin','archive','restore') then
    perform pg_advisory_xact_lock(hashtextextended('habits:'||me::text,0));
  end if;

  if operation='create' then
    category_name := trim(coalesce(payload->>'category',''));
    if length(category_name) not between 1 and 45 then raise exception 'Enter a category name of 1 to 45 characters.'; end if;
    select id into category_id from public.habit_categories where owner=me and lower(name)=lower(category_name);
    if category_id is null then
      insert into public.habit_categories(owner,name) values(me,category_name) returning id into category_id;
    end if;
    select array_agg(distinct value::smallint order by value::smallint) into chosen_days
      from jsonb_array_elements_text(payload->'weekdays') as item(value);
    if chosen_days is null then raise exception 'Choose at least one scheduled day.'; end if;
    insert into public.habits(category,name,target,unit,weekdays,starts_on,reminder)
      values(category_id,trim(payload->>'name'),(payload->>'target')::integer,trim(payload->>'unit'),chosen_days,
        today,nullif(payload->>'reminder','')::time) returning id into habit_id;
    return to_jsonb(habit_id);
  end if;

  if operation in ('restore','day') then
    category_id := (payload->>'categoryId')::uuid;
    selected_day := (payload->>'day')::date;
    if selected_day is null or selected_day>today or not exists(
      select from public.habit_categories where id=category_id and owner=me
    ) then raise exception 'Category or date unavailable.'; end if;
    if operation='day' then
      select coalesce(jsonb_agg(to_jsonb(item) order by item.name),'[]') into result from (
        select h.id,h.name,h.target,h.unit,coalesce(c.amount,0) as amount,c.proof is not null as has_proof
        from public.habits h left join public.habit_checkins c on c.habit=h.id and c.day=selected_day
        where h.category=category_id and selected_day>=h.starts_on
          and (h.ends_before is null or selected_day<h.ends_before)
          and extract(isodow from selected_day)::smallint=any(h.weekdays)
      ) item;
      return result;
    end if;
    if selected_day<current_month or selected_day>=today then
      raise exception 'Choose a past day from this month.';
    end if;
    select * into day_row from public.habit_category_days(category_id,selected_day,selected_day);
    if not found or day_row.restored or day_row.completed=day_row.scheduled then
      raise exception 'Choose a scheduled day with an incomplete check-in.';
    end if;
    if not exists(
      select from public.habit_category_days(category_id,
        (select min(starts_on) from public.habits where category=category_id),selected_day-1) d
      where d.completed=d.scheduled
    ) then raise exception 'Complete a category day before using a restore on a later miss.'; end if;
    if (select count(*) from public.habit_restores where category=category_id and day>=current_month and day<today)>=3 then
      raise exception 'All three restores for this category have been used this month.';
    end if;
    insert into public.habit_restores values(category_id,selected_day);
    return 'true';
  end if;

  habit_id := (payload->>'habitId')::uuid;
  select h.* into habit_row from public.habits h join public.habit_categories c on c.id=h.category
    where h.id=habit_id and c.owner=me;
  if not found then raise exception 'Habit unavailable.'; end if;
  if operation='proof' then
    selected_day := (payload->>'day')::date;
    return (select to_jsonb(replace(encode(proof,'base64'),chr(10),'')) from public.habit_checkins
      where habit=habit_id and day=selected_day and proof is not null);
  end if;
  if operation='archive' then
    update public.habits set ends_before=today+1 where id=habit_id and ends_before is null;
    return 'true';
  end if;
  if operation<>'checkin' then raise exception 'Habit action unavailable.'; end if;
  if (payload->>'day')::date is distinct from today then raise exception 'The day has changed. Refresh and try again.'; end if;
  if today<habit_row.starts_on or habit_row.ends_before<=today
    or not extract(isodow from today)::smallint=any(habit_row.weekdays) then
    raise exception 'This habit is off schedule today.';
  end if;
  amount := (payload->>'amount')::integer;
  encoded := payload->>'photo';
  if encoded is not null then
    if length(encoded)>600000 or encoded !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid photo.'; end if;
    photo := decode(encoded,'base64');
    if substring(photo from 1 for 4)<>decode('52494646','hex')
      or substring(photo from 9 for 4)<>decode('57454250','hex') then raise exception 'Invalid WebP photo.'; end if;
  end if;
  insert into public.habit_checkins as c(habit,day,amount,proof) values(habit_id,today,amount,photo)
    on conflict(habit,day) do update set amount=excluded.amount,
      proof=case when coalesce((payload->>'removePhoto')::boolean,false) then null else coalesce(excluded.proof,c.proof) end;
  return 'true';
end
$$;
revoke execute on function public.habit_action(text,jsonb) from public,anon;
grant execute on function public.habit_action(text,jsonb) to authenticated;
commit;
