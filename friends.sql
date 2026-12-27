begin;
create table if not exists public.friendships (
  low_id uuid references public.profiles on delete cascade,
  high_id uuid references public.profiles on delete cascade,
  sender uuid not null,
  accepted boolean not null default false,
  primary key (low_id, high_id),
  check (low_id < high_id and sender in (low_id, high_id))
);
create index if not exists friend_high on public.friendships(high_id);
create table if not exists public.friend_blocks (
  owner uuid references public.profiles on delete cascade,
  target uuid references public.profiles on delete cascade,
  primary key (owner, target),
  check (owner <> target)
);
create table if not exists public.friend_alerts (
  id bigint generated always as identity primary key,
  recipient uuid not null references public.profiles on delete cascade,
  actor uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('request','accepted')),
  seen boolean not null default false
);
create index if not exists friend_alert_recipient on public.friend_alerts(recipient,id desc);
alter table public.friendships enable row level security;
alter table public.friend_blocks enable row level security;
alter table public.friend_alerts enable row level security;
revoke all on public.friendships,public.friend_blocks,public.friend_alerts from anon,authenticated;

create or replace function public.can_view_member(member uuid, restricted boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    auth.uid() = member or (
      not exists (select from public.friend_blocks
        where (owner,target) in ((member,auth.uid()),(auth.uid(),member)))
      and (not restricted or exists (select from public.friendships
        where low_id=least(member,auth.uid()) and high_id=greatest(member,auth.uid()) and accepted))
    )
  )
$$;

create or replace function public.friend_action(operation text, target_id uuid default null, term text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lo uuid := least(me,target_id);
  hi uuid := greatest(me,target_id);
  relation public.friendships%rowtype;
  results jsonb;
begin
  if me is null or not exists (select from public.profiles where id=me) then
    raise exception 'Complete your profile first.';
  end if;

  if operation in ('send','accept','reject','cancel','remove','block','unblock') then
    if target_id is null or target_id=me or not exists (select from public.profiles where id=target_id) then
      raise exception 'Member unavailable.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(lo::text || hi::text,0));
    if operation='block' then
      insert into public.friend_blocks values(me,target_id) on conflict do nothing;
      delete from public.friendships where low_id=lo and high_id=hi;
      delete from public.friend_alerts where (recipient,actor) in ((me,target_id),(target_id,me));
    elsif operation='unblock' then
      delete from public.friend_blocks where owner=me and target=target_id;
    else
      if not public.can_view_member(target_id,false) then raise exception 'Member unavailable.'; end if;
      select * into relation from public.friendships where low_id=lo and high_id=hi;
      if operation='send' and relation.sender is null then
        insert into public.friendships values(lo,hi,me,false);
        insert into public.friend_alerts(recipient,actor,kind) values(target_id,me,'request');
      elsif operation='accept' and not relation.accepted and relation.sender=target_id then
        update public.friendships set accepted=true where low_id=lo and high_id=hi;
        delete from public.friend_alerts where recipient=me and actor=target_id and kind='request';
        insert into public.friend_alerts(recipient,actor,kind) values(target_id,me,'accepted');
      elsif (operation='reject' and not relation.accepted and relation.sender=target_id)
        or (operation='cancel' and not relation.accepted and relation.sender=me)
        or (operation='remove' and relation.accepted) then
        delete from public.friendships where low_id=lo and high_id=hi;
        delete from public.friend_alerts where (recipient,actor) in ((me,target_id),(target_id,me));
      else
        raise exception 'This connection changed. Refresh and try again.';
      end if;
    end if;
    return '{}'::jsonb;
  end if;

  if operation='seen' then
    update public.friend_alerts set seen=true where recipient=me;
    return '{}'::jsonb;
  end if;
  if operation='summary' then
    return jsonb_build_object(
      'pending',(select count(*) from public.friendships where me in (low_id,high_id) and sender<>me and not accepted),
      'unread',(select count(*) from public.friend_alerts where recipient=me and not seen)
    );
  end if;
  if operation='alerts' then
    select jsonb_agg(to_jsonb(item) order by item.id desc) into results from (
      select a.id, a.kind, a.seen, p.username
      from public.friend_alerts a join public.profiles p on p.id=a.actor
      where a.recipient=me order by a.id desc limit 50
    ) item;
    return coalesce(results,'[]'::jsonb);
  end if;
  if operation not in ('search','friends','requests','blocked','member') then
    raise exception 'Unknown friends action.';
  end if;
  term := lower(ltrim(trim(left(coalesce(term,''),80)),'@'));
  select jsonb_agg(to_jsonb(person) order by person.username) into results from (
    select p.id, p.username,
      case when public.can_view_member(p.id,p.private) then p.display_name else p.username end as display_name,
      case when operation='member' and public.can_view_member(p.id,p.private) then p.bio end as bio,
      case when operation='member' and public.can_view_member(p.id,p.private) then p.avatar end as avatar,
      public.can_view_member(p.id,p.private) as visible,
      case when b.owner is not null then 'blocked' when f.accepted then 'friend'
        when f.sender=me then 'outgoing' when f.sender=p.id then 'incoming' else 'none' end as relationship,
      case when operation in ('search','friends','member') then (
        select count(*) from public.friendships mine
        join public.friendships theirs on theirs.low_id=least(p.id,case when mine.low_id=me then mine.high_id else mine.low_id end)
          and theirs.high_id=greatest(p.id,case when mine.low_id=me then mine.high_id else mine.low_id end)
        where me in (mine.low_id,mine.high_id) and mine.accepted and theirs.accepted
      ) end as mutual
    from public.profiles p
    left join public.friendships f on f.low_id=least(me,p.id) and f.high_id=greatest(me,p.id)
    left join public.friend_blocks b on b.owner=me and b.target=p.id
    where p.id<>me and (
      (operation='blocked' and b.owner is not null)
      or (public.can_view_member(p.id,false) and (
        (operation='search' and length(term)>=2 and (starts_with(p.username,term) or p.id::text=term))
        or (operation='friends' and f.accepted)
        or (operation='requests' and not f.accepted)
        or (operation='member' and p.id=target_id)
      ))
    )
    order by p.username limit case when operation='search' then 30 else null end
  ) person;
  return coalesce(results,'[]'::jsonb);
end
$$;
revoke execute on function public.friend_action(text,uuid,text),public.can_view_member(uuid,boolean) from public,anon;
grant execute on function public.friend_action(text,uuid,text),public.can_view_member(uuid,boolean) to authenticated;
drop policy if exists visible on public.profiles;
create policy visible on public.profiles for select to authenticated using(public.can_view_member(id,private));
drop policy if exists visible_avatar on storage.objects;
create policy visible_avatar on storage.objects for select to authenticated
  using(bucket_id='avatars' and exists(select from public.profiles p where p.avatar=name));
commit;
