create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 username text unique not null check(username ~ '^[a-z0-9_]{3,24}$'),
 display_name text not null check(length(trim(display_name)) between 1 and 50),
 bio text not null default '' check(length(bio)<=180),
 private boolean not null default true,
 avatar text check(avatar = id::text || '/profile.webp')
);
alter table public.profiles enable row level security;
drop policy if exists own on public.profiles;
create policy own on public.profiles for all to authenticated using(id=auth.uid()) with check(id=auth.uid());
drop policy if exists visible on public.profiles;
create policy visible on public.profiles for select to authenticated using(not private);
revoke all on public.profiles from anon,authenticated;
grant select,insert,update on public.profiles to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('avatars','avatars',false,5242880,array['image/webp']) on conflict do nothing;
drop policy if exists owner_avatar on storage.objects;
create policy owner_avatar on storage.objects for all to authenticated
using(bucket_id='avatars' and name=auth.uid()::text||'/profile.webp')
with check(bucket_id='avatars' and name=auth.uid()::text||'/profile.webp');
drop policy if exists visible_avatar on storage.objects;
create policy visible_avatar on storage.objects for select to authenticated
using(bucket_id='avatars' and exists(select from public.profiles p where p.avatar=name and not p.private));
