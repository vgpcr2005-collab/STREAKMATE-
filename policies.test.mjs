import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create schema auth; create schema storage; create role authenticated; create role anon;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create table storage.objects(bucket_id text,name text);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated;
grant all on storage.objects to authenticated;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');`)
await db.exec(readFileSync('profiles.sql','utf8'))
await db.exec(`set role authenticated; set test.uid='00000000-0000-0000-0000-000000000001';
insert into profiles(username,display_name,avatar) values('alice','Alice',auth.uid()::text||'/profile.webp');
insert into storage.objects values('avatars',auth.uid()::text||'/profile.webp');
set test.uid='00000000-0000-0000-0000-000000000002';`)
async function count(n){
 for(const table of ['profiles','storage.objects'])assert.equal((await db.query('select * from '+table)).rows.length,n)
}
await count(0)
await db.exec("set test.uid='00000000-0000-0000-0000-000000000001';update profiles set private=false;set test.uid='00000000-0000-0000-0000-000000000002'")
await count(1)
assert.equal((await db.query("update profiles set bio='other' returning id")).rows.length,0)
assert.equal((await db.query("delete from storage.objects returning name")).rows.length,0)
await assert.rejects(db.query("insert into profiles(username,display_name) values('alice','Other')"))
await db.exec(`reset role`)
await db.exec(readFileSync('friends.sql','utf8'))
await db.exec(readFileSync('chat.sql','utf8'))
await db.exec(`set role authenticated;
  insert into profiles(username,display_name) values('bob','Bob');
  set test.uid='00000000-0000-0000-0000-000000000001';
  update profiles set private=true;
  select friend_action('send','00000000-0000-0000-0000-000000000002');
  set test.uid='00000000-0000-0000-0000-000000000002';`)
assert.equal((await db.query('select * from storage.objects')).rows.length,0)
await assert.rejects(db.query('select * from public.friendships'))
await db.query("select friend_action('accept','00000000-0000-0000-0000-000000000001')")
assert.equal((await db.query('select * from storage.objects')).rows.length,1)
await db.query('select chat_action($1,$2)', ['send',JSON.stringify({
 peer:'00000000-0000-0000-0000-000000000001',
 clientId:'00000000-0000-0000-0000-000000000003',
 body:'Private message'
})])
assert.equal((await db.query('select * from public.chat_messages')).rows.length,1)
await assert.rejects(db.query('select * from public.chat_photos'))
await db.query("select friend_action('block','00000000-0000-0000-0000-000000000001')")
assert.equal((await db.query('select * from storage.objects')).rows.length,0)
assert.equal((await db.query('select * from public.chat_messages')).rows.length,0)
await db.close()
console.log('Profile and photo isolation, visibility, unique username and friend access passed')
