begin;
create table if not exists public.group_challenges (
  id uuid primary key default gen_random_uuid(),
  organizer uuid not null references public.profiles on delete cascade,
  title text not null check(length(trim(title)) between 1 and 64),
  description text not null default '' check(length(description)<=300),
  category_label text check(length(trim(category_label)) between 1 and 45),
  starts_on date not null,
  ends_on date not null,
  goal_days integer not null,
  created_at timestamptz not null default clock_timestamp(),
  check(ends_on-starts_on between 0 and 89 and goal_days between 1 and ends_on-starts_on+1)
);
create table if not exists public.challenge_members (
  challenge_id uuid references public.group_challenges on delete cascade,
  member uuid references public.profiles on delete cascade,
  state text not null check(state in ('invited','joined','declined','cancelled','left')),
  invited_at timestamptz not null default clock_timestamp(),
  seen boolean not null default false,
  joined_on date,
  primary key(challenge_id,member),
  check((state='joined')=(joined_on is not null))
);
alter table public.group_challenges alter column ends_on drop not null;
alter table public.group_challenges alter column goal_days drop not null;
create table if not exists public.challenge_checkins (
  challenge_id uuid not null,
  member uuid not null,
  day date not null,
  photo bytea check(octet_length(photo) between 12 and 450000),
  primary key(challenge_id,member,day),
  foreign key(challenge_id,member) references public.challenge_members on delete cascade
);
create index if not exists challenge_member_circle on public.challenge_members(member,state,challenge_id);
alter table public.group_challenges enable row level security;
alter table public.challenge_members enable row level security;
alter table public.challenge_checkins enable row level security;
revoke all on public.group_challenges,public.challenge_members,public.challenge_checkins from anon,authenticated;
grant select on public.challenge_members to authenticated;

create or replace function public.can_view_challenge(group_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from public.group_challenges c join public.challenge_members m on m.challenge_id=c.id
    where c.id=group_id and m.member=auth.uid() and public.can_view_member(c.organizer,false)
      and (m.state='joined' or (m.state='invited' and public.is_chat_friend(c.organizer)))
  )
$$;
revoke execute on function public.can_view_challenge(uuid) from public,anon;
grant execute on function public.can_view_challenge(uuid) to authenticated;
drop policy if exists own_challenge_membership on public.challenge_members;
create policy own_challenge_membership on public.challenge_members for select to authenticated
  using(member=auth.uid() and public.can_view_challenge(challenge_id));

create or replace function public.challenge_completed_dates(
  group_id uuid, person uuid, first_day date, last_day date, category_label text, keep_habit_days boolean
)
returns table(day date) language sql stable set search_path='' as $$
  select c.day from public.challenge_checkins c
    where c.challenge_id=$1 and c.member=$2 and c.day between $3 and $4
  union
  select x.earned_on from public.xp_transactions x
    where $6 and x.owner=$2 and x.award='habit' and x.earned_on between $3 and $4
      and ($5 is null or x.category_key=lower($5))
$$;
revoke execute on function public.challenge_completed_dates(uuid,uuid,date,date,text,boolean) from public,anon,authenticated;

create or replace function public.challenge_streak(
  group_id uuid, person uuid, first_day date, last_day date, category_label text, keep_habit_days boolean
)
returns table(days bigint,current_streak bigint,longest_streak bigint,ticked_today boolean)
language sql stable set search_path='' as $$
  with completed as (
    select day,day-(row_number() over(order by day))::integer as run
    from public.challenge_completed_dates($1,$2,$3,$4,$5,$6)
  ), runs as (
    select max(day) as last_tick,count(*) as streak from completed group by run
  )
  select coalesce(sum(streak),0)::bigint,
    coalesce(max(streak) filter(where last_tick>=$4-1),0),
    coalesce(max(streak),0),
    coalesce(bool_or(last_tick=$4),false)
  from runs
$$;
revoke execute on function public.challenge_streak(uuid,uuid,date,date,text,boolean) from public,anon,authenticated;

create or replace function public.challenge_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  group_id uuid := (payload->>'challengeId')::uuid;
  target_id uuid := (payload->>'memberId')::uuid;
  today date := (statement_timestamp() at time zone 'UTC')::date;
  selected_day date;
  name text;
  proof bytea;
  encoded text;
  group_row public.group_challenges%rowtype;
  membership text;
  result jsonb;
  scores jsonb;
  outgoing jsonb;
  history jsonb;
  recipients jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to join challenges.';
  end if;

  if operation in ('unread','alerts','seen') then
    if operation='unread' then
      return to_jsonb((
        select count(*) from public.challenge_members m join public.group_challenges c on c.id=m.challenge_id
        where m.member=me and m.state='invited' and not m.seen and (c.ends_on is null or c.ends_on>=today)
          and public.can_view_challenge(c.id)
      ));
    elsif operation='seen' then
      update public.challenge_members m set seen=true from public.group_challenges c
        where m.challenge_id=c.id and m.member=me and m.state='invited' and not m.seen
          and (c.ends_on is null or c.ends_on>=today) and public.can_view_challenge(c.id);
      return 'true';
    else
      select coalesce(jsonb_agg(to_jsonb(a) order by a.invited_at desc),'[]') into result from (
        select c.id,c.id as challenge_id,c.title,m.invited_at,m.seen,p.username,'challenge_invite' as kind
        from public.challenge_members m join public.group_challenges c on c.id=m.challenge_id
        join public.profiles p on p.id=c.organizer
        where m.member=me and m.state='invited' and (c.ends_on is null or c.ends_on>=today) and public.can_view_challenge(c.id)
        order by m.invited_at desc limit 50
      ) a;
      return result;
    end if;
  end if;

  if operation='list' then
    select coalesce(jsonb_agg(to_jsonb(item) order by (item.state='invited') desc,item.created_at desc,item.title),'[]')
    into result from (
      select c.*,p.username as organizer_name,m.state,s.days,s.current_streak,
        today between c.starts_on and coalesce(c.ends_on,today) and s.ticked_today as ticked_today
      from public.challenge_members m join public.group_challenges c on c.id=m.challenge_id
      join public.profiles p on p.id=c.organizer
      left join lateral public.challenge_streak(c.id,me,greatest(c.starts_on,m.joined_on),
        least(today,c.ends_on),c.category_label,c.ends_on is not null) s on m.state='joined'
      where m.member=me and (m.state<>'invited' or c.ends_on is null or c.ends_on>=today) and public.can_view_challenge(c.id)
    ) item;
    return jsonb_build_object('today',today,'challenges',result);
  end if;

  if operation='create' then
    name := trim(coalesce(payload->>'title',''));
    if length(name) not between 1 and 64 then raise exception 'Enter a challenge name of 1 to 64 characters.'; end if;
    insert into public.group_challenges(organizer,title,starts_on)
      values(me,name,today) returning id into group_id;
    insert into public.challenge_members(challenge_id,member,state,joined_on,seen)
      values(group_id,me,'joined',today,true);
    return jsonb_build_object('id',group_id);
  end if;

  if operation in ('detail','proof') then
    select * into group_row from public.group_challenges where id=group_id;
  else
    select * into group_row from public.group_challenges where id=group_id for update;
  end if;
  if not found or not public.can_view_challenge(group_id) then raise exception 'Challenge unavailable.'; end if;
  select state into membership from public.challenge_members where challenge_id=group_id and member=me;

  if operation='proof' and membership='joined' then
    target_id := coalesce(target_id,me);
    selected_day := (payload->>'day')::date;
    select c.photo into proof
    from public.challenge_checkins c
    join public.challenge_members m on m.challenge_id=c.challenge_id and m.member=c.member
    where c.challenge_id=group_id and c.member=target_id and c.day=selected_day
      and m.state='joined' and c.day>=m.joined_on and public.can_view_member(c.member,false)
      and not exists(select from public.friend_blocks b
        where (b.owner,b.target) in ((c.member,group_row.organizer),(group_row.organizer,c.member)));
    if proof is null then raise exception 'Photo unavailable.'; end if;
    return to_jsonb(replace(encode(proof,'base64'),chr(10),''));
  end if;

  if operation in ('tick','untick') and membership='joined' then
    selected_day := (payload->>'day')::date;
    if selected_day is distinct from today then raise exception 'You can only check in for today.'; end if;
    if today<group_row.starts_on or today>group_row.ends_on then raise exception 'This challenge is inactive.'; end if;
    if operation='untick' then
      delete from public.challenge_checkins where challenge_id=group_id and member=me and day=today;
    else
      encoded := payload->>'photo';
      if encoded is not null then
        if length(encoded)>600000 or encoded !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid photo.'; end if;
        proof := decode(encoded,'base64');
        if substring(proof from 1 for 4)<>decode('52494646','hex')
          or substring(proof from 9 for 4)<>decode('57454250','hex') then raise exception 'Invalid WebP photo.'; end if;
      end if;
      insert into public.challenge_checkins as c(challenge_id,member,day,photo)
        values(group_id,me,today,proof)
        on conflict(challenge_id,member,day) do update set photo=coalesce(excluded.photo,c.photo);
    end if;
    select coalesce(jsonb_agg(m.member),'[]') into recipients from public.challenge_members m
      where m.challenge_id=group_id and m.state='joined' and m.member<>me and public.can_view_member(m.member,false);
    return jsonb_build_object('id',group_id,'recipients',recipients);
  end if;

  if operation='detail' then
    if membership='joined' then
      with totals as (
        select p.id,p.username,p.display_name,s.days,s.current_streak,s.longest_streak,
          c.day is not null as manual_tick,c.photo is not null as has_photo,
          today between group_row.starts_on and coalesce(group_row.ends_on,today) and s.ticked_today as ticked_today
        from public.challenge_members m join public.profiles p on p.id=m.member
        cross join lateral public.challenge_streak(group_id,p.id,greatest(group_row.starts_on,m.joined_on),
          least(today,group_row.ends_on),group_row.category_label,group_row.ends_on is not null) s
        left join public.challenge_checkins c on c.challenge_id=m.challenge_id and c.member=m.member and c.day=today
        where m.challenge_id=group_id and m.state='joined' and public.can_view_member(p.id,false)
          and (p.id=group_row.organizer or public.can_view_member(group_row.organizer,false))
          and not exists (
            select from public.friend_blocks b
            where (b.owner,b.target) in ((p.id,group_row.organizer),(group_row.organizer,p.id))
          )
      ), ranked as (
        select *,case when days>0 then dense_rank() over(order by days desc) end as rank from totals
      )
      select coalesce(jsonb_agg(to_jsonb(r) order by r.days desc,r.username),'[]') into scores from ranked r;
      select coalesce(jsonb_agg(to_jsonb(item) order by item.day),'[]') into history from (
        select d.day::date as day,e.day is not null as ticked,c.photo is not null as has_photo
        from public.challenge_members m
        cross join lateral generate_series(greatest(group_row.starts_on,m.joined_on,today-6)::timestamp,
          least(today,group_row.ends_on)::timestamp,interval '1 day') d(day)
        left join lateral public.challenge_completed_dates(group_id,me,d.day::date,d.day::date,
          group_row.category_label,group_row.ends_on is not null) e on true
        left join public.challenge_checkins c on c.challenge_id=group_id and c.member=me and c.day=d.day::date
        where m.challenge_id=group_id and m.member=me
      ) item;
    end if;
    if group_row.organizer=me then
      select coalesce(jsonb_agg(to_jsonb(item) order by item.username),'[]') into outgoing from (
        select p.id,p.username,p.display_name,m.state
        from public.challenge_members m join public.profiles p on p.id=m.member
        where m.challenge_id=group_id and m.state='invited' and public.is_chat_friend(p.id)
      ) item;
    end if;
    return to_jsonb(group_row)||jsonb_build_object('today',today,'state',membership,
      'scores',coalesce(scores,'[]'::jsonb),'invites',coalesce(outgoing,'[]'::jsonb),'history',coalesce(history,'[]'::jsonb),
      'organizer_name',(select username from public.profiles where id=group_row.organizer));
  end if;

  if operation in ('invite','cancel_invite') and group_row.organizer=me then
    if target_id is null or target_id=me then raise exception 'Choose an accepted friend.'; end if;
    perform pg_advisory_xact_lock(hashtextextended(least(me,target_id)::text||greatest(me,target_id)::text,0));
    if operation='invite' then
      if group_row.ends_on<today then raise exception 'This challenge has ended.'; end if;
      if not public.is_chat_friend(target_id) then raise exception 'Choose an accepted friend.'; end if;
      insert into public.challenge_members as m(challenge_id,member,state)
        values(group_id,target_id,'invited')
        on conflict(challenge_id,member) do update set state='invited',invited_at=clock_timestamp(),seen=false
        where m.state not in ('invited','joined');
      if not found then raise exception 'This friend is already invited or has joined.'; end if;
    else
      update public.challenge_members set state='cancelled',seen=true
        where challenge_id=group_id and member=target_id and state='invited';
      if not found then raise exception 'Invitation unavailable.'; end if;
    end if;
    return jsonb_build_object('id',group_id,'recipients',jsonb_build_array(target_id));
  end if;

  if operation in ('join','decline') and membership='invited' then
    perform pg_advisory_xact_lock(hashtextextended(
      least(me,group_row.organizer)::text||greatest(me,group_row.organizer)::text,0));
    if not public.is_chat_friend(group_row.organizer) then raise exception 'Invitation unavailable.'; end if;
    if operation='join' and group_row.ends_on<today then raise exception 'This challenge has ended.'; end if;
    update public.challenge_members
      set state=case when operation='join' then 'joined' else 'declined' end,
        joined_on=case when operation='join' then today end,seen=true
      where challenge_id=group_id and member=me;
  elsif operation='leave' and membership='joined' and group_row.organizer<>me then
    update public.challenge_members set state='left',joined_on=null
      where challenge_id=group_id and member=me;
  else
    raise exception 'Challenge action unavailable.';
  end if;
  return jsonb_build_object('id',group_id,'recipients',jsonb_build_array(me,group_row.organizer));
end
$$;
revoke execute on function public.challenge_action(text,jsonb) from public,anon;
grant execute on function public.challenge_action(text,jsonb) to authenticated;
drop function if exists public.challenge_days(uuid,date,date,text);

do $$ begin
  if exists (select from pg_publication where pubname='supabase_realtime')
    and not exists (select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='challenge_members') then
    alter publication supabase_realtime add table public.challenge_members;
  end if;
end $$;
commit;
