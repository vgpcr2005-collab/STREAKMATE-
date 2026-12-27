begin;
create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  client_id uuid not null,
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  body text not null check (length(body)<=2000),
  has_photo boolean not null default false,
  sent_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  deleted boolean not null default false,
  unique(sender,client_id),
  check(sender<>recipient)
);
create index if not exists chat_sent on public.chat_messages(sender,recipient,id desc);
create index if not exists chat_unread on public.chat_messages(recipient,sender,id) where read_at is null and not deleted;
create table if not exists public.chat_photos (
  message_id bigint primary key references public.chat_messages on delete cascade,
  image bytea not null check (octet_length(image) between 12 and 450000)
);
create table if not exists public.chat_reports (
  message_id bigint primary key references public.chat_messages on delete cascade,
  reporter uuid not null references public.profiles on delete cascade,
  reported_at timestamptz not null default now()
);
alter table public.chat_messages enable row level security;
alter table public.chat_photos enable row level security;
alter table public.chat_reports enable row level security;
revoke all on public.chat_messages,public.chat_photos,public.chat_reports from anon,authenticated;
grant select on public.chat_messages to authenticated;

create or replace function public.is_chat_friend(peer uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.friendships where low_id=least(auth.uid(),peer)
      and high_id=greatest(auth.uid(),peer) and accepted
  ) and auth.uid() is not null and peer<>auth.uid()
$$;
revoke execute on function public.is_chat_friend(uuid) from public,anon;
grant execute on function public.is_chat_friend(uuid) to authenticated;

drop policy if exists chat_participant on public.chat_messages;
create policy chat_participant on public.chat_messages for select to authenticated using (
  (sender=auth.uid() and public.is_chat_friend(recipient))
  or (recipient=auth.uid() and public.is_chat_friend(sender))
);

create or replace function public.chat_action(operation text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  peer uuid := (payload->>'peer')::uuid;
  cursor_id bigint := (payload->>'cursor')::bigint;
  client_key uuid;
  content text;
  encoded text;
  attachment bytea;
  message_row public.chat_messages%rowtype;
  result jsonb;
begin
  if me is null then raise exception 'Sign in to use messages.'; end if;
  if operation='unread' then
    return to_jsonb((select count(*) from public.chat_messages
      where recipient=me and not deleted and read_at is null and public.is_chat_friend(sender)));
  end if;
  if operation='inbox' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.last_id desc nulls last,item.username),'[]') into result
    from (
      select p.id,p.username,p.display_name,last_message.id as last_id,last_message.sent_at,
        case when last_message.has_photo and last_message.body='' then 'Photo' else left(last_message.body,90) end as preview,
        (select count(*) from public.chat_messages where sender=p.id and recipient=me and not deleted and read_at is null) as unread
      from public.friendships f join public.profiles p on p.id=case when f.low_id=me then f.high_id else f.low_id end
      left join lateral (
        select id,sent_at,body,has_photo from public.chat_messages
        where not deleted and (sender,recipient) in ((me,p.id),(p.id,me)) order by id desc limit 1
      ) last_message on true
      where me in (f.low_id,f.high_id) and f.accepted
    ) item;
    return result;
  end if;

  if peer is null or peer=me then raise exception 'Conversation unavailable.'; end if;
  if operation in ('send','read','delete','report') then
    perform pg_advisory_xact_lock(hashtextextended(least(me,peer)::text || greatest(me,peer)::text,0));
  end if;
  if not public.is_chat_friend(peer) then raise exception 'Chat is available between accepted friends.'; end if;

  if operation='thread' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.id),'[]') into result
    from (
      select id,sender,body,has_photo,sent_at,read_at,deleted
      from public.chat_messages
      where (sender,recipient) in ((me,peer),(peer,me)) and (cursor_id is null or id<cursor_id)
      order by id desc limit 40
    ) item;
    return result;
  end if;
  if operation='send' then
    client_key := (payload->>'clientId')::uuid;
    content := trim(coalesce(payload->>'body',''));
    encoded := payload->>'photo';
    if length(content)>2000 or (content='' and encoded is null) or client_key is null then
      raise exception 'Enter a message or attach a photo.';
    end if;
    if encoded is not null then
      if length(encoded)>600000 or encoded !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid photo.'; end if;
      attachment := decode(encoded,'base64');
      if substring(attachment from 1 for 4)<>decode('52494646','hex')
        or substring(attachment from 9 for 4)<>decode('57454250','hex') then raise exception 'Invalid WebP photo.'; end if;
    end if;
    insert into public.chat_messages(client_id,sender,recipient,body,has_photo)
      values(client_key,me,peer,content,attachment is not null)
      on conflict(sender,client_id) do nothing returning * into message_row;
    if message_row.id is null then
      select * into message_row from public.chat_messages where sender=me and client_id=client_key and recipient=peer;
      if message_row.id is null then raise exception 'Message could not be sent.'; end if;
    elsif attachment is not null then
      insert into public.chat_photos values(message_row.id,attachment);
    end if;
    return to_jsonb(message_row.id);
  end if;
  if operation='read' then
    if not exists (select from public.chat_messages where id=cursor_id and sender=peer and recipient=me) then
      raise exception 'Message unavailable.';
    end if;
    update public.chat_messages set read_at=clock_timestamp()
      where sender=peer and recipient=me and id<=cursor_id and read_at is null and not deleted;
    return to_jsonb(found);
  end if;

  select * into message_row from public.chat_messages where id=cursor_id and not deleted
    and (sender,recipient) in ((me,peer),(peer,me));
  if message_row.id is null then raise exception 'Message unavailable.'; end if;
  if operation='photo' then
    return (select to_jsonb(replace(encode(image,'base64'),chr(10),'')) from public.chat_photos where message_id=cursor_id);
  end if;
  if operation='delete' and message_row.sender=me then
    update public.chat_messages set deleted=true, body='', has_photo=false where id=cursor_id;
    delete from public.chat_photos where message_id=cursor_id;
    return 'true';
  end if;
  if operation='report' and message_row.recipient=me then
    insert into public.chat_reports(message_id,reporter) values(cursor_id,me) on conflict do nothing;
    return 'true';
  end if;
  raise exception 'Action unavailable.';
end
$$;
revoke execute on function public.chat_action(text,jsonb) from public,anon;
grant execute on function public.chat_action(text,jsonb) to authenticated;

do $$ begin
  if exists (select from pg_publication where pubname='supabase_realtime')
    and not exists (select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
commit;
