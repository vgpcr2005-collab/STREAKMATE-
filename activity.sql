begin;
create table if not exists public.activity_posts (
  id bigint generated always as identity primary key,
  author uuid not null references public.profiles on delete cascade,
  caption text not null default '' check(length(caption)<=500),
  kind text not null check(kind in ('habit','milestone')),
  visibility text not null default 'friends' check(visibility in ('friends','private')),
  label text not null,
  source_habit uuid references public.habits on delete cascade,
  source_day date,
  source_category uuid references public.habit_categories on delete cascade,
  milestone integer check(milestone in (3,7,14,30,60,100)),
  photo bytea,
  created_at timestamptz not null default clock_timestamp(),
  check(
    (kind='habit' and source_habit is not null and source_day is not null and photo is not null and milestone is null)
    or (kind='milestone' and source_category is not null and milestone is not null and photo is null)
  ),
  unique(source_habit,source_day),
  unique(source_category,milestone)
);
create index if not exists activity_author on public.activity_posts(author,id desc);
create table if not exists public.activity_votes (
  post_id bigint references public.activity_posts on delete cascade,
  member uuid references public.profiles on delete cascade,
  kind text check(kind in ('like','🔥','💪','🎉','👏','❤️')),
  primary key(post_id,member,kind)
);
create unique index if not exists activity_one_emoji on public.activity_votes(post_id,member) where kind<>'like';
create table if not exists public.activity_comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.activity_posts on delete cascade,
  author uuid not null references public.profiles on delete cascade,
  body text not null check(length(trim(body)) between 1 and 300),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists activity_comment_post on public.activity_comments(post_id,id desc);
create table if not exists public.activity_alerts (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.activity_posts on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  actor uuid not null references public.profiles on delete cascade,
  kind text not null check(kind in ('habit','milestone','like','reaction','comment')),
  created_at timestamptz not null default clock_timestamp(),
  seen boolean not null default false,
  unique(post_id,recipient,actor,kind),
  check(recipient<>actor)
);
create index if not exists activity_alert_recipient on public.activity_alerts(recipient,id desc);

alter table public.activity_posts enable row level security;
alter table public.activity_votes enable row level security;
alter table public.activity_comments enable row level security;
alter table public.activity_alerts enable row level security;
revoke all on public.activity_posts,public.activity_votes,public.activity_comments,public.activity_alerts from anon,authenticated;
grant select on public.activity_alerts to authenticated;

create or replace function public.can_view_activity(post_id bigint)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.activity_posts p where p.id=post_id and
    (p.author=auth.uid() or (p.visibility='friends' and public.is_chat_friend(p.author))))
$$;
revoke execute on function public.can_view_activity(bigint) from public,anon;
grant execute on function public.can_view_activity(bigint) to authenticated;
drop policy if exists own_activity_alert on public.activity_alerts;
create policy own_activity_alert on public.activity_alerts for select to authenticated using (
  recipient=auth.uid() and public.is_chat_friend(actor) and public.can_view_activity(post_id)
);

create or replace function public.activity_action(operation text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  entry_id bigint := (payload->>'postId')::bigint;
  cursor_id bigint := (payload->>'cursor')::bigint;
  comment_id bigint;
  habit_id uuid;
  category_id uuid;
  proof_day date;
  level integer;
  audience text;
  today date;
  longest_streak bigint;
  label text;
  photo bytea;
  body text;
  vote_kind text;
  alert_kind text;
  post public.activity_posts%rowtype;
  recipients jsonb := '[]';
  result jsonb;
begin
  if me is null or not exists(select from public.profiles where id=me) then
    raise exception 'Complete your profile to use the activity feed.';
  end if;

  if operation in ('unread','alerts','seen') then
    if operation='seen' then
      update public.activity_alerts set seen=true where recipient=me and not seen
        and public.is_chat_friend(actor) and public.can_view_activity(post_id);
      return 'true';
    elsif operation='unread' then
      return to_jsonb((select count(*) from public.activity_alerts
        where recipient=me and not seen and public.is_chat_friend(actor) and public.can_view_activity(post_id)));
    else
      select coalesce(jsonb_agg(to_jsonb(item) order by item.created_at desc,item.id desc),'[]') into result from (
        select a.id,a.kind,a.seen,a.post_id,a.created_at,p.username
        from public.activity_alerts a join public.profiles p on p.id=a.actor
        where a.recipient=me and public.is_chat_friend(a.actor) and public.can_view_activity(a.post_id)
        order by a.created_at desc,a.id desc limit 50
      ) item;
      return result;
    end if;
  end if;

  if operation in ('list','post') then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.id desc),'[]') into result from (
      select p.id,p.author,m.username,m.display_name,p.caption,p.kind,p.visibility,p.label,
        p.milestone,p.source_day,p.created_at,p.kind='habit' as has_photo,
        (select count(*) from public.activity_comments c where c.post_id=p.id and public.can_view_member(c.author,false)) as comments,
        coalesce((
          select jsonb_object_agg(t.kind,t.total) from (
            select v.kind,count(*) as total from public.activity_votes v
            where v.post_id=p.id and public.can_view_member(v.member,false) group by v.kind
          ) t
        ),'{}'::jsonb) as votes,
        coalesce((select jsonb_agg(v.kind) from public.activity_votes v where v.post_id=p.id and v.member=me),'[]'::jsonb) as my_votes
      from public.activity_posts p join public.profiles m on m.id=p.author
      where (p.author=me or (p.visibility='friends' and public.is_chat_friend(p.author)))
        and (operation='list' or p.id=entry_id) and (cursor_id is null or p.id<cursor_id)
      order by p.id desc limit 15
    ) item;
    return result;
  end if;

  if operation in ('share_habit','share_milestone') then
    body := trim(coalesce(payload->>'caption',''));
    audience := coalesce(payload->>'visibility','friends');
    if length(body)>500 or audience not in ('friends','private') then raise exception 'Check the caption and audience.'; end if;
    perform pg_advisory_xact_lock(hashtextextended('habits:'||me::text,0));
    if operation='share_habit' then
      habit_id := (payload->>'habitId')::uuid;
      proof_day := (payload->>'day')::date;
      select h.name,c.proof into label,photo
      from public.habits h join public.habit_categories cat on cat.id=h.category
      join public.habit_checkins c on c.habit=h.id and c.day=proof_day
      where h.id=habit_id and cat.owner=me and c.amount>=h.target and c.proof is not null;
      if not found then raise exception 'Complete this habit and save a proof photo before sharing.'; end if;
      insert into public.activity_posts(author,caption,kind,visibility,label,source_habit,source_day,photo)
        values(me,body,'habit',audience,label,habit_id,proof_day,photo) returning * into post;
    else
      category_id := (payload->>'categoryId')::uuid;
      level := (payload->>'milestone')::integer;
      if level is null or level not in (3,7,14,30,60,100) then raise exception 'Choose a milestone.'; end if;
      select c.name,(statement_timestamp() at time zone coalesce(pref.timezone,'UTC'))::date into label,today
      from public.habit_categories c left join public.habit_preferences pref on pref.owner=c.owner
      where c.id=category_id and c.owner=me;
      if not found then raise exception 'Category unavailable.'; end if;
      with days as (
        select d.day,d.restored or d.completed=d.scheduled as successful
        from public.habit_category_days(category_id,
          (select min(starts_on) from public.habits h where h.category=category_id),today) d
      ), runs as (
        select successful,count(*) filter(where not successful) over(order by day) as segment from days
      ), lengths as (
        select count(*) filter(where successful) as length from runs group by segment
      )
      select coalesce(max(length),0) into longest_streak from lengths;
      if longest_streak<level then raise exception 'Reach this streak milestone before sharing.'; end if;
      insert into public.activity_posts(author,caption,kind,visibility,label,source_category,milestone)
        values(me,body,'milestone',audience,label,category_id,level) returning * into post;
    end if;
    if audience='friends' then
      with sent as (
        insert into public.activity_alerts(post_id,recipient,actor,kind)
        select post.id,case when low_id=me then high_id else low_id end,me,post.kind
        from public.friendships where me in (low_id,high_id) and accepted
        returning recipient
      ) select coalesce(jsonb_agg(recipient),'[]') into recipients from sent;
    end if;
    return jsonb_build_object('id',post.id,'recipients',recipients);
  end if;

  if entry_id is null then raise exception 'Post unavailable.'; end if;
  if operation in ('delete','visibility','like','react','comment','delete_comment') then
    select * into post from public.activity_posts where id=entry_id for update;
  else
    select * into post from public.activity_posts where id=entry_id;
  end if;
  if not found or not public.can_view_activity(entry_id) then raise exception 'Post unavailable.'; end if;

  if operation='photo' then
    return to_jsonb(replace(encode(post.photo,'base64'),chr(10),''));
  end if;
  if operation='comments' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.id desc),'[]') into result from (
      select c.id,c.author,m.username,c.body,c.created_at
      from public.activity_comments c join public.profiles m on m.id=c.author
      where c.post_id=entry_id and (cursor_id is null or c.id<cursor_id)
        and public.can_view_member(c.author,false)
      order by c.id desc limit 30
    ) item;
    return result;
  end if;
  if operation='delete' and post.author=me then
    delete from public.activity_posts where id=entry_id;
  elsif operation='visibility' and post.author=me then
    audience := payload->>'visibility';
    if audience not in ('friends','private') or audience is null then raise exception 'Choose an audience.'; end if;
    if audience<>post.visibility then
      update public.activity_posts set visibility=audience where id=entry_id;
      if audience='friends' then
        with sent as (
          insert into public.activity_alerts(post_id,recipient,actor,kind)
          select post.id,case when low_id=me then high_id else low_id end,me,post.kind
          from public.friendships where me in (low_id,high_id) and accepted
          on conflict do nothing returning recipient
        ) select coalesce(jsonb_agg(recipient),'[]') into recipients from sent;
      end if;
    end if;
  elsif operation='delete_comment' then
    comment_id := (payload->>'commentId')::bigint;
    delete from public.activity_comments c where c.id=comment_id and c.post_id=entry_id and (c.author=me or post.author=me);
    if not found then raise exception 'Comment unavailable.'; end if;
  elsif operation='comment' then
    body := trim(coalesce(payload->>'body',''));
    if length(body) not between 1 and 300 then raise exception 'Enter a comment of 1 to 300 characters.'; end if;
    insert into public.activity_comments(post_id,author,body) values(entry_id,me,body);
    alert_kind := 'comment';
  elsif operation in ('like','react') then
    vote_kind := case when operation='like' then 'like' else payload->>'emoji' end;
    if operation='react' and (vote_kind is null or vote_kind not in ('🔥','💪','🎉','👏','❤️')) then
      raise exception 'Choose an available reaction.';
    end if;
    if coalesce((payload->>'enabled')::boolean,false) then
      if operation='react' then
        delete from public.activity_votes v where v.post_id=entry_id and v.member=me and v.kind not in ('like',vote_kind);
      end if;
      insert into public.activity_votes values(entry_id,me,vote_kind) on conflict do nothing;
      if found then alert_kind := case when operation='like' then 'like' else 'reaction' end; end if;
    else
      delete from public.activity_votes v where v.post_id=entry_id and v.member=me and v.kind=vote_kind;
    end if;
  else
    raise exception 'Action unavailable.';
  end if;

  if alert_kind is not null and post.author<>me then
    insert into public.activity_alerts(post_id,recipient,actor,kind) values(entry_id,post.author,me,alert_kind)
      on conflict(post_id,recipient,actor,kind) do update set seen=false,created_at=clock_timestamp()
      where excluded.kind='comment';
    if found then recipients:=jsonb_build_array(post.author); end if;
  end if;
  return jsonb_build_object('id',entry_id,'recipients',recipients);
exception when unique_violation then
  raise exception 'This check-in or milestone already has a post.';
end
$$;
revoke execute on function public.activity_action(text,jsonb) from public,anon;
grant execute on function public.activity_action(text,jsonb) to authenticated;

do $$ begin
  if exists (select from pg_publication where pubname='supabase_realtime')
    and not exists (select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_alerts') then
    alter publication supabase_realtime add table public.activity_alerts;
  end if;
end $$;
commit;
