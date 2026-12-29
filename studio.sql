begin;
create table if not exists public.studio_members(
 owner uuid primary key references public.profiles on delete cascade,
 seen timestamptz, visible boolean not null default false,
 frame text not null default 'plain', theme text not null default 'night'
);
create table if not exists public.studio_visits(
 owner uuid references public.profiles on delete cascade, day date, primary key(owner,day)
);
create table if not exists public.studio_notes(
 owner uuid references public.profiles on delete cascade, day date, body text not null check(length(body)<=4000), primary key(owner,day)
);
create table if not exists public.studio_stories(
 id uuid primary key default gen_random_uuid(), owner uuid not null references public.profiles on delete cascade,
 body text not null check(length(body) between 1 and 240), created timestamptz not null default now()
);
create index if not exists studio_expiry on public.studio_stories(created);
create table if not exists public.studio_rooms(
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 48),
 members uuid[] not null
);
create table if not exists public.studio_lines(
 id bigint generated always as identity primary key, room uuid references public.studio_rooms on delete cascade,
 owner uuid not null references public.profiles on delete cascade, body text not null check(length(body) between 1 and 1000),
 created timestamptz not null default now()
);
create index if not exists studio_room_lines on public.studio_lines(room,id);
create table if not exists public.studio_nudges(
 owner uuid references public.profiles on delete cascade, peer uuid references public.profiles on delete cascade,
 day date, primary key(owner,peer,day)
);
do $$
declare t text;
begin
 foreach t in array array['studio_members','studio_visits','studio_notes','studio_stories','studio_rooms','studio_lines','studio_nudges'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;

-- Every participant must remain friends with every other participant.
create or replace function public.studio_connected(ids uuid[]) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid()=any(ids) and not exists(
 select from unnest(ids) a cross join unnest(ids) b where a<b and not exists(
 select from public.friendships where low_id=a and high_id=b and accepted))
$$;
revoke all on function public.studio_connected(uuid[]) from public,anon,authenticated;

create or replace function public.studio_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 today date:=(now() at time zone 'UTC')::date;
 content text:=trim(coalesce(payload->>'body',''));
 peer uuid:=(payload->>'peer')::uuid;
 rid uuid:=(payload->>'room')::uuid;
 ids uuid[];
 result jsonb;
 coins bigint;
 visits int;
 bonus int:=0;
begin
 if me is null or not exists(select from public.profiles where id=me) then raise exception 'Complete your profile first.'; end if;
 if operation in ('visit','style','presence','wallet') then
  insert into public.studio_members(owner) values(me) on conflict do nothing;
  if operation='visit' then
   insert into public.studio_visits values(me,today) on conflict do nothing;
   if found then bonus:=5; end if;
   update public.studio_members set seen=now() where owner=me and visible;
  elsif operation='presence' then
   update public.studio_members set visible=(payload->>'visible')::boolean,seen=case when (payload->>'visible')::boolean then now() end where owner=me;
  end if;
  select count(*) into visits from public.studio_visits where owner=me;
  select visits*5+coalesce(sum(points),0)/10 into coins from public.xp_transactions where owner=me;
  if operation='style' then
   if payload->>'theme' not in ('night','day','ocean','rose') or payload->>'frame' not in ('plain','gold','aura')
    or (payload->>'theme'='rose' and coins<15) or (payload->>'frame'='aura' and coins<25)
    or (payload->>'frame'='gold' and coins<5) then raise exception 'Style locked.'; end if;
   update public.studio_members set theme=payload->>'theme',frame=payload->>'frame' where owner=me;
  end if;
  return (select jsonb_build_object('visits',visits,'coins',coins,'bonus',bonus,'theme',theme,'frame',frame,'visible',visible)
    from public.studio_members where owner=me);
 elsif operation='beat' then
  update public.studio_members set seen=now() where owner=me and visible;
 elsif operation='note' then
  if length(content)>4000 then raise exception 'Keep entries under 4,001 characters.'; end if;
  insert into public.studio_notes values(me,(payload->>'day')::date,content)
    on conflict(owner,day) do update set body=excluded.body;
 elsif operation='journal' then
  return coalesce((select to_jsonb(body) from public.studio_notes where owner=me and day=(payload->>'day')::date),'""');
 elsif operation='story' then
  if length(content) not between 1 and 240 then raise exception 'Write a short update.'; end if;
  delete from public.studio_stories where created<=now()-interval '24 hours';
  insert into public.studio_stories(owner,body) values(me,content);
 elsif operation='remove_story' then
  delete from public.studio_stories where owner=me and id=(payload->>'id')::uuid;
 elsif operation='nudge' then
  if not public.is_chat_friend(peer) then raise exception 'Friends only.'; end if;
  insert into public.studio_nudges values(me,peer,today) on conflict do nothing;
  if not found then raise exception 'Already nudged today.'; end if;
  perform public.chat_action('send',jsonb_build_object('peer',peer,'clientId',gen_random_uuid(),'body','🔥 Quick reminder to check in today. You’ve got this!'));
 elsif operation='room' then
  select array_agg(distinct id) into ids from (select me id union select value::uuid from jsonb_array_elements_text(payload->'members')) q;
  if cardinality(ids) not between 3 and 12 or not public.studio_connected(ids) or length(content) not between 1 and 48
    then raise exception 'Choose a name and 2–11 friends who are also friends with each other.'; end if;
  insert into public.studio_rooms(title,members) values(content,ids) returning id into rid;
  return to_jsonb(rid);
 elsif operation in ('lines','post','leave') then
  select members into ids from public.studio_rooms where id=rid and me=any(members) for update;
  if not found then raise exception 'Group unavailable.'; end if;
  if operation='leave' then
   update public.studio_rooms set members=array_remove(members,me) where id=rid;
   return '{}'::jsonb;
  end if;
  if not public.studio_connected(ids) then raise exception 'Group paused because a friendship changed.'; end if;
  if operation='post' then
   if length(content) not between 1 and 1000 then raise exception 'Enter a message.'; end if;
   insert into public.studio_lines(room,owner,body) values(rid,me,content);
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by id),'[]') from (
   select l.id,l.body,l.created,l.owner,p.display_name from public.studio_lines l join public.profiles p on p.id=l.owner
   where l.room=rid and (l.owner=me or public.is_chat_friend(l.owner)) order by l.id desc limit 100) q);
 elsif operation='circle' then
  return jsonb_build_object(
   'friends',(select coalesce(jsonb_agg(to_jsonb(q) order by display_name),'[]') from (
    select p.id,p.display_name,p.username,m.frame,case when m.visible then m.seen end as seen,
    exists(select from public.studio_nudges n where n.owner=me and n.peer=p.id and n.day=today) nudged,
    (select count(*) from (
      select distinct earned_on, dense_rank() over(order by earned_on desc) pos,
       max(earned_on) over() latest from public.xp_transactions where owner=p.id and award='habit' and earned_on<=today
    ) d where latest>=today-1 and latest-earned_on=pos-1) streak
    from public.profiles p left join public.studio_members m on m.owner=p.id where p.id=me or public.is_chat_friend(p.id)
   ) q),
   'stories',(select coalesce(jsonb_agg(to_jsonb(s) order by created desc),'[]') from public.studio_stories s
    where created>now()-interval '24 hours' and (owner=me or public.is_chat_friend(owner))),
   'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',title,'size',cardinality(members),
    'active',public.studio_connected(members),'latest',(select max(created) from public.studio_lines where room=r.id))),'[]')
    from public.studio_rooms r where me=any(members)));
 else raise exception 'Unknown studio action.';
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.studio_action(text,jsonb) from public,anon;
grant execute on function public.studio_action(text,jsonb) to authenticated;
commit;
